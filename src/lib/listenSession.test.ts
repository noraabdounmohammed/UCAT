import { describe, expect, it } from 'vitest';
import { buildListenCase, buildListenSession } from './listenSession';
import { GUEST_DEMO_CASES } from './guestDemoCases';

describe('Listen mode script', () => {
  it('uses the original cases and explains after the thinking cue', () => {
    const session = buildListenSession(GUEST_DEMO_CASES);
    expect(session.included).toHaveLength(3);
    expect(session.script.length).toBeLessThan(3900);
    expect(session.script).toContain('Immediate primary PCI');
    expect(session.script.indexOf('Take a few seconds')).toBeLessThan(session.script.indexOf('The answer is Immediate primary PCI'));
    expect(session.script).toContain('The answer is Start supplemental oxygen');
  });
  it('skips visual-only questions and missing or invalid answer keys', () => {
    const question = GUEST_DEMO_CASES[0];
    expect(buildListenCase({ ...question, chart: { type: 'bar' } })).toBeNull();
    expect(buildListenCase({ ...question, correctAnswer: undefined })).toBeNull();
    expect(buildListenCase({ ...question, correctAnswer: 99 })).toBeNull();
    expect(buildListenCase({ ...question, question_stem: 'What does the image above show?' })).toBeNull();
  });
  it('accepts letter or option-ID answer keys and keeps the explanation', () => {
    const question = GUEST_DEMO_CASES[0];
    expect(buildListenCase({ ...question, correctAnswer: 'A' })).toContain('The answer is Immediate primary PCI');
    expect(buildListenCase({ ...question, options: [{ id: 'one', text: 'Correct' }, { id: 'two', text: 'Incorrect' }], correctAnswer: 'one' })).toContain('The answer is Correct');
  });
  it('never sends partial cases or a duplicate case to speech synthesis', () => {
    const question = GUEST_DEMO_CASES[0];
    const long = { ...question, id: 'long', explanation: 'x'.repeat(4100) };
    const session = buildListenSession([long, question, question]);
    expect(session.included.map(q => q.id)).toEqual([question.id]);
    expect(buildListenSession([long]).script).toBe('');
  });
});
