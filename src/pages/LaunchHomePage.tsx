import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, SlidersHorizontal, Search, ChevronDown } from 'lucide-react';
import { ConceptStoreProvider, useConceptStore } from '@/contexts/ConceptStoreContext';
import { useAuth } from '@/contexts/AuthContext';
import { HandsFreeViva } from '@/components/practice/HandsFreeViva';
import { toSpokenQuestion, type SpokenQuestion } from '@/components/practice/vivaQuestions';
import { AtlasArtwork } from '@/components/practice/AtlasArtwork';
import { ClinicalSculpture } from '@/components/practice/ClinicalSculpture';
import { ApplePracticeSession } from '@/components/practice/ApplePracticeSession';
import { PracticeFilterModalParchment, type FilterState } from '@/components/practice/PracticeFilterModalParchment';
import { SessionOrientation } from '@/components/practice/SessionOrientation';
import type { SessionAnswer } from '@/components/practice/SessionProgressDropdown';
import type { QuestionData } from '@/components/practice/questionTypes';
import { buildSpoilerSafeSessionPlan, rememberPlannedSession } from '@/lib/sessionPlan';
import {
  clearLaunchSessionDraft,
  markLaunchSessionDraftSynced,
  readLaunchSessionDraft,
  type LaunchSessionDraft,
} from '@/lib/launchSessionDraft';
import { ProgressSyncService } from '@/services/progressSync';
import { isEssentialConcept } from '@/utils/essentialCurriculum';
import { getUserCurriculumId, migrateLegacyCurriculumState } from '@/utils/curriculumScope';
import type { ConceptNode, FilterCategory } from '@/types/conceptTypes';
import { LEARNING_UPDATED_EVENT, readRecentSession, saveSessionLearning, type RecentSession } from '@/lib/sessionLearning';
import { SessionLearningList } from '@/components/practice/SessionLearningList';
import { GUEST_DEMO_CASES, isGuestDemoQuestion } from '@/lib/guestDemoCases';
import './launch-home-embed.css';

const P = { cream: '#F4ECDF', espresso: '#1F140C', ink: '#2A1E16', muted: '#746354', line: '#E8DCC4', sage: '#8FA379' };
const selectedFilterValues = (values: string[] | undefined) => (values || []).filter(value => value && value !== 'any');
const scopeStorageKey = (curriculumId: string) => `${curriculumId}_active_practice_scope_v1`;
const filterLabel = (value: string) => value.replace(/[-_]/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());


function readActivePracticeScope(curriculumId: string): FilterState | null {
  try {
    const stored = localStorage.getItem(scopeStorageKey(curriculumId));
    return stored ? JSON.parse(stored) as FilterState : null;
  } catch {
    return null;
  }
}

function rememberActivePracticeScope(curriculumId: string, filters: FilterState | null) {
  try {
    if (filters) localStorage.setItem(scopeStorageKey(curriculumId), JSON.stringify(filters));
    else localStorage.removeItem(scopeStorageKey(curriculumId));
  } catch {
    // Scope persistence is helpful, but never required to start practising.
  }
}

function summarizePracticeScope(filters: FilterState | null): string {
  if (!filters) return 'Recommended mix';
  const parts: string[] = [];
  const statuses = selectedFilterValues(filters.statuses);
  const statusLabels: Record<string, string> = { weak: 'Weak areas', cold: 'Unseen', drifting: 'Needs review', mastered: 'Mastered' };
  if (statuses.length === 1) parts.push(statusLabels[statuses[0]] || filterLabel(statuses[0]));
  else if (statuses.length > 1) parts.push(`${statuses.length} learning states`);
  if (filters.essentialsOnly) parts.push('Essentials');
  const addAxis = (values: string[] | undefined, plural: string) => {
    const selected = selectedFilterValues(values);
    if (selected.length === 1) parts.push(filterLabel(selected[0]));
    else if (selected.length > 1) parts.push(`${selected.length} ${plural}`);
  };
  addAxis(filters.areas, 'specialties');
  addAxis(filters.conditions, 'conditions');
  addAxis(filters.presentations, 'presentations');
  addAxis(filters.facets, 'focuses');
  if (!parts.length) return 'Recommended mix';
  const visible = parts.slice(0, 2);
  return `${visible.join(' · ')}${parts.length > visible.length ? ` +${parts.length - visible.length}` : ''}`;
}

function conceptMatchesFilterTags(concept: ConceptNode, values: string[] | undefined) {
  const selected = selectedFilterValues(values);
  if (!selected.length) return true;
  const tags = concept?.custom_filters || [];
  return selected.some(value => tags.includes(value));
}

function conceptMatchesLearningStatus(concept: ConceptNode, statuses: string[] | undefined) {
  const selected = selectedFilterValues(statuses);
  if (!selected.length) return true;
  const md = concept?.mastery_data || {};
  const dueAt = md.fsrs_due_at ? new Date(md.fsrs_due_at).getTime() : Number.POSITIVE_INFINITY;
  const isDue = Number.isFinite(dueAt) && dueAt <= Date.now();
  return selected.some(status =>
    (status === 'mastered' && Number(md.mastery_level || 0) === 2)
    || (status === 'weak' && Number(md.mastery_level || 0) === 1)
    || (status === 'cold' && !Number(md.attempts || 0) && !Number(md.mastery_level || 0))
    || (status === 'drifting' && (isDue || (Number(md.attempts || 0) > 0 && !Number(md.mastery_level || 0))))
  );
}

function clearSavedQuestionAnswers() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith('sba_answer_') || key?.startsWith('learning_frontier_')) keys.push(key);
    }
    keys.forEach(key => sessionStorage.removeItem(key));
  } catch {
    // Session storage is an enhancement, not a prerequisite for practice.
  }
}

function draftSessionPayload(draft: LaunchSessionDraft) {
  const correct = draft.answers.filter(answer => answer.isCorrect).length;
  return {
    session_date: new Date(draft.updatedAt).toISOString(),
    total_questions: draft.answers.length,
    correct_answers: correct,
    incorrect_answers: draft.answers.length - correct,
    duration_seconds: Math.max(1, Math.round((draft.updatedAt - draft.startedAt) / 1000)),
    concepts_practiced: draft.answers
      .map(answer => draft.questions[answer.questionIndex]?.concept_id)
      .filter((value): value is string => Boolean(value)),
  };
}

function HomeContent({ curriculumId }: { curriculumId: string }) {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const {
    concepts,
    isPracticing,
    practiceQuestions,
    generatingQuestionCount,
    startPractice,
    endPractice,
    updateMastery,
    practiceError,
    filterOptions,
    filterCategories,
    setPracticeSelection,
  } = useConceptStore();

  const learnerScope = user?.id || 'guest';
  const initialDraftRef = useRef(readLaunchSessionDraft(learnerScope));
  const [guestDemoActive, setGuestDemoActive] = useState(!user && !initialDraftRef.current);
  const [restoredDraft, setRestoredDraft] = useState<LaunchSessionDraft | null>(initialDraftRef.current);
  const [activeFilters, setActiveFilters] = useState<FilterState | null>(() => initialDraftRef.current ? readActivePracticeScope(curriculumId) : null);
  const [showHome, setShowHome] = useState(() => new URLSearchParams(window.location.search).get('home') === '1' || !initialDraftRef.current || Boolean(initialDraftRef.current.showReview));
  const [recentSession, setRecentSession] = useState<RecentSession | null>(() => readRecentSession(learnerScope));
  const [showSessionOrientation, setShowSessionOrientation] = useState(
    () => !initialDraftRef.current?.showReview && initialDraftRef.current?.reviewingQuestionIndex == null,
  );
  const launchedRef = useRef(Boolean(initialDraftRef.current));
  const syncingDraftRef = useRef(false);
  const previousConceptStateRef = useRef<Map<string, string>>(new Map());
  const [showFilters, setShowFilters] = useState(false);
  const [filterSeed, setFilterSeed] = useState<FilterState | null>(null);
  const openFilters = useCallback(() => { setFilterSeed(null); setShowFilters(true); }, []);
  const closeFilters = useCallback(() => setShowFilters(false), []);
  const [exitRequestId, setExitRequestId] = useState(0);
  const [sessionInstance, setSessionInstance] = useState(0);
  const [plannedCount, setPlannedCount] = useState(initialDraftRef.current?.questions.length || (user ? 5 : 3));
  const [sessionProgress, setSessionProgress] = useState<{ currentIndex: number; answers: SessionAnswer[] }>({
    currentIndex: initialDraftRef.current?.currentIndex || 0,
    answers: initialDraftRef.current?.answers || [],
  });


  const [catalogAxis, setCatalogAxis] = useState<'areas' | 'conditions' | 'presentations' | 'facets'>('areas');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogExpanded, setCatalogExpanded] = useState(false);
  const [atlasGroup,setAtlasGroup]=useState<string|null>(null);
  const [atlasSelection,setAtlasSelection]=useState<string[]>([]);
  const [atlasLimit,setAtlasLimit]=useState(12);
  const [atlasFormat,setAtlasFormat]=useState<'test'|'teach'|'review'|'viva'>('test');
  const [vivaActive,setVivaActive]=useState(false);
  const [vivaDemo,setVivaDemo]=useState(false);
  const atlasConcepts=useMemo(()=>atlasGroup?(concepts||[]).filter(c=>c.custom_filters?.includes(atlasGroup)):[],[concepts,atlasGroup]);
  const chosenConcepts=useMemo(()=>{const ids=new Set(atlasSelection);return (concepts||[]).filter(c=>ids.has(c.concept_id));},[concepts,atlasSelection]);
  const selectedPool=atlasSelection.length?chosenConcepts:atlasConcepts;
  const catalog = useMemo(() => {
    let categories: FilterCategory[] = filterCategories || [];
    let assignments: Record<string, string> = {};
    try {
      if (!categories.length) categories = JSON.parse(localStorage.getItem(curriculumId + '_filter_categories') || localStorage.getItem('filter_categories') || '[]');
      assignments = JSON.parse(localStorage.getItem(curriculumId + '_filter_assignments') || localStorage.getItem('filter_assignments') || '{}');
    } catch { /* catalogue stays available through the session builder */ }
    const find = (...terms: string[]) => categories.find(c => terms.some(t => (c.name + ' ' + c.id).toLowerCase().includes(t)))?.id;
    const ids = { areas: find('specialty', 'system'), conditions: find('condition'), presentations: find('presentation'), facets: find('skill', 'facet', 'other', 'topic') };
    const map = new Map<string, {id: string; count: number; covered: number; strong: number; weak: number}>();
    let covered = 0, strong = 0, weak = 0, essential = 0;
    for (const c of concepts || []) {
      const md = c.mastery_data;
      const seen = Boolean(Number(md?.attempts || 0) || Number(md?.mastery_level || 0));
      if (seen) covered++;
      if (Number(md?.mastery_level || 0) === 2) strong++;
      if (Number(md?.mastery_level || 0) === 1) weak++;
      if (isEssentialConcept(c)) essential++;
      for (const tag of new Set(c.custom_filters || [])) {
        const value = map.get(tag) || {id: tag, count: 0, covered: 0, strong: 0, weak: 0};
        value.count++;
        if (seen) value.covered++;
        if (Number(md?.mastery_level || 0) === 2) value.strong++;
        if (Number(md?.mastery_level || 0) === 1) value.weak++;
        map.set(tag, value);
      }
    }
    const all = Array.from(map.values());
    const groups = Object.fromEntries(Object.entries(ids).map(([key, id]) => [key, id ? all.filter(x => assignments[x.id] === id).sort((a,b) => b.count-a.count || a.id.localeCompare(b.id)) : []])) as Record<'areas'|'conditions'|'presentations'|'facets', Array<{id:string;count:number;covered:number;strong:number;weak:number}>>;
    return {total: (concepts || []).length, covered, strong, weak, essential, groups};
  }, [concepts, curriculumId, filterCategories]);
  const catalogMatches = useMemo(() => catalog.groups[catalogAxis].filter(x => filterLabel(x.id).toLowerCase().includes(catalogSearch.trim().toLowerCase())), [catalog, catalogAxis, catalogSearch]);
  const browseScope = (axis?: 'areas'|'conditions'|'presentations'|'facets', id?: string, status?: string, essentials = false) => {
    const seed: FilterState = { size: 5, statuses: [status || 'any'], areas: [], conditions: ['any'], presentations: ['any'], facets: ['any'], essentialsOnly: essentials };
    if (axis && id) seed[axis] = [id];
    setFilterSeed(seed); setShowFilters(true);
  };

  const sessionCount = user ? 5 : 3;
  const hasEvidence = useMemo(
    () => Boolean(recentSession?.items.length) || (concepts || []).some(concept =>
      Boolean(Number(concept.mastery_data?.attempts || 0) || Number(concept.mastery_data?.mastery_level || 0)),
    ),
    [concepts, recentSession],
  );
  useEffect(() => {
    const refresh = () => setRecentSession(readRecentSession(learnerScope));
    refresh();
    window.addEventListener(LEARNING_UPDATED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(LEARNING_UPDATED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [learnerScope]);
  const recommendedPlan = useMemo(
    () => buildSpoilerSafeSessionPlan(concepts || [], sessionCount),
    [concepts, sessionCount],
  );
  const recommendedReady = !user || recommendedPlan.count > 0;

  const startGuestDemo = useCallback(() => {
    endPractice();
    launchedRef.current = true;
    setActiveFilters(null);
    rememberActivePracticeScope(curriculumId, null);
    clearSavedQuestionAnswers();
    clearLaunchSessionDraft();
    setRestoredDraft(null);
    setGuestDemoActive(true);
    setShowHome(false);
    setShowSessionOrientation(true);
    setExitRequestId(0);
    setSessionProgress({ currentIndex: 0, answers: [] });
    setPlannedCount(GUEST_DEMO_CASES.length);
    setSessionInstance(value => value + 1);
    navigate('/', { replace: true });
  }, [curriculumId, endPractice, navigate]);

  const launchSelection = useCallback((selected: ConceptNode[], count: number, replaceCurrent = false) => {
    if (!selected.length) return;
    setGuestDemoActive(false);
    launchedRef.current = true;
    setShowHome(false);
    setShowSessionOrientation(true);
    setExitRequestId(0);
    navigate('/', { replace: true });
    clearSavedQuestionAnswers();
    clearLaunchSessionDraft();
    setRestoredDraft(null);
    setSessionProgress({ currentIndex: 0, answers: [] });
    setPlannedCount(count);
    setSessionInstance(value => value + 1);
    setPracticeSelection(selected.map(concept => concept.concept_id));
    void startPractice({ study_mode: 'smart', target_formats: ['ukmla_sba'], question_count: count, replace_current: replaceCurrent });
  }, [navigate, setPracticeSelection, startPractice]);

  const startRecommended = useCallback((replaceCurrent = false) => {
    if (!user) { startGuestDemo(); return; }
    if (!concepts?.length) return;
    setActiveFilters(null);
    rememberActivePracticeScope(curriculumId, null);
    const plan = buildSpoilerSafeSessionPlan(concepts, sessionCount);
    if (!plan.count) return;
    rememberPlannedSession(plan);
    try {
      sessionStorage.setItem('studyedit_current_journey_v1', hasEvidence ? 'returning' : 'cold');
    } catch {
      // Non-essential journey annotation.
    }
    launchSelection(plan.selected, Math.max(1, plan.count), replaceCurrent);
  }, [concepts, curriculumId, hasEvidence, launchSelection, sessionCount, startGuestDemo, user]);

  useEffect(() => {
    if (!user || showHome || restoredDraft || launchedRef.current || !concepts?.length) return;
    launchedRef.current = true;
    startRecommended();
  }, [concepts, restoredDraft, showHome, startRecommended, user]);

  useEffect(() => {
    if (restoredDraft?.answers.length) saveSessionLearning(learnerScope, restoredDraft.questions, restoredDraft.answers, restoredDraft.startedAt, restoredDraft.showReview);
  }, [learnerScope, restoredDraft?.startedAt]);

  useEffect(() => {
    if (!user?.id || !restoredDraft || restoredDraft.syncedUserIds?.includes(user.id) || syncingDraftRef.current || !concepts?.length) return;
    syncingDraftRef.current = true;
    Promise.all([
      ProgressSyncService.syncConcepts(user.id, curriculumId, concepts),
      ProgressSyncService.savePracticeSession(user.id, curriculumId, draftSessionPayload(restoredDraft)),
    ])
      .then(() => {
        markLaunchSessionDraftSynced(user.id);
        setRestoredDraft(previous => previous
          ? { ...previous, syncedUserIds: [...new Set([...(previous.syncedUserIds || []), user.id])] }
          : previous);
      })
      .catch(error => console.error('Could not attach the saved session to the account:', error))
      .finally(() => { syncingDraftRef.current = false; });
  }, [concepts, curriculumId, restoredDraft, user?.id]);

  useEffect(() => {
    const nextState = new Map<string, string>();
    const changed: ConceptNode[] = [];
    (concepts || []).forEach(concept => {
      const signature = JSON.stringify({
        attempts: concept.mastery_data?.attempts || 0,
        correct: concept.mastery_data?.correct || 0,
        incorrect: concept.mastery_data?.incorrect || 0,
        lastPracticed: concept.mastery_data?.last_practiced || null,
      });
      nextState.set(concept.concept_id, signature);
      const previous = previousConceptStateRef.current.get(concept.concept_id);
      if (previous !== undefined && previous !== signature) changed.push(concept);
    });
    const hadPreviousState = previousConceptStateRef.current.size > 0;
    previousConceptStateRef.current = nextState;
    if (!user?.id || !hadPreviousState || !changed.length) return;
    const timer = window.setTimeout(() => {
      void ProgressSyncService.syncConcepts(user.id, curriculumId, changed)
        .catch(error => console.error('Could not sync updated learning progress:', error));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [concepts, curriculumId, user?.id]);

  const startFilteredSession = useCallback((filters: FilterState) => {
    const matchingConcepts = (concepts || []).filter(concept => {
      if (filters.essentialsOnly && !isEssentialConcept(concept)) return false;
      if (!conceptMatchesLearningStatus(concept, filters.statuses)) return false;
      if (!conceptMatchesFilterTags(concept, filters.areas)) return false;
      if (!conceptMatchesFilterTags(concept, filters.conditions)) return false;
      if (!conceptMatchesFilterTags(concept, filters.presentations)) return false;
      if (!conceptMatchesFilterTags(concept, filters.facets)) return false;
      return true;
    });
    const count = Math.max(1, filters.size || sessionCount);
    const plan = buildSpoilerSafeSessionPlan(matchingConcepts, count);
    if (!plan.count) return;
    rememberPlannedSession(plan);
    setActiveFilters(filters);
    rememberActivePracticeScope(curriculumId, filters);
    setShowFilters(false);
    launchSelection(plan.selected, Math.max(1, plan.count), true);
  }, [concepts, curriculumId, launchSelection, sessionCount]);

  const beginAtlas = () => {
    if (atlasFormat === 'viva') {
      // Keep an existing visual session draft intact; offer the standalone demo instead.
      if (!user || resumable) { setVivaDemo(true); return; }
      const pool = atlasSelection.length ? chosenConcepts : atlasGroup ? atlasConcepts : concepts;
      const plan = buildSpoilerSafeSessionPlan(pool || [], 5);
      if (!plan.count) return;
      setVivaActive(true);
      setActiveFilters(null);
      rememberActivePracticeScope(curriculumId, null);
      rememberPlannedSession(plan);
      launchSelection(plan.selected, plan.count, true);
      return;
    }
    if (!user) { navigate('/signin?next=/?home=1'); return; }
    if (atlasFormat !== 'test') return;
    const pool = atlasSelection.length ? chosenConcepts : atlasGroup ? atlasConcepts : concepts;
    const plan = buildSpoilerSafeSessionPlan(pool || [], 5);
    if (!plan.count) return;
    const filters: FilterState | null = atlasGroup && !atlasSelection.length ? {size:5,statuses:['any'],areas:[],conditions:['any'],presentations:['any'],facets:['any'],essentialsOnly:false,[catalogAxis]:[atlasGroup]} : null;
    setActiveFilters(filters);
    rememberActivePracticeScope(curriculumId, filters);
    rememberPlannedSession(plan);
    launchSelection(plan.selected, plan.count, true);
  };

  const displayQuestions = useMemo<QuestionData[]>(
    () => restoredDraft?.questions || (!user && guestDemoActive ? GUEST_DEMO_CASES : (practiceQuestions as QuestionData[]) || []),
    [guestDemoActive, practiceQuestions, restoredDraft?.questions, user],
  );

  const handleAnswerSubmit = useCallback((questionId: string, isCorrect: boolean) => {
    const question = displayQuestions.find(item => item.id === questionId);
    if (question?.concept_id) updateMastery(question.concept_id, isCorrect);
  }, [displayQuestions, updateMastery]);

  const handleProgressChange = useCallback((currentIndex: number, answers: SessionAnswer[]) => {
    setSessionProgress(previous => previous.currentIndex === currentIndex && previous.answers === answers ? previous : { currentIndex, answers });
  }, []);

  const handleComplete = useCallback(() => {
    const draft = readLaunchSessionDraft(learnerScope);
    if (draft) {
      saveSessionLearning(learnerScope, draft.questions, draft.answers, draft.startedAt, draft.showReview);
      setRestoredDraft(draft);
    }
    endPractice();
    launchedRef.current = true;
    setShowHome(true);
    setShowSessionOrientation(true);
    setExitRequestId(0);
    navigate('/?home=1', { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [endPractice, learnerScope, navigate]);

  const resumable = Boolean(restoredDraft && !restoredDraft.showReview && restoredDraft.answers.length);
  const resumeSession = () => {
    const draft = readLaunchSessionDraft(learnerScope);
    if (!draft) { startRecommended(); return; }
    setRestoredDraft(draft);
    setPlannedCount(draft.questions.length);
    setExitRequestId(0);
    setSessionInstance(value => value + 1);
    setShowHome(false);
    navigate('/', { replace: true });
  };

  const isGuestDemo = !user && displayQuestions.length > 0 && displayQuestions.every(isGuestDemoQuestion)
    && (guestDemoActive || Boolean(restoredDraft));
  const hasQuestion = !showHome && (isGuestDemo || Boolean(restoredDraft?.questions.length) || (isPracticing && displayQuestions.length > 0));
  const scopeLabel = useMemo(() => summarizePracticeScope(activeFilters), [activeFilters]);
  const spokenQuestions=useMemo(()=>displayQuestions.map(toSpokenQuestion).filter((q):q is SpokenQuestion=>q!==null),[displayQuestions]);
  const demoSpokenQuestions=useMemo(()=>GUEST_DEMO_CASES.map(toSpokenQuestion).filter((q):q is SpokenQuestion=>q!==null),[]);
  const closeViva=()=>{setVivaActive(false);endPractice();setShowHome(true);navigate('/?home=1',{replace:true});window.scrollTo(0,0);};
  if(vivaDemo)return <main className="min-h-screen bg-[#F8F5ED] px-4 py-6"><HandsFreeViva questions={demoSpokenQuestions} onAnswer={()=>{}} onClose={()=>setVivaDemo(false)}/></main>;
  if(vivaActive)return <main className="min-h-screen bg-[#F8F5ED] px-4 py-6">{hasQuestion&&(generatingQuestionCount===0||displayQuestions.length>=plannedCount)?<HandsFreeViva key={sessionInstance} questions={spokenQuestions} onAnswer={handleAnswerSubmit} onClose={closeViva}/>:<div className="mx-auto max-w-xl rounded-[26px] bg-[#e7ecdf] p-6 text-[#26382c]"><h1 className="text-2xl font-semibold">Preparing your viva</h1><p className="mt-3 text-sm" role="status">{practiceError||'Selecting audio-friendly clinical questions…'}</p><button type="button" className="mt-5 min-h-11 rounded-full border border-[#9baa94] px-4" onClick={closeViva}>Back to your map</button></div>}</main>;

  return (
    <main className="min-h-screen" style={{ backgroundColor: showHome ? '#F8F5ED' : P.cream, color: showHome ? '#26382C' : P.ink }}>
      <div className="mx-auto w-full max-w-[760px] px-5 pb-10 pt-5 sm:px-8 sm:pt-8">
        <section>
          {!hasQuestion && (
            <div className="flex items-center justify-between gap-4">
              <div className="text-[19px] font-extrabold tracking-[-0.03em]" style={{ color: P.espresso }}>studyedit.</div>
              {!user
                ? <button onClick={() => navigate('/signin?next=/')} className="text-[14px] font-semibold" style={{ color: P.muted }}>Sign in</button>
                : <button onClick={() => void signOut()} className="text-[14px] font-semibold" style={{ color: P.muted }}>Sign out</button>}
            </div>
          )}

          <div className="mt-0">
            {showHome && (
              <div className="se-atlas-home se-atlas-approved pt-5 sm:pt-8">
                <section className="se-atlas-opening" aria-label="Study Edit learning space">
                  <ClinicalSculpture total={catalog.total} headline="All of medicine. Mapped to you." onExplore={()=>document.getElementById('curriculum-explore-heading')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})} />
                  <div className="se-home-actions">
                    <button type="button" onClick={()=>resumable?resumeSession():startRecommended()} disabled={!resumable&&!recommendedReady} className="se-home-start"><span>{resumable?'Resume session':'Start learning'}<small>{resumable?'Continue your session':user?'Personalised practice':'3 free clinical cases'}</small></span><ArrowRight size={18} aria-hidden="true"/></button>
                    <button type="button" onClick={()=>document.getElementById('curriculum-explore-heading')?.scrollIntoView({behavior:'auto'})} className="se-home-custom">Explore your map <ChevronDown size={17} aria-hidden="true"/></button>
                  </div>
                  <div className="se-atlas-hero-stats"><span><strong>{catalog.total.toLocaleString('en-GB')}</strong> mapped concepts</span><span><strong>{catalog.groups.areas.length}</strong> specialties</span></div>
                </section>
                <section className="se-atlas-catalog" aria-labelledby="curriculum-explore-heading">
                  <div className="se-atlas-kicker">Your personal atlas</div>
                  <h2 id="curriculum-explore-heading">Discover your knowledge.</h2>
                  <p className="se-atlas-intro">Explore the same curriculum through different clinical perspectives. Every concept has a place.</p>
                  <div className="se-atlas-progress" data-new={catalog.covered===0}><strong>{catalog.total?Math.round(100*catalog.covered/catalog.total):0}%</strong><div><p>{catalog.covered===0?'Your learning map is ready':`${catalog.covered.toLocaleString('en-GB')} of ${catalog.total.toLocaleString('en-GB')} concepts encountered`}</p><div className="se-atlas-track"><span style={{width:(catalog.total?100*catalog.covered/catalog.total:0)+'%'}}/></div><small>{catalog.covered===0?'Your progress will appear as you learn.':'Coverage, not an exam-readiness score.'}</small></div></div>
                  <div className="se-atlas-axes" role="group" aria-label="Browse curriculum by">
                    {([['areas','Systems'],['conditions','Conditions'],['presentations','Presentations']] as const).map(([axis,label])=><button key={axis} type="button" aria-pressed={catalogAxis===axis} onClick={()=>{setCatalogAxis(axis);setCatalogSearch('');setCatalogExpanded(false);setAtlasGroup(null);setAtlasLimit(12)}}>{label}</button>)}
                  </div>
                  <label className="se-atlas-search"><Search size={18} aria-hidden="true"/><input aria-label="Search curriculum" placeholder={catalogAxis==='areas'?'Find a system…':catalogAxis==='conditions'?'Find a condition…':'Find a presentation…'} value={catalogSearch} onChange={e=>{setCatalogSearch(e.target.value);setCatalogExpanded(false)}}/></label>
                  {catalog.covered>0&&<div className="se-atlas-legend"><span><i style={{background:'#66855c'}}/>Stronger</span><span><i style={{background:'#b98069'}}/>Needs work</span><span><i style={{background:'#bfc9b4'}}/>Unseen</span></div>}
                  <div className="se-illustrated-grid">
                    {catalogMatches.slice(0,catalogExpanded?catalogMatches.length:6).map(item=><button key={item.id} type="button" aria-pressed={atlasGroup===item.id} onClick={()=>{setAtlasGroup(item.id);setAtlasLimit(12)}} className="se-illustrated-tile">
                      <AtlasArtwork label={filterLabel(item.id)} axis={catalogAxis}/>
                      <strong className={filterLabel(item.id).split(/\s+/).some(word=>word.length>14)?'se-long-label':undefined}>{filterLabel(item.id)}</strong><small>{item.count.toLocaleString('en-GB')} concepts {item.covered>0&&<span>· {Math.round(100*item.covered/item.count)}% seen</span>}</small>
                      {item.covered>0&&<span className="se-tile-progress" aria-label={`${item.strong} stronger, ${item.weak} need work, ${item.count-item.covered} unseen`}><span style={{width:100*item.strong/item.count+'%',background:'#66855c'}}/><span style={{width:100*item.weak/item.count+'%',background:'#b98069'}}/><span style={{width:100*Math.max(0,item.covered-item.strong-item.weak)/item.count+'%',background:'#9ba791'}}/></span>}
                      <ArrowRight className="se-tile-arrow" size={16} aria-hidden="true"/>
                    </button>)}
                  </div>
                  {!catalogMatches.length&&<p className="se-atlas-intro">{catalogSearch?'No matches in this category.':catalog.total?'Browse available filters in the session builder.':'Loading your curriculum…'}</p>}
                  {catalogMatches.length>6&&<button type="button" className="se-atlas-more" onClick={()=>setCatalogExpanded(v=>!v)}>{catalogExpanded?'Show fewer':'Explore all '+catalogMatches.length}<ChevronDown size={16} aria-hidden="true"/></button>}
                </section>
                {atlasGroup&&<section className="se-atlas-checklist" aria-label="Concept checklist">
                  <div className="se-atlas-kicker">Inside your map</div><h3>{filterLabel(atlasGroup)}</h3>
                  <p className="se-atlas-intro">{atlasConcepts.length.toLocaleString('en-GB')} concepts. Select individual concepts or study this area.</p>
                  <button type="button" className="se-atlas-small" onClick={()=>setAtlasSelection(old=>{const ids=atlasConcepts.slice(0,atlasLimit).map(x=>x.concept_id);return ids.every(id=>old.includes(id))?old.filter(id=>!ids.includes(id)):[...new Set([...old,...ids])]})}>{atlasConcepts.slice(0,atlasLimit).every(x=>atlasSelection.includes(x.concept_id))?'Deselect shown':'Select shown'}</button>
                  {atlasConcepts.slice(0,atlasLimit).map(concept=><label className="se-atlas-concept" key={concept.concept_id}><input type="checkbox" checked={atlasSelection.includes(concept.concept_id)} onChange={e=>setAtlasSelection(old=>e.target.checked?[...new Set([...old,concept.concept_id])]:old.filter(id=>id!==concept.concept_id))}/><span><strong>{concept.title}</strong><small>{concept.mastery_data?.mastery_level===2?'Stronger':concept.mastery_data?.mastery_level===1?'Needs work':concept.mastery_data?.attempts?'Encountered':'Unseen'}</small></span></label>)}
                  {atlasConcepts.length>atlasLimit&&<button type="button" className="se-atlas-more" onClick={()=>setAtlasLimit(n=>n+24)}>Show more concepts</button>}
                </section>}
                <section className="se-atlas-session">
                  <div className="se-atlas-kicker">Your learning experience</div><h3>How would you like to learn?</h3>
                  <p className="se-atlas-intro">{atlasSelection.length?atlasSelection.length+' selected concepts':atlasGroup?selectedPool.length+' concepts in '+filterLabel(atlasGroup):'Your next useful concepts'} · up to 5 per session</p>
                  {atlasSelection.length>0&&<button type="button" className="se-atlas-small" onClick={()=>setAtlasSelection([])}>Clear selection</button>}
                  <div className="se-atlas-formats se-atlas-formats-viva">{([['test','Test me','Clinical cases','◎'],['teach','Teach me','Guided lessons','✳'],['review','Review','Active recall','↻'],['viva','Viva','Hands-free audio','◉']] as const).map(([id,label,desc,icon])=><button key={id} type="button" aria-pressed={atlasFormat===id} onClick={()=>setAtlasFormat(id)}><span aria-hidden="true">{icon}</span><strong>{label}</strong><small>{desc}</small></button>)}</div>
                  {atlasFormat==='viva'&&<p className="se-atlas-intro">{!user||resumable?'Try three spoken demo cases without changing your saved session.':'Answer clinical questions aloud from your selected concepts.'} Keep the page open for this beta.</p>}
                  {(atlasFormat==='teach'||atlasFormat==='review')&&<p className="se-atlas-intro" role="status">This dedicated format is in development. Clinical case testing is available now.</p>}
                  <button type="button" className="se-atlas-begin" disabled={atlasFormat==='teach'||atlasFormat==='review'||(!!user&&!(atlasFormat==='viva'&&resumable)&&!(atlasGroup||atlasSelection.length?selectedPool.length:catalog.total))} onClick={beginAtlas}>{atlasFormat==='viva'?(!user||resumable?'Try voice demo':'Begin viva'):!user?'Sign in to study your selection':'Begin session'}<ArrowRight size={19} aria-hidden="true"/></button>
                  <button type="button" onClick={openFilters} className="se-atlas-small"><SlidersHorizontal size={15} aria-hidden="true"/> Advanced filters</button>
                </section>
                <div className="se-home-essentials"><button type="button" onClick={()=>browseScope(undefined,undefined,undefined,true)}><span>Essentials first</span><small>{catalog.essential?catalog.essential.toLocaleString('en-GB')+' prioritised concepts':'Prioritised core concepts'}</small><ArrowRight size={18} aria-hidden="true"/></button></div>
                {!user&&<button type="button" onClick={()=>navigate('/signin?mode=signup&reason=save&next=/?home=1')} className="mt-4 w-full border-y py-3 text-left text-sm font-semibold" style={{borderColor:P.line}}>Create an account to save your progress →</button>}

                <section className="mt-9 border-t pt-6" style={{ borderColor: P.line }} aria-labelledby="curriculum-assurance-heading">
                  <div className="text-[11px] font-bold uppercase tracking-[0.16em]" style={{ color: P.muted }}>Curriculum & reliability</div>
                  <h2 id="curriculum-assurance-heading" className="mt-2 text-[20px] font-semibold" style={{ color: P.espresso }}>Know what your practice is based on</h2>
                  <p className="mt-2 max-w-[620px] text-[14px] leading-6" style={{ color: P.muted }}>StudyEdit organises practice around UKMLA concepts, but complete alignment with every GMC content-map entry and independent clinical review of every generated question have not yet been established. Check each case's sources and review status in its More options menu.</p>
                  <a href="https://www.gmc-uk.org/-/media/documents/251015---mla-content-map--english--112647970.pdf" target="_blank" rel="noreferrer" className="mt-3 inline-block min-h-11 py-2 text-[14px] font-semibold underline underline-offset-4" style={{ color: P.espresso }}>Read the official GMC MLA content map ↗</a>
                </section>

                {recentSession && (
                  <section className="mt-8 border-t pt-7" style={{ borderColor: P.line }} aria-labelledby="latest-session-heading">
                    <div className="flex items-baseline justify-between gap-4">
                      <h2 id="latest-session-heading" className="text-[15px] font-bold" style={{ color: P.espresso }}>Latest session</h2>
                      <span className="text-[15px] font-semibold" style={{ color: P.muted }}>
                        {recentSession.correct} of {recentSession.answered} correct
                      </span>
                    </div>
                    {!recentSession.completed && <p className="mt-2 text-[14px]" style={{ color: P.muted }}>In progress · {recentSession.answered} of {recentSession.total} answered</p>}
                    <SessionLearningList items={recentSession.items} />
                    {!user && <button type="button" onClick={() => navigate('/signin?mode=signup&reason=save&next=/?home=1')} className="mt-4 min-h-11 text-[15px] font-bold underline underline-offset-4">Save progress to your account</button>}
                  </section>
                )}
              </div>
            )}
            {!showHome && !hasQuestion && !practiceError && (
              <div className="flex items-center gap-2 pt-8 text-[12px] font-semibold" style={{ color: P.muted }} aria-live="polite">
                <span className="h-2 w-2 animate-pulse rounded-full" style={{ backgroundColor: P.sage }} aria-hidden="true" />
                Choosing your first useful case…
              </div>
            )}
            {!showHome && !hasQuestion && practiceError && (
              <div className="max-w-lg border-y border-[#E8DCC4] py-5">
                <div className="text-[12px] font-semibold text-[#746354]">I couldn’t prepare a reliable case just now.</div>
                <p className="mt-2 text-[14px] leading-6 text-[#49382B]">{practiceError}</p>
                <button onClick={() => startRecommended()} className="mt-4 bg-[#1F140C] px-4 py-2.5 text-[12px] font-semibold text-white">Try again</button>
              </div>
            )}
            {hasQuestion && (
              <>
                {showSessionOrientation && (
                  <SessionOrientation
                    questionId={displayQuestions[sessionProgress.currentIndex]?.id}
                    currentIndex={sessionProgress.currentIndex}
                    plannedCount={!restoredDraft && generatingQuestionCount === 0 && launchedRef.current ? Math.min(plannedCount, displayQuestions.length) : plannedCount}
                    answeredCount={sessionProgress.answers.length}
                    scopeLabel={scopeLabel}
                    isTailored={Boolean(activeFilters)}
                    isDemo={isGuestDemo}
                    onExit={() => setExitRequestId(value => value + 1)}
                  />
                )}
                {showSessionOrientation && sessionProgress.currentIndex === 0 && sessionProgress.answers.length === 0 && !hasEvidence && (
                  <section className="pb-5 pt-2" aria-label="Meet your UKMLA tutor">
                    <p className="text-[14px] font-bold tracking-wide" style={{ color: P.muted }}>STUDYEDIT · UKMLA AKT</p>
                    <h1 className="mt-2 text-[27px] font-light leading-tight sm:text-[32px]" style={{ color: P.espresso, fontFamily: "'Fraunces', serif" }}>Learn to think clinically.</h1>
                    <p className="mt-2 text-[16px] leading-6" style={{ color: P.muted }}>Choose an answer, then explain your thinking. Your AI tutor helps you connect the clues and checks your understanding.</p>
                    {isGuestDemo && <p className="mt-2 text-[14px] font-semibold" style={{ color: P.muted }}>Try 3 cases · no account needed</p>}
                  </section>
                )}
                <div className="studyedit-inline-session">
                  <ApplePracticeSession
                    key={sessionInstance}
                    questions={displayQuestions}
                    onComplete={handleComplete}
                    onAnswerSubmit={handleAnswerSubmit}
                    onProgressChange={handleProgressChange}
                    availableFilters={(filterOptions?.custom_filters as string[] | undefined) ?? []}
                    section="UKMLA AKT"
                    currentFormat="ukmla_sba"
                    onAnotherFive={isGuestDemo ? undefined : () => startRecommended(true)}
                    onRestartWithFilters={openFilters}
                    onSessionChromeChange={setShowSessionOrientation}
                    exitRequestId={exitRequestId}
                    persistLaunchState
                    learnerScope={user?.id || 'guest'}
                  />
                </div>
              </>
            )}
          </div>
        </section>

        {!hasQuestion && (
          <footer className="mt-14 flex items-center justify-between border-t pt-5 text-[13px]" style={{ borderColor: P.line, color: P.muted }}>
            <div className="flex gap-4"><button onClick={() => navigate('/privacy')}>Privacy</button><button onClick={() => navigate('/terms')}>Terms</button></div>
            <span>UKMLA AKT</span>
          </footer>
        )}
      </div>

      <PracticeFilterModalParchment
        isOpen={showFilters}
        onClose={closeFilters}
        onApplyFilters={startFilteredSession}
        initialFilters={filterSeed || activeFilters}
      />
    </main>
  );
}

export function LaunchHomePage() {
  const { user, loading } = useAuth();
  const curriculumId = useMemo(() => getUserCurriculumId(user?.id), [user?.id]);

  useEffect(() => {
    if (user?.id) migrateLegacyCurriculumState(user.id);
  }, [user?.id]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4ECDF] px-5 text-[#2A1E16]" aria-live="polite">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-[#746354]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#8FA379]" />Opening StudyEdit…</div>
      </main>
    );
  }

  return <ConceptStoreProvider key={curriculumId} curriculumId={curriculumId}><HomeContent curriculumId={curriculumId} /></ConceptStoreProvider>;
}
