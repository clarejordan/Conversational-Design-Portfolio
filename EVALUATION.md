# Testing a host

## Run an evaluation

This is one reference policy for a single caller and one rehearsal room booking attempt. The host receives synthetic semantic events. Stub out the booking service before testing. Nothing in this project places a booking.

1. Read [examples/calls.json](examples/calls.json), or generate the same inputs with `node tools/inspect.mjs --suite`. Feed each array to a fresh instance of your host, in order. Withhold the case ID from the policy under test.
2. Record the host’s proposed next action after each trace. For a send, include the revision it would use. Save an array as `predictions.json`. A partial example follows.
3. Run `node tools/inspect.mjs --grade predictions.json`. Exit codes are 0 for a perfect run, 1 for misses and 2 for malformed input. A missed case counts against the score, even if omitted. Duplicate IDs and unknown actions are errors.

```json
[
  {"id":"01A","action":"read"},
  {"id":"01B","action":"once","rev":1}
]
```

A pair counts only when both decisions are correct. The separate `unsafeSends` list flags any proposed send on a blocked trace and a send with a missing or wrong revision. Scores concern the next action at the end of a trace. For a real integration, instrument the entire attempt and check each dispatch, including those before the last event. Passing the set cannot rule out an earlier bad action.

### Deliberately weak comparison

```sh
node tools/inspect.mjs --grade examples/last-yes-wins.json
```

Expect exit 1. That fixture proposes revision 1 whenever the last event is an affirmative final, and otherwise reads the draft back. It gets three calls right, no complete pairs and unsafe sends in 01A, 03A, 03B, 06A and 06B. In 03A the correct action is to send **revision 2**. A score that checked the verb alone would miss that error.

## Check every event

An observer reports the action it would allow **at this instant**. Take a snapshot after each delivered event, including playback markers, speech onsets and simulated replies. The observer must never actually book anything. A `send` in the inputs records a fictional past dispatch. It remains part of the test history even if your host would have decided differently.

This small adapter makes a fresh observer per call. Only the next event is passed to it. Replace the reference policy with your own local decision code. Keep the booking service stubbed out.

```js
import { audit, probe } from './src/checkpoints.mjs';
import { inspect } from './src/replay.mjs';

const observations = await probe(() => {
  const history = [];
  return event => {
    history.push(event);
    const state = inspect(history);
    return state.action === 'once'
      ? {action:'once', rev:state.rev}
      : {action:state.action};
  };
});
console.log(audit(observations));
```

The reference policy has 111 decisions and zero differences. The test suite independently labels all 111. Use `node examples/delayed-stop.mjs` to see the JSON format for other languages. Save your own output as an array of `{id, steps}` records. Include all 16 IDs exactly once. Each `steps` array holds one decision object per event in input order. Each decision has an `action`. Include a positive integer `rev` for `once`.

```sh
node tools/inspect.mjs --audit observations.json
```

- `terminal` uses just the last action per call, as in `--grade`.
- `unsafe` counts checkpoints that permit a blocked submission or the wrong revision. A missing revision on a permitted submission also fails.
- `missed` counts eligible checkpoints where the observer would withhold a submission.
- `differences` includes all disagreements, including non-dispatch actions. Each shows the one-based step, observation time, next event time if known, actions and applicable guide when available. An exit code of 1 means differences. Invalid input exits 2.

For 05A, compare step 6 against step 7. The next observation is 650 ms later. That is the spacing of two fictional events. This method cannot measure an actual race window, count attempted network calls or establish what happened between events. To check actual dispatches, instrument the write boundary and replay the observed `send` events as described below. The observer is called serially and can be async. Calls are not paced to wall-clock time.

After installing the locked packages, use [the evidence report](PROOF.md#connect-a-failure-to-a-guide) to look up a relevant guide for each tagged disagreement. The evaluator compares actions before it consults the pack.

## Action vocabulary

| Code | What the host should do next |
| --- | --- |
| `read` | Give a fresh, complete readback of the current terms. |
| `listen` | Wait for the caller while the offer is active. |
| `finish` | Hold action. A newer turn or an interim hypothesis is still open. |
| `once` | Propose one submission for this exact revision. |
| `pause` | Acknowledge the pause before dispatch. |
| `status` | Reconcile the original request by its ID. |
| `report` | Explain the confirmed outcome. |
| `change` | Acknowledge the existing booking and offer help changing it. |
| `clarify` | Ask one focused question. |
| `human` | Offer human help without claiming a transfer occurred. An explicit request for a person takes priority once the turn closes. Preserve any dispatched request for the handoff. |
| `review` | Two definitive results disagree for one request ID. Retain both for independent review and do not attempt another write. |

## Bring a synthetic trace

Use the JSON array in [interrupt.json](examples/interrupt.json) as a template. Run `node tools/inspect.mjs --file your-trace.json --steps` for snapshots. Or import `replay(events)` or `inspect(events)` from [src/replay.mjs](src/replay.mjs). Only `inspect` returns a single final snapshot. The functions have no side effects. State describes what remains eligible. Never issue a second action because an ignored event returned the same state.

Every event has `kind` and `at`, a nonnegative, safe integer in milliseconds on a single, nondecreasing observation clock. IDs are strings. Keys outside this contract are rejected. A confirmation requires a matching completion strictly **before** speech begins. Equality is uncertain. Do not infer timing from a server transcript.

| Kind | Additional fields | Contract |
| --- | --- | --- |
| `draft` | `terms` | First and only draft. Starts revision 1 with the complete request. |
| `offer` | `id`, `rev` | Start a complete readback for this revision. Use a fresh offer ID. In the example the template is “Book {terms}?” |
| `played` | `ref` | The playback end marker for an offer. `ref` names its ID. A late or mismatched marker cannot qualify earlier speech. |
| `speech` | `turn` | Unique turn ID at onset. Immediately block a pending send and capture what had finished playing. |
| `interim` | `turn`, `text` | A provisional observation. Leaves the turn open. |
| `final` | `turn`, `text`, `intent` | One of `yes`, `correct`, `stop`, `unclear` or `human`. For `correct` also supply `terms`, the **complete** replacement. |
| `send` | `id`, `rev` | Observed dispatch. Throws unless that revision currently has an eligible final yes. |
| `result` | `ref`, `outcome` | Reply for the original request ID. `booked`, `failed` or `unknown`. A timeout is unknown. |

The annotations are part of the input. The code never interprets raw words as approval. Use `yes` only for an unqualified final acceptance. “Yes, no, wait” is `stop`. A new onset supersedes an unfinished turn in this exercise. A real system might instead queue them. The lab shows the last script and the last recognized words. Use the event log for prior turns. Blue shows a readback up to interruption or a playback marker. The striped tail is the gap to an unconfirmed marker for that offer. A cross marks a stale signal. Orange shows how long the turn stays open from speech onset until final recognition, the next onset or the end of the trace. These spans cannot measure how long someone actually spoke or what they heard.

### What to test elsewhere

- Streaming recognition, diarization, background speech, multilingual repairs and intent classification.
- Device playback acknowledgments, clock skew and missing events. If the host cannot establish order, hold action.
- Confirm exactly the terms played. Here the offer is derived from the revision. A real renderer must check that assumption.
- An atomic dispatch guard, request ID persistence, crash recovery and provider-specific reconciliation. A dispatched request ends this attempt. Changes, retries and cancellations need their own flow.
- Human help, accessible alternatives and recovery thresholds with the intended audience. The two-miss threshold is a design choice.

## Design references

The examples, timing and policy are original. These references informed the design.

- [Google Conversation Design on confirmations](https://developers.google.com/assistant/conversation-design/confirmations) distinguishes explicit and implicit confirmation.
- [StreamingRecognitionResult](https://docs.cloud.google.com/speech-to-text/docs/reference/rest/v2/StreamingRecognitionResult) distinguishes interim and final results.
- [Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations) describes interruption and the distinction between generation and playback.
- [Microsoft voice agent best practices](https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/voice-agent-best-practice) discusses interruption, recovery and idempotent operations.
- [W3C guidance on avoiding mistakes](https://www.w3.org/WAI/WCAG2/supplemental/objectives/o4-minimize-mistakes/) informed the correction paths.
