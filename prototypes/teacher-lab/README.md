# Study Edit — shared teacher prototype

An isolated, unscripted one-to-one teaching experiment. It uses a blank shared canvas, native speech-to-speech, image observations, constrained visual tools, and a small evidence-linked learner model. It is not a replacement deployment for studyedit.com.

## Status

Implemented: browser drawing/pointing/moving/writing/erasing, configurable fraction bars/circles/number lines, native WebRTC transport code, versioned scene actions, cancellation, rendering acknowledgements, independent-construction checker, local opt-in learner records, accessibility controls and token/latency instrumentation.

Verified locally: domain/controller/server tests and browser interactions recorded in `docs/VERIFICATION.md`.

Not yet verified: provider connection, natural spoken interruption latency, interpretation of arbitrary drawings, misconception identification, pedagogy and actual provider billing. No OpenAI API credential was present during development. The application reports this clearly; it does not play a simulated teacher.

## Secure configuration

The dedicated Vercel project is `study-edit-teacher-lab`. Keep deployment protection enabled.

1. Add `OPENAI_API_KEY` as a server-only Secret/Sensitive environment variable for Production and Preview in the Vercel project. Use a project-scoped key with Realtime access and suitable billing limits. Never prefix it with `PUBLIC_`, never paste it into chat, and never put it in source.
2. Redeploy the project. Environment changes do not modify an existing deployment.
3. Open the private invitation link supplied to the owner. Its fragment is an admission credential, not a provider API key; it is sent only to this project's same-origin session endpoint. `LESSON_ACCESS_TOKEN` is already configured separately on the project. Do not publish the invitation in this repository.
4. Start a lesson, accept the explicit microphone/canvas-sharing disclosure, and grant microphone access. The browser makes a WebRTC connection; the permanent provider credential stays server-side.

The invitation is a pilot guard, not a substitute for production identity or distributed quotas. The server's connection throttle is per process, and the ten-minute timer is a client experience limit. Preserve Vercel protection; introduce authenticated server-side admission, distributed limits and server-enforced duration before a public release.

## Development

Node.js 22 or later; no third-party runtime or frontend dependencies.

```sh
npm test
npm run build
npm run dev
```

Use your environment's supported preview launcher in a managed workspace. The development server reads secrets from its process environment; it never loads or prints a secret file. `npm run build` produces `dist/` from `public/`. Vercel deploys `api/session.js` independently of the static output.

## Files

| File | Responsibility |
|---|---|
| `public/core.mjs` | Versioned scene, validation, evidence, item generation, narrow probabilistic posterior, telemetry |
| `public/canvas.mjs` | Rendering, learner gestures, animated teacher strokes, bounded screenshot capture |
| `public/realtime.mjs` | WebRTC media, turn scheduling, fresh observations, tool execution, cancellation and audio gating |
| `public/app.mjs` | Accessible studio UI, consent, local record controls |
| `lib/teaching.mjs` | Pedagogical policy, constrained tool schemas and provider session configuration |
| `lib/session-handler.mjs` | Authenticated, same-origin SDP exchange; permanent credentials remain here |
| `docs/ARCHITECTURE.md` | Decisions, tradeoffs and path toward a universal engine |
| `docs/RESEARCH.md` | Primary-source research and concrete implementation implications |
| `docs/VERIFICATION.md` | Acceptance matrix, observed results, remaining blockers and live test protocol |

No private Babbel material, copied lesson deck, scripted student answers or pre-recorded teacher dialogue is included.
