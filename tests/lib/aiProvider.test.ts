import type { HandlerEvent } from '@netlify/functions';
import { describe, expect, it } from 'vitest';
import { parseAiRequest } from '../../netlify/lib/ai';

describe('AI provider model', () => {
  it.each(['tutor', 'question', 'assessment'])('uses supported non-thinking Flash for %s', purpose => {
    const event = {
      body: JSON.stringify({ purpose, messages: [{ role: 'user', content: 'Test input' }] }),
    } as HandlerEvent;
    expect(parseAiRequest(event).upstreamBody).toMatchObject({
      model: 'deepseek-flash',
      thinking: { type: 'disabled' },
    });
  });
});
