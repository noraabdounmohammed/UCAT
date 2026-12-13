# Verification — 13 December 2026

## Scope and honesty boundary

Story: learner opens the hosted studio → grants microphone permission → server authorises a provider session → WebRTC carries audio → current canvas observations are acknowledged → model chooses tools → rendered actions are acknowledged → teacher speaks → actual learner work updates the evidence record.

The provider boundary is currently blocked by a missing `OPENAI_API_KEY`. The founder chose to configure it later. Local transport tests use explicit test doubles; these are not evidence of a working provider connection or good teaching. There is no fake teacher in the user-facing product.

## Automated checks

`npm test`: **32 tests passed** across domain, controller and server boundaries. Tested stale-version rejection, atomic validation, cancellation, duplicate-event idempotency, drawing-before-speech order, late-audio rejection, exact fraction evaluation, guided versus independent evidence, bounded novelty, tentative observations, cost accounting, credential handling, invitation/origin checks, request validation and sanitised provider errors.

An initial controller test had an incomplete function-call fixture. It was corrected to match the provider envelope and to assert an explicit event order rather than an index inequality that could pass on an absent event. The corrected suite passes. This does not validate the provider's real event stream.

`npm run build`: passed. The deployment contains static ES modules and a separate Node API function. No third-party browser packages or arbitrary generated code are required.

## Browser observations

In the supported browser, the studio rendered with a blank teaching surface and the explicit offline state. Opening the component chooser, adding a bar, selecting real pieces and changing the denominator updated both SVG and accessible control state. For example, selecting a quarter changed the display from 0/4 to 1/4; repartitioning to fifths reset the selection and displayed 0/5.

Captured console errors at that point came from the browser's extension metadata bridge, not the application module URLs. Additional browser checks and deployed status are appended below as completed.

## Acceptance matrix

| User acceptance test | Implemented mechanism | Verified outcome |
|---|---|---|
| Blank canvas and natural opening | Blank scene; unscripted opening requested only after session confirmation | Blank state verified. Spoken opening blocked. |
| Draw an explanation from scratch | Bounded pen-point tool, progressive drawing and paint barrier | Controller order tested. Model-generated drawing not yet observed. |
| Unexpected learner drawing | Actual pointer strokes plus event-driven JPEG and scene summary | Drawing transport code present; model interpretation unverified. |
| Deliberate misconception | Actual audio/image/component input and tentative observation tool | Mathematical errors detected by local checker. Semantic diagnosis unverified. |
| Interrupt speech and drawing | VAD event → local mute, provider clear/cancel, epoch invalidation, animation abort | Cancellation/order tests pass. Real acoustic timing unmeasured. |
| Point and ask “this?” | Selected object ID, coordinates, part index and screenshot | State test passes. Live referent interpretation unverified. |
| “I still don't understand” | Policy chooses a different validated representation | Three components implemented. Adaptive model choice unverified. |
| Already understands | Diagnostic-first policy, skip to held-out construction | Policy implemented. Live skipping behaviour unverified. |
| Manipulate simulation | Click/keyboard input, structured values, debounced observation | Browser value updates verified. Teacher reaction blocked. |
| Novel independent problem | Small item generator, no worked examples, exact checker, support history | Domain tests pass. Live conduct and verbal reasoning unverified. |
| Concise learning record | Evidence counts, tentative observations, uncertainty, export/delete | No fabricated mastery; end-to-end live recap unverified. |
| Mobile/tablet accessibility | Responsive UI, large controls, keyboard tools, captions, high contrast, text canvas description | Implementation present. Device-specific touch, microphone and layout QA still required. |

## Measurements

| Metric | Current value |
|---|---|
| Completed live API sessions | 0 |
| Actual provider audio latency | Not measured |
| Acoustic interruption stop time | Not measured |
| Pedagogical quality | Not evaluated with a real live session |
| Learning gain / delayed retention | Not measured |
| API cost observed in this prototype | No live provider calls made; no invoice reconciliation |
| Local/controller test duration | Test-run timings only; not a user-experience latency measure |

Diagnostics collect connection time, turn-end to provider audio-start, renderer commit time, interrupt-clear acknowledgement, errors and provider token details. Exported cost is a modality-price estimate; actual bill reconciliation is separate. Do not relabel the estimates as measured costs.

## Live verification after secure configuration

1. Add the server key to the dedicated Vercel project and redeploy; leave existing sites untouched.
2. Open the protected private invitation in a microphone-capable browser. Confirm consent, HTTPS, actual ICE/media/data connection and the server-confirmed session before evaluating teaching.
3. Verify one ordinary short conversation and canvas screenshot observation. Stop at the first broken boundary; fix the actual schema/event/permission failure before claiming further progress.
4. Draw unequal portions and label one 1/2. Ask “what is wrong with my drawing?” Require the teacher to refer to the actual unequal sizes or ask a clarification rather than recite a generic fraction misconception.
5. While the teacher draws or speaks, say “wait”. Verify audible stop and no further stale drawing. Inspect response IDs/epochs and both local and provider-clear timestamps. A local mute timestamp is not proof of acoustic latency.
6. Point to a particular piece and ask “why is this smaller?” Verify the reference resolves to the selected object/piece.
7. Say “that explanation still doesn't work”. Require a different representation and a new diagnostic question, rather than a longer paraphrase.
8. Explain equivalence correctly before basic teaching. Require the teacher to skip to a new check.
9. Manipulate a model and explain your prediction. Confirm the teacher observes the changed values and rendered geometry.
10. Complete a new problem with no hints, then a second with help. Confirm only the unassisted trial updates independent evidence. Probe verbal reasoning separately.
11. Export the evidence and diagnostics. Check costs against the OpenAI project's usage. Repeat across a meaningful range of learners/devices and enough turns to report median and p95 rather than one best-case timing.

Suggested acceptance targets, not measured results: no stale action after acknowledged cancellation; no claims about an unrendered object; no score without actual learner evidence; all eight adversarial scenarios reviewed; useful first response and tolerable interruption delay as rated by the founder. Set numeric latency targets after the first measured baseline, not before.
