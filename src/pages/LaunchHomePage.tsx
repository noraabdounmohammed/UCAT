import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, SlidersHorizontal, Search, BookOpen, Brain, Layers, ChevronDown } from 'lucide-react';
import { ConceptStoreProvider, useConceptStore } from '@/contexts/ConceptStoreContext';
import { useAuth } from '@/contexts/AuthContext';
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

function recommendationReason(reasonCounts: Array<{ label: string; count: number }>, hasEvidence: boolean) {
  if (!hasEvidence) return 'Choose an answer. Explain your reasoning.';
  const labels: Record<string, (count: number) => string> = {
    'Needs another look': count => `${count} ${count === 1 ? 'area' : 'areas'} to revisit`,
    'Due to revisit': count => `${count} due for review`,
    'Not tested yet': count => `${count} unseen`,
    Reinforcement: count => `${count} to reinforce`,
  };
  const parts = reasonCounts
    .map(({ label, count }) => labels[label]?.(count))
    .filter((value): value is string => Boolean(value));
  return parts.length ? parts.slice(0, 3).join(' · ') : 'Chosen from your current learning picture.';
}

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
  const catalog = useMemo(() => {
    let categories: FilterCategory[] = filterCategories || [];
    let assignments: Record<string, string> = {};
    try {
      if (!categories.length) categories = JSON.parse(localStorage.getItem(curriculumId + '_filter_categories') || localStorage.getItem('filter_categories') || '[]');
      assignments = JSON.parse(localStorage.getItem(curriculumId + '_filter_assignments') || localStorage.getItem('filter_assignments') || '{}');
    } catch { /* catalogue stays available through the session builder */ }
    const find = (...terms: string[]) => categories.find(c => terms.some(t => (c.name + ' ' + c.id).toLowerCase().includes(t)))?.id;
    const ids = { areas: find('specialty', 'system'), conditions: find('condition'), presentations: find('presentation'), facets: find('skill', 'facet', 'other', 'topic') };
    const map = new Map<string, {id: string; count: number; covered: number}>();
    let covered = 0, strong = 0, weak = 0, essential = 0;
    for (const c of concepts || []) {
      const md = c.mastery_data;
      const seen = Boolean(Number(md?.attempts || 0) || Number(md?.mastery_level || 0));
      if (seen) covered++;
      if (Number(md?.mastery_level || 0) === 2) strong++;
      if (Number(md?.mastery_level || 0) === 1) weak++;
      if (isEssentialConcept(c)) essential++;
      for (const tag of new Set(c.custom_filters || [])) {
        const value = map.get(tag) || {id: tag, count: 0, covered: 0};
        value.count++;
        if (seen) value.covered++;
        map.set(tag, value);
      }
    }
    const all = Array.from(map.values());
    const groups = Object.fromEntries(Object.entries(ids).map(([key, id]) => [key, id ? all.filter(x => assignments[x.id] === id).sort((a,b) => b.count-a.count || a.id.localeCompare(b.id)) : []])) as Record<'areas'|'conditions'|'presentations'|'facets', Array<{id:string;count:number;covered:number}>>;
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
  const recommendedReason = useMemo(
    () => recommendationReason(recommendedPlan.reasonCounts, hasEvidence),
    [hasEvidence, recommendedPlan.reasonCounts],
  );
  const recommendedMinutes = recommendedPlan.minutes || Math.max(3, sessionCount * 2);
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

  return (
    <main className="min-h-screen" style={{ backgroundColor: P.cream, color: P.ink }}>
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
              <div className="pt-10 sm:pt-16">
                <section aria-labelledby="studyedit-home-heading">
                  <div className="text-[13px] font-bold uppercase tracking-[0.16em]" style={{ color: P.muted }}>UKMLA AKT</div>
                  <h1 id="studyedit-home-heading" className="mt-3 max-w-[650px] text-[36px] font-light leading-[1.05] tracking-[-0.04em] sm:text-[46px]" style={{ color: P.espresso, fontFamily: "'Fraunces', serif" }}>
                    {hasEvidence ? 'Your learning space.' : 'Learn to think clinically.'}
                  </h1>
                  <p className="mt-4 max-w-[620px] text-[16px] leading-7" style={{ color: P.muted }}>
                    An adaptive UKMLA AKT tutor. Explore the curriculum, practise clinical decisions and find out what to learn next.
                  </p>

                  <button
                    type="button"
                    onClick={() => resumable ? resumeSession() : startRecommended()}
                    disabled={!resumable && !recommendedReady}
                    aria-busy={!resumable && !recommendedReady}
                    className="mt-7 w-full rounded-[24px] px-5 py-5 text-left transition-transform active:scale-[0.99] disabled:cursor-wait disabled:opacity-70 sm:px-6 sm:py-6"
                    style={{ backgroundColor: P.espresso, color: P.cream, boxShadow: '0 12px 30px rgba(31,20,12,.12)' }}
                  >
                    <span className="flex items-center justify-between gap-4 text-[14px] font-semibold">
                      <span style={{ color: '#D9CCB6' }}>{resumable ? 'Pick up where you left off' : !user ? 'Free sample session' : 'Recommended for you'}</span>
                      <span className="shrink-0" style={{ color: '#F4ECDF' }}>
                        {resumable ? `${restoredDraft?.questions.length} cases` : !user ? '3 cases · about 6 min' : recommendedReady ? `${recommendedPlan.count} ${recommendedPlan.count === 1 ? 'case' : 'cases'} · about ${recommendedMinutes} min` : 'Preparing…'}
                      </span>
                    </span>
                    <span className="mt-5 flex items-end gap-4">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[21px] font-bold leading-tight">
                          {resumable ? 'Resume session' : !user ? 'Try clinical practice' : 'Start adaptive session'}
                        </span>
                        <span className="mt-2 block text-[15px] leading-6" style={{ color: '#D9CCB6' }}>{resumable ? `${restoredDraft?.answers.length} of ${restoredDraft?.questions.length} answered` : !user ? 'Experience the reasoning tutor · no account needed' : recommendedReason}</span>
                      </span>
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ backgroundColor: P.cream, color: P.espresso }}>
                        <ArrowRight className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={openFilters}
                    className="mt-3 flex min-h-[82px] w-full items-center gap-4 rounded-[22px] border px-5 text-left transition-colors hover:bg-[#FAF5EC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#8FA379]"
                    style={{ borderColor: P.line, backgroundColor: '#FFFDF8' }}
                  >
                    <SlidersHorizontal className="h-5 w-5 shrink-0" style={{ color: P.muted }} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-bold" style={{ color: P.espresso }}>Tailor your session</span>
                      <span className="mt-1 block text-[15px] leading-5" style={{ color: P.muted }}>Specialty, condition, presentation or skill</span>
                    </span>
                    <ArrowRight className="h-5 w-5 shrink-0" style={{ color: P.muted }} aria-hidden="true" />
                  </button>
                </section>


                <section className="mt-7" aria-labelledby="curriculum-explore-heading">
                  <div className="flex items-end justify-between gap-3">
                    <div><div className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#746354]">Your learning map</div>
                    <h2 id="curriculum-explore-heading" className="mt-1 text-[28px] leading-tight tracking-tight" style={{fontFamily:"'Fraunces', serif"}}>Explore the curriculum.</h2></div>
                    <BookOpen className="mb-1 h-6 w-6 shrink-0 text-[#746354]" aria-hidden="true" />
                  </div>
                  <div className="mt-4 rounded-[22px] border border-[#D9CCB6] bg-[#FFFDF8] p-4 sm:p-5">
                    <div className="flex items-end justify-between gap-3">
                      <div><div className="text-[36px] font-light leading-none tracking-tight text-[#1F140C]" style={{fontFamily:"'Fraunces', serif"}}>{catalog.total ? catalog.total.toLocaleString('en-GB') : '—'}</div><div className="mt-1 text-sm font-medium text-[#746354]">UKMLA learning concepts</div></div>
                      <div className="text-right"><div className="text-[24px] font-semibold text-[#46563D]">{catalog.total ? Math.round(100*catalog.covered/catalog.total) : 0}%</div><div className="text-xs text-[#746354]">encountered</div></div>
                    </div>
                    <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-[#E8DCC4]" aria-label={catalog.total ? catalog.covered+' of '+catalog.total+' concepts encountered' : 'Curriculum loading'}>
                      <div style={{width:catalog.total ? (100*catalog.strong/catalog.total)+'%' : '0%',background:'#8FA379'}}/>
                      <div style={{width:catalog.total ? (100*Math.max(0,catalog.covered-catalog.strong)/catalog.total)+'%' : '0%',background:'#D8AAA1'}}/>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-left">
                      <button type="button" onClick={()=>browseScope(undefined,undefined,'cold')} className="rounded-lg border border-[#E8DCC4] p-2.5 text-left hover:bg-[#F4ECDF]"><strong className="block text-[17px]">{(catalog.total-catalog.covered).toLocaleString('en-GB')}</strong><span className="text-[12px] text-[#746354]">Unseen ↗</span></button>
                      <button type="button" onClick={()=>browseScope(undefined,undefined,'weak')} className="rounded-lg border border-[#E8DCC4] p-2.5 text-left hover:bg-[#F4ECDF]"><strong className="block text-[17px] text-[#9A5148]">{catalog.weak.toLocaleString('en-GB')}</strong><span className="text-[12px] text-[#746354]">Weak ↗</span></button>
                      <div className="rounded-lg border border-[#E8DCC4] p-2.5"><strong className="block text-[17px] text-[#46563D]">{catalog.strong.toLocaleString('en-GB')}</strong><span className="text-[12px] text-[#746354]">Strong</span></div>
                    </div>
                    <p className="mt-3 text-[12px] leading-5 text-[#746354]">Encountered is coverage, not an exam-readiness score. Strong and weak reflect recorded answer history.</p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Browse curriculum by">
                    {([['areas','Specialties'],['conditions','Conditions'],['presentations','Presentations'],['facets','Skills']] as const).map(([axis,label])=><button key={axis} type="button" aria-pressed={catalogAxis===axis} onClick={()=>{setCatalogAxis(axis);setCatalogSearch('');setCatalogExpanded(false)}} className={'rounded-full border px-3 py-2 text-[13px] font-semibold '+(catalogAxis===axis?'border-[#1F140C] bg-[#1F140C] text-[#FAF5EC]':'border-[#D9CCB6] bg-[#FFFDF8] text-[#49382B]')}>{label}{catalog.groups[axis].length>0?' '+catalog.groups[axis].length:''}</button>)}
                  </div>
                  <label className="mt-3 flex items-center gap-2 rounded-xl border border-[#D9CCB6] bg-[#FFFDF8] px-3 py-2"><Search className="h-4 w-4 shrink-0 text-[#746354]" aria-hidden="true"/><input aria-label="Search selected curriculum category" className="w-full bg-transparent py-2 text-[15px] outline-none" placeholder={'Find '+({areas:'a specialty',conditions:'a condition',presentations:'a presentation',facets:'a skill'}[catalogAxis])+'…'} value={catalogSearch} onChange={e=>{setCatalogSearch(e.target.value);setCatalogExpanded(false)}}/></label>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {catalogMatches.slice(0,catalogExpanded?catalogMatches.length:6).map(item=><button key={item.id} type="button" onClick={()=>browseScope(catalogAxis,item.id)} className="flex min-h-[62px] items-center gap-3 rounded-xl border border-[#E0D4C2] bg-[#FFFDF8] px-4 py-3 text-left hover:bg-[#FAF5EC]">
                      <div className="min-w-0 flex-1"><div className="font-semibold leading-5">{filterLabel(item.id)}</div><div className="mt-1 text-xs text-[#746354]">{item.count.toLocaleString('en-GB')} concepts · {Math.round(100*item.covered/item.count)}% encountered</div></div><ArrowRight className="h-4 w-4 shrink-0 text-[#746354]" aria-hidden="true"/>
                    </button>)}
                  </div>
                  {!catalogMatches.length&&<p className="mt-3 text-sm text-[#746354]">{catalogSearch?'No matches in this category.':catalog.total?'Open the session builder to browse available filters.':'Loading your curriculum…'}</p>}
                  {catalogMatches.length>6&&<button type="button" onClick={()=>setCatalogExpanded(v=>!v)} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#D9CCB6] text-sm font-semibold">{catalogExpanded?'Show fewer':'View all '+catalogMatches.length}<ChevronDown className={'h-4 w-4 '+(catalogExpanded?'rotate-180':'')} aria-hidden="true"/></button>}
                </section>
                <section className="mt-8 border-t border-[#E8DCC4] pt-6" aria-labelledby="ways-heading">
                  <div className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#746354]">Choose your approach</div>
                  <h2 id="ways-heading" className="mt-1 text-[26px]" style={{fontFamily:"'Fraunces', serif"}}>Make every session count.</h2>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <button type="button" onClick={()=>resumable?resumeSession():startRecommended()} disabled={!resumable&&!recommendedReady} className="rounded-xl border border-[#D9CCB6] bg-[#FFFDF8] p-4 text-left disabled:opacity-50"><Brain className="h-5 w-5 text-[#647951]" aria-hidden="true"/><strong className="mt-2 block">{user?'Adaptive practice':'Try the tutor'}</strong><span className="mt-1 block text-sm leading-5 text-[#746354]">{user?'Work on concepts selected from your learning history.':'Three sample clinical cases with reasoning feedback.'}</span></button>
                    <button type="button" onClick={()=>browseScope(undefined,undefined,undefined,true)} className="rounded-xl border border-[#D9CCB6] bg-[#FFFDF8] p-4 text-left"><Layers className="h-5 w-5 text-[#9A5148]" aria-hidden="true"/><strong className="mt-2 block">Essentials first</strong><span className="mt-1 block text-sm leading-5 text-[#746354]">{catalog.essential?catalog.essential.toLocaleString('en-GB')+' prioritised concepts. ':'Prioritise core content. '}Focus your session.</span></button>
                  </div>
                  {!user&&<button type="button" onClick={()=>navigate('/signin?mode=signup&reason=save&next=/?home=1')} className="mt-3 w-full rounded-xl border border-[#D9CCB6] p-3 text-left text-sm font-semibold">Create an account to save your learning history <span aria-hidden="true">→</span></button>}
                </section>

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
