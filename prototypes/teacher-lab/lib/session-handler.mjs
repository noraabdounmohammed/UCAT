import { createHash, timingSafeEqual } from 'node:crypto';
import { sessionConfig } from './teaching.mjs';

const attempts = new Map();
const sameSecret = (a, b) => typeof a === 'string' && typeof b === 'string' && timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
export function createHandler({ env = process.env, upstream = fetch, clock = Date.now } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const reply = (status, data) => res.status(status).json(data);
    if (req.method === 'GET') return reply(200, { configured: !!env.OPENAI_API_KEY && !!env.LESSON_ACCESS_TOKEN, providerKeyPresent: !!env.OPENAI_API_KEY, model: env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1', liveValidated: false });
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return reply(405, { error: 'Method not allowed.' }); }
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (!origin || !host || ![ `https://${host}`, ...(env.NODE_ENV !== 'production' ? [`http://${host}`] : []) ].includes(origin)) return reply(403, { error: 'Open the lesson from its own website.' });
    if (!env.OPENAI_API_KEY) return reply(503, { code: 'CONFIGURATION_REQUIRED', error: 'The live teacher needs its server API key. The canvas is available, but there is no AI connection yet.' });
    if (!env.LESSON_ACCESS_TOKEN || !sameSecret(req.body?.invitation, env.LESSON_ACCESS_TOKEN)) return reply(401, { code: 'INVITATION_REQUIRED', error: 'Open your private lesson invitation to connect.' });
    const sdp = req.body?.sdp;
    if (typeof sdp !== 'string' || sdp.length > 65536 || !sdp.startsWith('v=0') || !sdp.includes('m=audio')) return reply(400, { error: 'A valid audio connection offer is required.' });
    const safetyId = createHash('sha256').update(env.LESSON_ACCESS_TOKEN).digest('hex');
    const now = clock(), recent = (attempts.get(safetyId) || []).filter(t => now - t < 900000);
    if (recent.length >= 8) return reply(429, { error: 'Several connections were started recently. Please wait before reconnecting.' });
    attempts.set(safetyId, [...recent, now]);
    try {
      const form = new FormData();
      form.set('sdp', sdp); form.set('session', JSON.stringify(sessionConfig(env.OPENAI_REALTIME_MODEL)));
      const result = await upstream('https://api.openai.com/v1/realtime/calls', { method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'OpenAI-Safety-Identifier': safetyId }, body: form, signal: AbortSignal.timeout(22000) });
      if (!result.ok) {
        // Never return provider payloads or credentials. Keep only a request ID for diagnosis.
        const requestId = result.headers.get('x-request-id');
        console.warn(JSON.stringify({ event: 'teacher_connection_failed', providerStatus: result.status, requestId }));
        return reply(result.status === 429 ? 429 : 502, { code: 'PROVIDER_REJECTED', providerStatus: result.status, requestId, error: result.status === 401 ? 'The server API credential was rejected. Update it in Vercel.' : result.status === 429 ? 'The provider reported a quota or rate limit. Check the OpenAI project billing and limits.' : 'The provider could not start this model. Check access to gpt-realtime-2.1 in the OpenAI project.' });
      }
      const answer = await result.text();
      if (!answer.startsWith('v=0')) return reply(502, { error: 'The provider returned an invalid connection answer.' });
      return reply(200, { sdp: answer, model: env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1' });
    } catch (err) {
      return reply(504, { error: err.name === 'TimeoutError' ? 'Connection timed out. Try again.' : 'The live connection could not be established.' });
    }
  };
}
export default createHandler();
