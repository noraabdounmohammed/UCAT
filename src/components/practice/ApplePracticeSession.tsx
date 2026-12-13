import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { QuestionRenderer } from './QuestionRenderer';
import { ModernFlashcard } from './ModernFlashcard';
import { UkmlaSBAQuestion } from './UkmlaSBAQuestion';
import { cn } from '@/lib/utils';
import './apple-question-styles.css';
import { QuestionData } from './questionTypes';
import { SessionReviewScreen } from './SessionReviewScreen';
import { SessionAnswer, SessionProgressDropdown } from './SessionProgressDropdown';
import type { ConfidenceLevel, TutorTurn } from './UkmlaSBAQuestion';
import { readLaunchSessionDraft, writeLaunchSessionDraft } from '@/lib/launchSessionDraft';
import { saveSessionLearning } from '@/lib/sessionLearning';
import { track } from '@/instrumentation/events';
import { LiveCoach, type CoachAnswer } from './LiveCoach';
import { coachInvite, toCoachCase, type CoachCase } from '@/lib/liveCoach';

interface PracticeSessionProps {
  questions: QuestionData[];
  onComplete: () => void;
  onAnswerSubmit?: (questionId: string, isCorrect: boolean, selectedOption?: string, confidence?: ConfidenceLevel) => void;
  onProgressChange?: (currentIndex: number, answers: SessionAnswer[]) => void;
  onAnotherFive?: (filter?: string) => void;
  availableFilters?: string[];
  activeFilter?: string | null;
  section?: string;
  defaultFormat?: 'flashcard' | 'sba' | 'ukmla_sba' | 'mindmap';
  currentFormat?: string;
  onChangeFormat?: (format: string) => void;
  onRestartWithFilters?: (filters?: unknown) => void;
  onSessionChromeChange?: (visible: boolean) => void;
  exitRequestId?: number;
  persistLaunchState?: boolean;
  learnerScope?: string;
}

export function ApplePracticeSession({
  questions,
  onComplete,
  onAnswerSubmit,
  onAnotherFive,
  availableFilters = [],
  activeFilter = null,
  section,
  defaultFormat = 'ukmla_sba',
  onChangeFormat,
  onRestartWithFilters,
  onSessionChromeChange,
  onProgressChange,
  exitRequestId = 0,
  persistLaunchState = false,
  learnerScope = 'guest',
}: PracticeSessionProps) {
  const initialDraft = useMemo(() => persistLaunchState ? readLaunchSessionDraft(learnerScope) : null, [persistLaunchState, learnerScope]);
  const [currentIndex, setCurrentIndex] = useState(initialDraft?.currentIndex || 0);
  const [sessionAnswers, setSessionAnswers] = useState<SessionAnswer[]>(initialDraft?.answers || []);
  const [showReview, setShowReview] = useState(Boolean(initialDraft?.showReview));
  const [activeQuestions, setActiveQuestions] = useState<QuestionData[]>(initialDraft?.questions || questions);
  const [sessionKey, setSessionKey] = useState(0);
  const [voiceCases,setVoiceCases]=useState<CoachCase[]|null>(null);
  const voiceSaved=useRef(new Set<string>());
  const [reviewingQuestionIndex, setReviewingQuestionIndex] = useState<number | null>(initialDraft?.reviewingQuestionIndex ?? null);
  const sessionStartedAtRef = useRef(initialDraft?.startedAt || Date.now());
  const completionRecordedRef = useRef(Boolean(initialDraft?.showReview));
  const startTrackedRef = useRef(false);
  const tutorTrackedRef = useRef(false);

  useEffect(() => {
    if (startTrackedRef.current || !questions.length || initialDraft?.showReview) return;
    startTrackedRef.current = true;
    let returning = false;
    try { returning = Number(localStorage.getItem('studyedit_completed_sessions_v1') || 0) > 0; } catch { /* Optional context. */ }
    track('pilot_session_started', { case_count: questions.length, resumed: Boolean(initialDraft?.answers.length), returning });
  }, [initialDraft, questions.length]);

  useEffect(() => {
    if (tutorTrackedRef.current || !sessionAnswers.some(answer => answer.tutorTurns?.some(turn => turn.role === 'student'))) return;
    tutorTrackedRef.current = true;
    track('pilot_tutor_used');
  }, [sessionAnswers]);

  const questionsRef = useRef<QuestionData[]>(initialDraft?.questions || questions);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveQuestions(questions);
  }, [questions]);

  useEffect(() => {
    if (activeQuestions && activeQuestions.length > 0) questionsRef.current = activeQuestions;
  }, [activeQuestions]);

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    onProgressChange?.(currentIndex, sessionAnswers);
  }, [currentIndex, onProgressChange, sessionAnswers]);

  useEffect(() => {
    onSessionChromeChange?.(!showReview && reviewingQuestionIndex === null);
  }, [onSessionChromeChange, reviewingQuestionIndex, showReview]);

  useEffect(() => {
    if (exitRequestId > 0) onComplete();
  }, [exitRequestId]);

  useEffect(() => {
    if (!persistLaunchState || !activeQuestions.length) return;
    writeLaunchSessionDraft({
      questions: activeQuestions,
      answers: sessionAnswers,
      currentIndex,
      showReview,
      reviewingQuestionIndex,
      startedAt: sessionStartedAtRef.current,
      learnerScope,
    });
    saveSessionLearning(learnerScope, activeQuestions, sessionAnswers, sessionStartedAtRef.current, showReview);
  }, [activeQuestions, currentIndex, learnerScope, persistLaunchState, reviewingQuestionIndex, sessionAnswers, showReview]);

  useEffect(() => {
    if (!showReview || completionRecordedRef.current) return;
    completionRecordedRef.current = true;
    track('pilot_session_completed', { case_count: activeQuestions.length, answered_count: sessionAnswers.length });
    try {
      const key = 'studyedit_completed_sessions_v1';
      const completedSessions = Math.max(0, Number(localStorage.getItem(key) || 0)) + 1;
      localStorage.setItem(key, String(completedSessions));
      window.dispatchEvent(new CustomEvent('studyedit:session-reviewed', { detail: { completedSessions } }));
    } catch {
      // Install-prompt timing is an enhancement and must never interrupt review.
    }
  }, [showReview, activeQuestions.length, sessionAnswers.length]);

  const handlePreviousQuestion = useCallback(() => {
    if (currentIndex > 0) setCurrentIndex(currentIndex - 1);
  }, [currentIndex]);

  const advanceNow = useCallback(() => {
    if (currentIndex < questionsRef.current.length - 1) {
      setCurrentIndex(currentIndex + 1);
      window.scrollTo(0, 0);
    } else {
      setShowReview(true);
    }
  }, [currentIndex]);

  const handleNextQuestion = useCallback(() => {
    advanceNow();
  }, [advanceNow]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const currentQuestion = questionsRef.current[currentIndex];
      const format = currentQuestion?.format || defaultFormat;
      const tutorLedSba = format === 'sba' || format === 'ukmla_sba';
      if (format === 'flashcard' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;

      switch (event.key) {
        case 'ArrowLeft':
        case 'h':
          if (!tutorLedSba) {
            event.preventDefault();
            handlePreviousQuestion();
          }
          break;
        case 'ArrowRight':
        case 'l':
          if (!tutorLedSba) {
            event.preventDefault();
            handleNextQuestion();
          }
          break;
        case 'Escape':
          event.preventDefault();
          onComplete();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, defaultFormat, handlePreviousQuestion, handleNextQuestion, onComplete]);

  const currentQuestion = activeQuestions[currentIndex];
  const questionId = useMemo(() => currentQuestion?.id || `question-${currentIndex}`, [currentQuestion, currentIndex]);

  const questionContent = useMemo(() => {
    const q = currentQuestion;
    const questionText = q.question_stem || q.question || q.content || q.individual_question || '';
    const options = q.options.map((option, index) => {
      if (typeof option === 'string') return { id: String.fromCharCode(65 + index), text: option };
      return option;
    });

    let correctAnswer = q.correctAnswer ?? q.correct_answer ?? 'A';
    if (typeof correctAnswer === 'number') correctAnswer = String.fromCharCode(65 + correctAnswer);

    return {
      id: q.id,
      question: questionText,
      stem: questionText,
      options,
      correctAnswer,
      explanation: q.explanation || q.worked_solution || '',
      format: q.format || defaultFormat
    };
  }, [currentQuestion, defaultFormat]);

  const recordAnswer = (isCorrect: boolean, selectedOption?: string, confidence?: ConfidenceLevel) => {
    const q = questionsRef.current[currentIndex];
    const topic = (q?.title || q?.topic || '') as string;
    setSessionAnswers(prev => {
      const without = prev.filter(a => a.questionIndex !== currentIndex);
      return [...without, { questionIndex: currentIndex, isCorrect, topic, selectedOption, confidence }];
    });
  };

  const recordTutorTurns = useCallback((turns: TutorTurn[]) => {
    setSessionAnswers(previous => previous.map(answer =>
      answer.questionIndex === currentIndex ? { ...answer, tutorTurns: turns } : answer
    ));
  }, [currentIndex]);

  const recordPassedChecks = useCallback((passedChecks: number) => {
    setSessionAnswers(previous => previous.map(answer => answer.questionIndex === currentIndex
      ? { ...answer, passedChecks: Math.max(answer.passedChecks || 0, passedChecks) } : answer));
  }, [currentIndex]);

  const handleRetryIncorrect = () => {
    voiceSaved.current.clear();
    setVoiceCases(null);
    const incorrectIndices = sessionAnswers.filter(a => !a.isCorrect).map(a => a.questionIndex);
    const incorrectQuestions = incorrectIndices.map(i => activeQuestions[i]).filter(Boolean);
    if (incorrectQuestions.length === 0) return;

    incorrectQuestions.forEach(q => {
      if (!q) return;
      const key = `sba_answer_${q.id || q.question?.substring(0, 50)}`;
      sessionStorage.removeItem(key);
    });

    setActiveQuestions(incorrectQuestions);
    questionsRef.current = incorrectQuestions;
    setSessionAnswers([]);
    setCurrentIndex(0);
    setShowReview(false);
    setSessionKey(k => k + 1);
    sessionStartedAtRef.current = Date.now();
    completionRecordedRef.current = false;
    window.scrollTo(0, 0);
  };

  const finishSession = useCallback(() => {
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (questionContent.format === 'flashcard' || questionContent.format === 'sba' || questionContent.format === 'ukmla_sba') {
      const prevBodyBg = document.body.style.backgroundColor;
      const prevHtmlBg = (document.documentElement as HTMLElement).style.backgroundColor;
      document.body.style.backgroundColor = '#F4ECDF';
      (document.documentElement as HTMLElement).style.backgroundColor = '#F4ECDF';
      return () => {
        document.body.style.backgroundColor = prevBodyBg;
        (document.documentElement as HTMLElement).style.backgroundColor = prevHtmlBg;
      };
    }
  }, [questionContent.format]);

  const handleViewQuestion = useCallback((questionIndex: number) => {
    setReviewingQuestionIndex(questionIndex);
    setShowReview(false);
  }, []);

  const handleBackToReview = useCallback(() => {
    setReviewingQuestionIndex(null);
    setShowReview(true);
  }, []);

  if (showReview) {
    return (
      <SessionReviewScreen
        answers={sessionAnswers}
        questions={activeQuestions}
        onRetryIncorrect={handleRetryIncorrect}
        onDone={finishSession}
        onAnotherFive={onAnotherFive}
        onViewQuestion={handleViewQuestion}
        sessionDuration={Math.max(1, Math.round((Date.now() - sessionStartedAtRef.current) / 1000))}
      />
    );
  }

  if (reviewingQuestionIndex !== null) {
    const reviewQuestion = activeQuestions[reviewingQuestionIndex];
    const reviewAnswer = sessionAnswers.find(a => a.questionIndex === reviewingQuestionIndex);
    const format = reviewQuestion.format || defaultFormat;

    return (
      <div className="flex h-screen flex-col overflow-hidden bg-[#F4ECDF]">
        <header className="sticky top-0 z-10 border-b border-[#E8DCC4] bg-[#F4ECDF]/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
            <button onClick={handleBackToReview} className="flex items-center gap-2 text-[#8A7560] transition-colors hover:text-[#1F140C]">
              <ChevronLeft className="h-5 w-5" />
              <span className="text-sm font-medium">Back to review</span>
            </button>
            <div className="flex-1" />
            <span className="text-xs text-[#8A7560]">Question {reviewingQuestionIndex + 1} of {activeQuestions.length}</span>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-4xl px-4 py-6">
            {format === 'flashcard' ? (
              <ModernFlashcard key={`review-${reviewingQuestionIndex}`} question={reviewQuestion} onAnswer={() => {}} onNext={handleBackToReview} />
            ) : (
              <UkmlaSBAQuestion
                key={`review-${reviewingQuestionIndex}`}
                question={reviewQuestion}
                onAnswer={() => {}}
                onNext={handleBackToReview}
                currentIndex={reviewingQuestionIndex}
                totalQuestions={activeQuestions.length}
                preSelectedAnswer={reviewAnswer?.selectedOption}
                preSubmitted={true}
                preTutorTurns={reviewAnswer?.tutorTurns}
                prePassedChecks={reviewAnswer?.passedChecks}
                preConfidence={reviewAnswer?.confidence}
                onTutorTurnsChange={turns => setSessionAnswers(previous => previous.map(answer => answer.questionIndex === reviewingQuestionIndex ? { ...answer, tutorTurns: turns } : answer))}
                onPassedChecksChange={passedChecks => setSessionAnswers(previous => previous.map(answer => answer.questionIndex === reviewingQuestionIndex ? { ...answer, passedChecks } : answer))}
                nextButtonText="Back to review"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  const openVoice=()=>{
    const cases:CoachCase[]=[];
    for(let i=currentIndex;i<activeQuestions.length&&cases.length<30;i++){
      const q=toCoachCase(activeQuestions[i],i);
      if(!q||sessionAnswers.some(a=>a.questionIndex===i)||cases.some(c=>c.id===q.id))break;
      cases.push(q);
    }
    if(cases.length)setVoiceCases(cases);
  };
  const submitVoice=(a:CoachAnswer)=>{
    const q=voiceCases?.find(x=>x.id===a.id);
    if(!q||a.assisted||voiceSaved.current.has(q.id)||sessionAnswers.some(x=>x.questionIndex===q.position)||activeQuestions[q.position]?.id!==q.id)return;
    voiceSaved.current.add(q.id);
    const correct=a.choice===q.correct;
    const selectedOption=q.optionIds[a.choice];
    const original=activeQuestions[q.position];
    const topic=String(original.topic||original.title||'');
    setSessionAnswers(prev=>prev.some(x=>x.questionIndex===q.position)?prev:[...prev,{questionIndex:q.position,isCorrect:correct,topic,selectedOption,confidence:a.confidence}]);
    try { localStorage.setItem('question_progress_'+learnerScope+'_'+q.id,JSON.stringify({status:correct?'correct':'incorrect',topic,skill:Array.isArray(original.tags)?String(original.tags[0]||''):'Unknown Skill',section:section||'Unknown Section',learnerScope,timestamp:new Date().toISOString()})); } catch {}
    onAnswerSubmit?.(q.id,correct,selectedOption,a.confidence);
  };
  if(voiceCases){return <div className="flex h-screen flex-col overflow-hidden bg-[#F4ECDF]"><LiveCoach cases={voiceCases} invite={coachInvite()} onAnswer={submitVoice} onPosition={setCurrentIndex} onReturn={completed=>{if(completed){const end=voiceCases[voiceCases.length-1].position;if(end+1<activeQuestions.length)setCurrentIndex(end+1);else setShowReview(true)}setVoiceCases(null)}}/></div>}
  const isSba = questionContent.format === 'flashcard' || questionContent.format === 'sba' || questionContent.format === 'ukmla_sba';

  return (
    <div className={cn('flex h-screen flex-col overflow-hidden', isSba ? 'bg-[#F4ECDF]' : 'bg-gradient-to-br from-stone-50 to-stone-100/50')}>
      {!isSba && (
        <header className="sticky top-0 z-10 border-b border-white/30 bg-white/60 backdrop-blur-2xl">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
            <button onClick={onComplete} className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-black/5">
              <X className="h-5 w-5 text-zinc-600" />
            </button>
            <div className="flex items-center gap-2">
              <div className="rounded-lg border border-black/[0.08] bg-white/60 px-3 py-1.5 backdrop-blur-xl">
                <span className="text-[15px] font-semibold text-zinc-900">{currentIndex + 1}</span>
                <span className="mx-1 text-[13px] text-zinc-500">of</span>
                <span className="text-[15px] font-medium text-zinc-600">{activeQuestions.length}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {sessionAnswers.length > 0 && <SessionProgressDropdown answers={sessionAnswers} total={activeQuestions.length} currentIndex={currentIndex} isLightMode={true} />}
              <button onClick={handlePreviousQuestion} disabled={currentIndex === 0} className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-600 disabled:text-zinc-300">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button onClick={handleNextQuestion} className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-600">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>
      )}

      {coachInvite() && !sessionAnswers.some(a=>a.questionIndex===currentIndex) && toCoachCase(currentQuestion,currentIndex) && (
        <div className="flex justify-end border-b border-[#E8DCC4] bg-[#F4ECDF] px-4 py-2"><button type="button" onClick={openVoice} className="min-h-[44px] rounded-full border border-[#C3CDB5] bg-[#E2E9D5] px-4 text-sm font-semibold text-[#344B36]">🎧 Live tutor · Beta</button></div>
      )}
      <div className={isSba ? 'flex-1 overflow-y-auto' : 'flex-1 overflow-auto'} ref={containerRef}>
        <QuestionRenderer
          key={`${sessionKey}-${currentIndex}`}
          question={{
            ...currentQuestion,
            options: questionContent.options,
            correctAnswer: questionContent.correctAnswer,
            question: questionContent.question,
            explanation: questionContent.explanation
          }}
          format={questionContent.format}
          onAnswer={(isCorrect, selectedOption, confidence) => {
            recordAnswer(isCorrect, selectedOption, confidence);
            const status = isCorrect ? 'correct' : 'incorrect';
            const topic = currentQuestion.topic || 'Unknown Topic';
            const skill = Array.isArray(currentQuestion.tags) ? currentQuestion.tags[0] : 'Unknown Skill';
            const currentSection = section || 'Unknown Section';
            try {
              const progressKey = `question_progress_${learnerScope}_${questionId}`;
              const progressData = { status, topic: String(topic), skill: String(skill), section: String(currentSection), learnerScope, timestamp: new Date().toISOString() };
              localStorage.setItem(progressKey, JSON.stringify(progressData));
            } catch (error) {
              console.error('Failed to save progress:', error);
            }
            if (onAnswerSubmit) onAnswerSubmit(questionId, isCorrect, selectedOption, confidence);
          }}
          onNext={handleNextQuestion}
          onPrevious={handlePreviousQuestion}
          onExit={onComplete}
          currentIndex={currentIndex}
          totalCards={activeQuestions.length}
          availableFilters={availableFilters}
          activeFilter={activeFilter}
          onFilterSelect={onAnotherFive}
          onChangeFormat={onChangeFormat}
          onRestartWithFilters={onRestartWithFilters}
          onTutorTurnsChange={recordTutorTurns}
          onPassedChecksChange={recordPassedChecks}
          restoredAnswer={voiceSaved.current.has(questionId) ? sessionAnswers.find(answer => answer.questionIndex === currentIndex) : sessionKey === 0 ? initialDraft?.answers.find(answer => answer.questionIndex === currentIndex) : undefined}
        />
      </div>

    </div>
  );
}
