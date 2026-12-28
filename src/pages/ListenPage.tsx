import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Headphones, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ConceptStoreProvider, useConceptStore } from '@/contexts/ConceptStoreContext';
import { getUserCurriculumId } from '@/utils/curriculumScope';
import { readLaunchSessionDraft } from '@/lib/launchSessionDraft';
import { GUEST_DEMO_CASES } from '@/lib/guestDemoCases';
import { buildSpoilerSafeSessionPlan } from '@/lib/sessionPlan';
import { buildListenSession } from '@/lib/listenSession';
import type { QuestionData } from '@/components/practice/questionTypes';

function ListenContent() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { concepts, practiceQuestions, startPractice, setPracticeSelection } = useConceptStore();
  const saved = useMemo(() => readLaunchSessionDraft(user?.id || 'guest')?.questions || [], [user?.id]);
  const [lesson, setLesson] = useState(() => {
    const draft = buildListenSession(saved);
    return draft.included.length ? draft : buildListenSession(GUEST_DEMO_CASES);
  });
  const [label, setLabel] = useState(() => buildListenSession(saved).included.length ? 'Your saved practice cases' : 'Essential clinical cases');
  const [preparingCases, setPreparingCases] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Ready to prepare');
  const [speed, setSpeed] = useState(1);
  const [ready, setReady] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const url = useRef('');
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const pendingCases = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const player = audio.current;
    return () => {
      mounted.current = false;
      request.current?.abort();
      player?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      }
    };
  }, []);

  function clearAudio() {
    request.current?.abort();
    request.current = null;
    audio.current?.pause();
    audio.current?.removeAttribute('src');
    audio.current?.load();
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
    setReady(false);
    setLoadingAudio(false);
  }

  useEffect(() => {
    if (!pendingCases.current || preparingCases) return;
    pendingCases.current = false;
    const next = buildListenSession((practiceQuestions || []) as QuestionData[]);
    if (next.included.length) {
      setLesson(next);
      setLabel('Recommended for you');
      setStatus('Ready to prepare');
    } else {
      setError('No suitable audio-only cases were returned. You can still listen to the previous selection.');
      setStatus('Ready to prepare');
    }
  }, [practiceQuestions, preparingCases]);

  async function recommend() {
    if (preparingCases || loadingAudio || !concepts?.length) return;
    clearAudio();
    setError('');
    const plan = buildSpoilerSafeSessionPlan(concepts, 3);
    if (!plan.selected.length) { setError('No recommended concepts available yet.'); return; }
    setPreparingCases(true);
    setStatus('Choosing cases for you…');
    try {
      setPracticeSelection(plan.selected.map(c => c.concept_id));
      await startPractice({ study_mode: 'smart', target_formats: ['ukmla_sba'], question_count: 3, replace_current: true });
      if (mounted.current) pendingCases.current = true;
    } catch {
      if (mounted.current) { setError('Unable to prepare recommended cases. Please try again.'); setStatus('Ready to prepare'); }
    } finally { if (mounted.current) setPreparingCases(false); }
  }

  function selectCases(questions: QuestionData[], title: string) {
    const next = buildListenSession(questions);
    if (!next.included.length) return;
    clearAudio();
    setLesson(next);
    setLabel(title);
    setError('');
    setStatus('Ready to prepare');
  }

  async function prepareAudio() {
    if (loadingAudio || preparingCases || !lesson.script) return;
    clearAudio();
    const controller = new AbortController();
    request.current = controller;
    setLoadingAudio(true);
    setError('');
    setStatus('Preparing your audio…');
    try {
      const response = await fetch('/.netlify/functions/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: lesson.script, mode: 'listen' }),
        signal: controller.signal,
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('audio/')) {
        throw new Error('Audio service unavailable');
      }
      const blob = await response.blob();
      if (!mounted.current || controller.signal.aborted || !audio.current) return;
      url.current = URL.createObjectURL(blob);
      audio.current.src = url.current;
      audio.current.playbackRate = speed;
      setReady(true);
      setStatus('Audio ready — press play');
      if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({ title: label, artist: 'Study Edit · Listen', album: 'UKMLA AKT' });
      }
      try { await audio.current.play(); } catch { /* Some mobile browsers require another tap. */ }
    } catch {
      if (!controller.signal.aborted && mounted.current) {
        setError('The tutor audio could not be prepared. Please try again. Your regular practice is unaffected.');
        setStatus('Audio unavailable');
      }
    } finally {
      if (mounted.current && request.current === controller) { setLoadingAudio(false); request.current = null; }
    }
  }

  return (
    <main className="min-h-screen bg-[#F4ECDF] px-5 pb-12 pt-6 text-[#2A1E16]">
      <div className="mx-auto max-w-[560px]">
        <header className="flex items-center justify-between">
          <button type="button" onClick={() => navigate('/?home=1')} className="flex min-h-11 items-center gap-2 text-sm font-bold text-[#746354]"><ArrowLeft className="h-4 w-4" /> Home</button>
          <span className="text-[19px] font-extrabold tracking-tight text-[#1F140C]">studyedit.</span>
        </header>
        <div className="mt-10 text-[12px] font-bold uppercase tracking-[0.16em] text-[#746354]">Live · Listen only</div>
        <h1 className="mt-3 text-[42px] font-light leading-[1.05] tracking-[-0.04em]" style={{ fontFamily: "'Fraunces', Georgia, serif" }}>Take your study on a walk.</h1>
        <p className="mt-4 leading-7 text-[#746354]">Your tutor reads the cases, gives you time to think and explains the answers. No microphone or screen required during playback.</p>
        <section className="mt-7 rounded-[28px] border border-[#E8DCC4] bg-[#FFFDF8] p-5 sm:p-7">
          <div className="mx-auto grid h-28 w-28 place-items-center rounded-full bg-[#DCE5D3] text-[#3D5944]"><Headphones className="h-12 w-12" aria-hidden="true" /></div>
          <div className="mt-6 text-center">
            <h2 className="text-[22px] font-semibold">{label}</h2>
            <p className="mt-1 text-sm text-[#746354]">{lesson.included.length} cases · UKMLA AKT</p>
          </div>
          <p role="status" className="mt-5 text-center text-sm text-[#746354]">{status}</p>
          <audio ref={audio} controls={ready} preload="metadata" className={ready ? 'mt-4 w-full' : 'hidden'}
            aria-label="Study Edit lesson audio"
            onPlay={() => { setStatus('Listening'); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; }}
            onPause={() => { if (audio.current?.src && !audio.current.ended) setStatus('Paused'); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; }}
            onEnded={() => { setStatus('Session complete'); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none'; }}
            onError={() => { if (url.current) { setError('Playback failed. Please prepare the audio again.'); setReady(false); setStatus('Audio unavailable'); } }}
          />
          {!ready && <button type="button" onClick={() => void prepareAudio()} disabled={loadingAudio || preparingCases || !lesson.script}
            className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1F140C] px-4 font-bold text-[#F4ECDF] disabled:opacity-50">
            {loadingAudio ? <><Loader2 className="h-4 w-4 animate-spin" /> Preparing audio</> : 'Prepare & listen'}
          </button>}
          {ready && <div className="mt-4 flex justify-center"><label className="text-sm text-[#746354]">Playback speed <select className="ml-2 rounded border border-[#E8DCC4] bg-white p-2" value={speed} onChange={event => { const rate = Number(event.target.value); setSpeed(rate); if (audio.current) audio.current.playbackRate = rate; }}>
            {[0.8, 1, 1.2, 1.5].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
          </select></label></div>}
          {error && <p role="alert" className="mt-4 text-sm text-[#963D32]">{error}</p>}
          <p className="mt-5 text-center text-xs leading-5 text-[#746354]">AI-narrated audio. Lock-screen and headphone controls depend on your device and browser.</p>
        </section>
        <section className="mt-6 space-y-3">
          {user && <button type="button" onClick={() => void recommend()} disabled={preparingCases || loadingAudio || !concepts?.length} className="min-h-12 w-full rounded-[18px] border border-[#E8DCC4] bg-[#FFFDF8] px-4 text-left font-semibold disabled:opacity-50">{preparingCases ? 'Choosing your cases…' : 'Choose recommended cases'}</button>}
          {saved.length > 0 && <button type="button" onClick={() => selectCases(saved, 'Your saved practice cases')} disabled={preparingCases || loadingAudio} className="min-h-12 w-full rounded-[18px] border border-[#E8DCC4] bg-[#FFFDF8] px-4 text-left font-semibold disabled:opacity-50">Listen to saved practice</button>}
          <button type="button" onClick={() => selectCases(GUEST_DEMO_CASES, 'Essential clinical cases')} disabled={preparingCases || loadingAudio} className="min-h-12 w-full rounded-[18px] border border-[#E8DCC4] bg-[#FFFDF8] px-4 text-left font-semibold disabled:opacity-50">Essential clinical cases</button>
        </section>
        <details className="mt-6 border-t border-[#E8DCC4] pt-5">
          <summary className="cursor-pointer font-semibold">Transcript & sources</summary>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-7">{lesson.script}</p>
          <div className="mt-4 space-y-2">{lesson.included.map(q => <div key={q.id} className="text-sm">{q.guideline_url && /^https:\/\//i.test(q.guideline_url) ? <a href={q.guideline_url} target="_blank" rel="noreferrer" className="underline">{q.guideline || 'Case source'}</a> : <span>{q.guideline || 'Source not supplied for this case'}</span>}</div>)}</div>
        </details>
        <p className="mt-6 text-sm leading-6 text-[#746354]">Listening is revision, not an assessed answer. It does not change your mastery score. Generated cases may not have been independently reviewed; check the linked sources.</p>
      </div>
    </main>
  );
}

export function ListenPage() {
  const { user, loading } = useAuth();
  const curriculumId = getUserCurriculumId(user?.id);
  if (loading) return <main className="min-h-screen bg-[#F4ECDF] p-6 text-[#746354]">Opening Listen…</main>;
  return <ConceptStoreProvider key={curriculumId} curriculumId={curriculumId}><ListenContent /></ConceptStoreProvider>;
}
