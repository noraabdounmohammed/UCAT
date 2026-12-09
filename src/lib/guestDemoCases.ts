import type { QuestionData } from '@/components/practice/questionTypes';

export const makeInstantStarter = (): QuestionData => ({
  id: 'instant_starter_ukmla_1168_v2',
  // Match the concept ID used by the learner's local curriculum and progress store.
  concept_id: 'cardiovascular_concepts_clean.json_886',
  format: 'ukmla_sba',
  title: 'ST-elevation myocardial infarction',
  topic: 'Cardiology',
  concept_title: 'STEMI: choosing reperfusion',
  clinical_vignette:
    'A 62-year-old man presents with 50 minutes of severe central chest pain radiating to his left arm. He is sweaty and nauseated. ECG shows ST elevation in leads II, III and aVF. A PCI-capable centre can deliver primary PCI within 90 minutes of when fibrinolysis could be given.',
  question_stem:
    'A 62-year-old man presents with 50 minutes of severe central chest pain radiating to his left arm. He is sweaty and nauseated. ECG shows ST elevation in leads II, III and aVF. A PCI-capable centre can deliver primary PCI within 90 minutes of when fibrinolysis could be given. What is the most appropriate reperfusion strategy?',
  question_text: 'What is the most appropriate reperfusion strategy?',
  question: 'What is the most appropriate reperfusion strategy?',
  options: [
    'Immediate primary PCI',
    'Fibrinolysis followed by routine discharge',
    'CT coronary angiography before treatment',
    'Medical therapy alone and outpatient angiography',
    'Immediate coronary artery bypass grafting without angiography',
  ],
  correctAnswer: 0,
  explanation:
    'This is an acute STEMI presenting early, with primary PCI available promptly. Primary PCI is the preferred reperfusion strategy when it can be delivered within the recommended time window. Fibrinolysis is reserved for situations where timely primary PCI is not available.',
  key_fact:
    'In STEMI, use primary PCI when it can be delivered promptly; use fibrinolysis when timely PCI is not available and there are no contraindications.',
  guideline: 'NICE NG185: Acute coronary syndromes',
  guideline_url: 'https://www.nice.org.uk/guidance/ng185/chapter/Recommendations#stemi-early-management',
  source_type: 'NICE',
  __studyeditInstantStarter: true,
});

// Explicitly sourced teaching cases, shipped with the app. The no-account demo
// never waits on the generator, cache, curriculum fetch or the live tutor.
export const GUEST_DEMO_CASES: QuestionData[] = [
  makeInstantStarter(),
  {
    id: 'guest_demo_ukmla_1882_v1',
    concept_id: 'ukmla-1882',
    title: 'Dysphagia',
    concept_title: 'Dysphagia: deciding when to refer',
    topic: 'Gastroenterology',
    format: 'ukmla_sba',
    clinical_vignette: 'A 48-year-old presents to their GP with three weeks of progressively worsening difficulty swallowing solids. Food feels as though it sticks behind the sternum. They can swallow liquids, have no known cause for their symptoms and have not lost weight.',
    question: 'What is the most appropriate next step?',
    options: [
      'Trial a proton pump inhibitor and review in six weeks',
      'Arrange a routine gastroenterology appointment',
      'Refer on a suspected upper gastrointestinal cancer pathway',
      'Advise a soft diet and reassess if weight loss develops',
      'Reassure because the patient is under 55',
    ],
    correctAnswer: 2,
    explanation: 'Dysphagia warrants a suspected cancer pathway referral. The age threshold and weight loss criteria apply to other symptom combinations, not to dysphagia itself.',
    key_fact: 'Unexplained dysphagia warrants a suspected cancer pathway referral regardless of age or weight loss.',
    guideline: 'NICE NG12: Suspected cancer referral',
    guideline_url: 'https://www.nice.org.uk/guidance/ng12/chapter/Recommendations-organised-by-site-of-cancer#upper-gastrointestinal-tract-cancers',
    source_type: 'NICE',
  },
  {
    id: 'guest_demo_ukmla_2113_v1',
    concept_id: 'ukmla-2113',
    title: 'Bronchiolitis',
    concept_title: 'Bronchiolitis: starting oxygen',
    topic: 'Paediatrics',
    format: 'ukmla_sba',
    clinical_vignette: 'A previously well 5-month-old is assessed in hospital with bronchiolitis. A correctly positioned probe shows an oxygen saturation persistently at 88% in room air. The baby is alert and has no apnoea or signs of exhaustion.',
    question: 'What is the most appropriate immediate treatment?',
    options: [
      'Observe in room air without supplemental oxygen',
      'Start supplemental oxygen',
      'Give nebulised salbutamol',
      'Start oral prednisolone',
      'Give nebulised hypertonic saline',
    ],
    correctAnswer: 1,
    explanation: 'For children aged at least 6 weeks without an underlying health condition, persistent oxygen saturation below 90% warrants supplemental oxygen. This baby is 5 months old and persistently measures 88%.',
    key_fact: 'In otherwise healthy babies aged at least 6 weeks with bronchiolitis, start oxygen for persistent saturations below 90%.',
    guideline: 'NICE NG9: Bronchiolitis, recommendation 1.4.4',
    guideline_url: 'https://www.nice.org.uk/guidance/ng9/chapter/Recommendations#management-of-bronchiolitis',
    source_type: 'NICE',
  },
];

export const isGuestDemoQuestion = (question: QuestionData) =>
  GUEST_DEMO_CASES.some(demo => demo.id === question.id);
