# Architecture decision record — 13 December 2026

## The product boundary

The first experiment is a 5–10 minute lesson on fraction equivalence. Correctness is exact and visually inspectable, and the same idea can be represented as area, pieces of a whole, or intervals. It exposes grounding and misconception failures more cheaply than an open-ended clinical simulation. This is an engineering choice, not evidence that fractions are the best commercial entry market.

The universal abstraction is **observe → choose a teaching move → enact it → obtain learner evidence → update the next move**. The model controls the teaching move and representation; the application controls what actions are valid and what has actually happened.

The interaction that could become distinctive is instantaneous, learner-specific translation between a hand-drawn explanation, a manipulable model and a fresh independent problem, with a cumulative evidence history. Its quality and advantage over a human tutor are hypotheses to test, not claims established by this build.

## What was inspected and reused

- The accessible `noraabdounmohammed/UCAT` repository contains the existing Study Edit application. Its `concept_id`, `prerequisites`, relationship types and learner-event approach informed the new evidence schema. Existing production code and databases were not modified.
- `study-edit-live-voice.vercel.app` has a native `RTCPeerConnection`, a data channel, server-side session exchange, model-driven page navigation, notes and annotations. It uses a fixed 15-page German sequence. It does not send a screenshot of the student's contributions to the model, and its `show_slide` path acknowledges before asynchronous `render()` completes. Its Vercel project had no configured environment variables when inspected.
- `study-edit-german-preview.vercel.app` is a static lesson prototype. Neither deployed source tree was Git-linked. Public voice HTML and Vercel deployment metadata were inspected; Vercel's source-content endpoint truncated the server source, so a full server-source audit was not possible.
- Reused the native WebRTC/session exchange pattern, but replaced page navigation with validated visual actions and rendering barriers. No private PDF text or visuals were copied.

## Chosen stack and alternatives

| Layer | Decision | Evidence and tradeoff |
|---|---|---|
| Voice, visual perception, tools | OpenAI Realtime, default `gpt-realtime-2.1` | Official docs support image input, native audio and function tools. Existing prototype uses the same event family. Account access and actual latency remain untested. |
| Competitor | Evaluate Gemini Live next on the same rubric | Official docs show audio/images, tools, interruptions and ephemeral access. It uses WebSockets with PCM, adding client media plumbing for this pilot; no measured quality claim favors either provider. |
| Media | Native browser WebRTC, server SDP exchange | Established media transport; permanent provider credentials never reach the browser. No separate STT→LLM→TTS application pipeline. Input transcription is optional provider functionality used for observability, not the primary understanding path. |
| Canvas | Small bounded SVG teaching surface and validated interactive components | Zero dependency/license setup, deterministic screenshot generation and exact mathematical state. This is not a newly built infinite whiteboard engine. Arbitrary SVG/HTML/script from the model is rejected. |
| Full canvas SDK | Excalidraw is the next candidate; tldraw also evaluated | Excalidraw has scene read/update APIs. tldraw's agent kit demonstrates observation/action loops and cancellation, but production SDK use requires an appropriate license. Neither is claimed integrated here. Re-evaluate when selection/history/large-space complexity exceeds this bounded surface. |
| Group teaching | LiveKit later | Its documented media, speaker/participant, data and turn-management infrastructure fits group lessons. The participant identity field should be added to events before group rollout. Do not add SFU, diarisation, group privacy or multiplayer state to this proof. |
| Hosting | Dedicated Vercel project | Reuses the connected account and Node serverless infrastructure without touching the main Study Edit site. |
| Persistent learning | In-tab memory, optional local device record and user export | Minimises premature identity/database work and data collection. No cloud lifelong profile is claimed. |

Sources and links are in `RESEARCH.md`.

## Coordination contract

1. The learner speaks continuously through the WebRTC audio track. Semantic VAD detects speech; automatic model response creation is disabled.
2. Speech start immediately mutes playback, sends cancellation/audio-buffer-clear events, and invalidates the current generation epoch. Pen animation checks the same cancellation signal.
3. After the committed audio turn, or a debounced drawing/manipulation, the browser captures both the scene version/object state and a JPEG of what was rendered. Pointer selection includes an object ID, coordinates and optional piece index.
4. The browser waits for the provider's conversation-item acknowledgement before requesting a text/tool planning response. Old screenshots are pruned to the most recent three; vector geometry is summarised rather than sending every stroke point in the text state.
5. Every visual mutation includes `baseVersion`. The whole batch is validated before any commit. Invalid batches change nothing. Obsolete generations and stale versions cannot mutate the current workspace.
6. The renderer performs the move, animates pen points, and waits for browser paint. Function results identify actual success, failure, cancellation and the resulting version. Speech is requested only after this barrier.
7. The subsequent native audio response cannot call tools. A focus ring stays on the confirmed object while the teacher speaks. A new learner contribution cancels this response and any remaining drawing.

**Tradeoff:** Two inference phases add latency in exchange for avoiding descriptions of objects that have not appeared. This is coarse visual-before-speech synchronisation, not word-level alignment of every pen stroke to phonemes. Word timing, streamed action chunks, and concurrent safe narration should be evaluated only after the correctness baseline works. No sub-second target is claimed measured.

There is a bounded two-retry repair loop for invalid tool moves. The system then acknowledges the failure rather than asserting a missing visual exists.

## Learner model

The current concept graph is equal-parts → unit/denominator → equivalence → transfer. It retains Study Edit's stable `concept_id` and `prerequisites` convention.

Two evidence classes are deliberately separate:

- **Observable component evidence:** the learner's chosen numerator/denominator, source event, scene version, task, time, correctness and support history. The checker uses exact integer cross multiplication. The application will not grade a model the learner has never touched.
- **Model interpretation:** an observation of speech/handwriting and a tentative misconception hypothesis. It is marked unverified. It cannot increase mastery by itself.

An independent narrow item-family success rate has a Beta(1,1) prior, updated only by independent component trials. Alpha/beta and the mean are exported with `calibrated:false`. The UI uses evidence statements, not mastery percentages. Guided performance is stored separately. A second teacher speech turn or visual help during an active check conservatively downgrades independence.

The small check bank excludes amounts already recorded in component/text exposures and prior checks; free speech, freehand symbols and every semantic equivalent are not exhaustively indexed. Novelty is therefore bounded by machine-readable exposure history. This should not be called a validated transfer test. Verbal explanations remain separate from a correct manipulation. Retention is always untested until a delayed observation exists.

Next scientific step: calibrate uncertainty and decision utility against held-out delayed assessments. Compare a transparent Bayesian knowledge-tracing or IRT baseline before using an opaque neural learner model. Track prerequisites as hypotheses, not automatically inferred causal diagnoses. Preserve context, hint level, modality, independent attempts, timestamp and intervention version in an append-only evidence schema.

## Privacy, security and generated environments

- No webcam access. Explicit start disclosure covers microphone, text and canvas sent to OpenAI. The application does not store raw audio or transcripts server-side; provider handling follows the configured API account's policies. User-requested learning records may contain brief observations about contributions.
- Persistent device storage is opt-in, with export and delete controls. No research telemetry upload, experimentation enrolment or training consent is silently inferred from starting a lesson.
- The permanent API credential exists only as a Vercel secret and in the server request. A private admission token, same-origin checks, body validation, a per-process connection throttle and existing Vercel protection guard the pilot.
- The timer and per-process throttle are not durable global spend enforcement. Authenticated quotas, abuse protection, server-side call lifecycle enforcement and separate project billing controls are required before public access.
- Model tools accept only bounded data. Text is rendered with `textContent`; tool data cannot create DOM scripts, iframes or network calls. There is no general generated-code execution in this version.
- For a later arbitrary component experiment: generate typed declarative specs first; build/test in a separate disposable sandbox; serve from a separate origin in a restrictive iframe; no same-origin access, tokens, network or storage by default; narrow validated message protocol; CPU/memory/time limits; accessibility and invariant checks before admission. This is proposed, not implemented.

## Defensibility and research design

The defensible asset is not the speech model. It is a consented, reliable map from observable difficulty and context to effective interventions, plus an engine that can enact those interventions and verify the result economically.

Pre-register small comparisons: same objective/time budget, randomly assigned representation order or scaffold policy, independent outcome items, delayed retention at a specified interval, uncertainty and subgroup accessibility analysis. Do not infer intervention efficacy from immediate correctness, enjoyment, time-on-site or voluntary return alone. Record the policy/component/model versions and actual costs. Start with adults; do not silently enrol children or high-stakes learners in experiments.

Next rollout order: validate live grounding and interruption → run the founder acceptance session → test multiple adult learners → delayed retention comparison → add a second subject with a domain validator → authenticated portable learner records → small-group LiveKit experience. The one-to-one engine should earn these expansions through measured results.
