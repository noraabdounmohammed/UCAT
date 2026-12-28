import type { QuestionData } from '@/components/practice/questionTypes';
import { isPlaceholderQuestion } from '@/lib/practiceQuestionSafety';

const clean = (value: unknown) => typeof value === 'string'
  ? value.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/[*#`_]/g, '').replace(/\s+/g, ' ').trim()
  : '';

export function buildListenCase(q: QuestionData): string | null {
  if (isPlaceholderQuestion(q) || q.table || q.chart || (q.data_block && Object.keys(q.data_block).length)) return null;
  const stem = clean(q.question_stem || q.question || q.content || q.individual_question);
  const vignette = clean(q.clinical_vignette);
  const prompt = vignette && !stem.includes(vignette) ? vignette + ' ' + stem : stem;
  if (!stem || /\b(?:image|figure|diagram|chart|table|radiograph|photograph)\s+(?:above|below|shown|provided)|\bshown\s+(?:above|below|here)|\b(?:this|the following)\s+(?:image|figure|diagram|chart|radiograph|photograph)\b/i.test(prompt)) return null;
  const options = (q.options || []).map(o => clean(typeof o === 'string' ? o : o.text));
  if (options.length < 2 || options.some(o => !o)) return null;
  const raw = q.correctAnswer ?? q.correct_answer;
  let index = -1;
  if (typeof raw === 'number' && Number.isInteger(raw)) index = raw;
  else if (typeof raw === 'string') {
    const value = raw.trim();
    index = options.findIndex(o => o.toLowerCase() === value.toLowerCase());
    if (index < 0) index = q.options.findIndex(o => typeof o !== 'string' && o.id === value);
    if (index < 0 && /^[A-E]$/i.test(value)) index = value.toUpperCase().charCodeAt(0) - 65;
  }
  const answer = options[index];
  const explanation = clean(q.explanation || q.worked_solution);
  if (!answer || !explanation) return null;
  const choices = options.map((o, i) => String.fromCharCode(65 + i) + ': ' + o).join('. ');
  const keyFact = clean(q.key_fact);
  return [prompt, 'Your options are: ' + choices + '.', 'Take a few seconds to think about your answer.', 'The answer is ' + answer + '.', explanation, keyFact && !explanation.includes(keyFact) ? 'Remember: ' + keyFact : ''].filter(Boolean).join(' ');
}

export function buildListenSession(questions: QuestionData[]) {
  const opening = 'Welcome to Study Edit Live. Keep your phone in your pocket. I will walk you through each case, give you time to think, and explain the answer. You do not need to respond.';
  const closing = 'That is the end of your listening session. Listening is revision, not a test of mastery. Come back to practise these concepts actively when you are ready.';
  let script = opening;
  const included: QuestionData[] = [];
  for (const q of questions) {
    if (included.length >= 5 || included.some(item => item.id === q.id)) continue;
    const body = buildListenCase(q);
    if (!body) continue;
    const next = '\n\nCase ' + (included.length + 1) + '. ' + body;
    if (script.length + next.length + closing.length + 4 > 3900) continue;
    script += next;
    included.push(q);
  }
  return { script: included.length ? script + '\n\n' + closing : '', included };
}
