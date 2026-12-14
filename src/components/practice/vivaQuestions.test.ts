import { describe, expect, it } from 'vitest';
import { toSpokenQuestion, matchSpokenOption } from './vivaQuestions';
import { GUEST_DEMO_CASES } from '@/lib/guestDemoCases';
describe('audio eligibility and answer recognition',()=>{
 it('preserves the three source-linked demo cases',()=>{expect(GUEST_DEMO_CASES.map(toSpokenQuestion).filter(Boolean)).toHaveLength(3);expect(toSpokenQuestion(GUEST_DEMO_CASES[1])?.prompt).toContain('difficulty swallowing');});
 it('does not invent a correct answer',()=>{expect(toSpokenQuestion({...GUEST_DEMO_CASES[0],correctAnswer:undefined,correct_answer:undefined})).toBeNull();});
 it('excludes visual-dependent questions',()=>{expect(toSpokenQuestion({...GUEST_DEMO_CASES[0],question_stem:'What does the image shown indicate?'})).toBeNull();});
 it('recognises an exact answer but not a partial or negated one',()=>{const options=['Immediate primary PCI','Fibrinolysis'];expect(matchSpokenOption('Immediate primary PCI',options,false)).toBe(0);expect(matchSpokenOption('not fibrinolysis',options,false)).toBe(-1);expect(matchSpokenOption('PCI',options,false)).toBe(-1);});
 it('only accepts option letters after choices have been read',()=>{expect(matchSpokenOption('B',['one answer','another answer'],false)).toBe(-1);expect(matchSpokenOption('option B',['one answer','another answer'],true)).toBe(1);});
});
