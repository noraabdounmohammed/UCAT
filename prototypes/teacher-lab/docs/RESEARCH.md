# Research that informed this build

Checked 13 December 2026. Documentation is capability evidence, not proof of working integration or teaching effectiveness. Primary research findings below do not establish that this product improves learning.

## Technology

| Source | Verified documentation and implementation implication |
|---|---|
| [OpenAI Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations) | Native audio, images and function tools share a session. Keep VAD but disable automatic responses so observations can be acknowledged before inference. |
| [OpenAI WebRTC guide](https://developers.openai.com/api/docs/guides/voice-webrtc?api=realtime) | The Realtime unified server exchange uses `/v1/realtime/calls` with SDP and session configuration. The page also documents GPT-Live, a different event protocol; this build deliberately uses Realtime, not a mixture of the two. |
| [OpenAI Realtime model](https://developers.openai.com/api/docs/models/gpt-realtime-2.1) | Image/audio input, tool use and published modality prices. No account-level availability or comparative benchmark was verified. |
| [Gemini Live](https://aistudio.google.com/docs/live-api) | Native audio, image input, interruption and tool support; WebSocket PCM transport and ephemeral client credentials are documented. A second provider adapter is proposed, not implemented. |
| [tldraw agent kit](https://tldraw.dev/starter-kits/agent) | Canvas observation, streamed tool actions, refreshed state and cancellation are established patterns. |
| [tldraw licensing](https://tldraw.dev/community/license) | The SDK is source-available; production requires trial/commercial/hobby licensing. The pilot does not ship this SDK. |
| [Excalidraw API](https://plus.excalidraw.com/docs/sdk/excalidraw/api/props/excalidraw-api) | Scene retrieval/update and pointer callbacks offer a migration path to a full editor. This prototype uses bounded SVG components instead. |
| [LiveKit turn handling](https://docs.livekit.io/agents/logic/turns/) and [media/data](https://docs.livekit.io/frontends/build/media-data/) | Established interruption, media, RPC, byte streams and participant-aware session infrastructure for the eventual group product. |

Published Realtime list rates used in diagnostics, USD per million tokens: text input 4, text output 24, audio input 32, audio output 64, image input 5; cached text/audio input 0.4, cached image 0.5. Usage estimates are invalidated when the token breakdown is incomplete. Transcription, hosting and taxes are excluded; billing is not reconciled.

## Learning science → teaching policy

| Evidence | Design implication | Limit |
|---|---|---|
| [Karpicke & Blunt, 2011, Science](https://learninglab.psych.purdue.edu/downloads/2011/2011_Karpicke_Blunt_Science.pdf), DOI 10.1126/science.1199327 | Require retrieval/construction without a worked answer in view, and collect reasoning on a new problem. | Their science-text experiments do not validate this fraction interface or broad claims about every subject. |
| [Alfieri et al., 2011, Journal of Educational Psychology](https://www.fisme.science.uu.nl/publicaties/literatuur/2011_alfieri_discovery_learning.pdf), DOI 10.1037/a0021017 | Guided discovery: predictions and manipulation, followed by feedback, examples and progressively reduced support. Do not strand novices in unassisted exploration. | Meta-analysis spans heterogeneous tasks; an AI scaffold still needs testing. |
| [Mayer & Moreno, 2003, Educational Psychologist](https://cmapspublic2.ihmc.us/rid=1KXP7KR7M-8N27KG-1FNL/mayer_moreno_2003.pdf), DOI 10.1207/S15326985EP3801_6 | Use a coherent visual near its explanation; segment speech, reduce irrelevant content, preserve productive reasoning effort, and evaluate transfer. | These are design principles; real-time cognitive load is not directly measured from taps or silence. |
| [Cepeda et al., 2006, Psychological Bulletin](https://pubmed.ncbi.nlm.nih.gov/16719566/), DOI 10.1037/0033-2909.132.3.354 | Plan a later retrieval opportunity; make the desired retention interval explicit. | No universal optimal schedule. This pilot records that retention is untested; it does not implement a validated spacing model. |

No published effect size has been imported as a product performance prediction.

## Principles used carefully, with remaining research work explicit

- **Formative assessment:** observe the actual response, choose one repair, check again. A named misconception is a hypothesis until corroborated.
- **Mastery learning:** allow different amounts of support/time, then require independent evidence before progression. One successful construction is not a validated mastery threshold.
- **Deliberate practice:** narrow the task to a specific difficulty and provide corrective feedback. The product is not yet an expert-performance training system.
- **Socratic questioning:** ask one diagnostically useful question, and switch to explicit instruction when further questioning is unproductive. No claim that questioning is always superior.
- **Curiosity, storytelling and humour:** the teacher may use a brief meaningful contrast or analogy, but never at the expense of correct representations or the learner's agency. There is no implemented curiosity-detection score.
- **Motivation:** offer autonomy, understandable progress and psychological safety; avoid excessive praise, streak pressure and time-on-site optimisation. Engagement is not evidence of learning.
- **Transfer:** use a different numerical problem/representation, remove help, and separately probe why. Far transfer remains untested.
- **Peer instruction:** promising future group activity: individual prediction → peer explanation → re-vote → teacher synthesis. Not implemented and no multiplayer effectiveness claim.

The bounded implementation incorporates selected principles; it is not an exhaustive systematic review of all requested pedagogical literatures. More complete evidence synthesis and preregistered comparison are needed before choosing a universal intervention policy.
