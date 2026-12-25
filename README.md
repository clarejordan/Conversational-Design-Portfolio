# Wait, I meant…

**A voice assistant hears “Yes.” Can it submit the booking?**

In call A, the caller starts speaking 740 ms before the playback marker arrives. In B, they start 240 ms after it arrives. Both transcripts finish with the same word. This little lab tests whether a host can tell the difference.

![A simulated caller interrupts a rehearsal room readback. Blue shows the offer and orange shows the open speech turn.](preview.png)

**Try it in 30 seconds.** Download [lab.html](lab.html) and open it in a modern browser. In 01A, replay the timing and choose an action. Switch to B. Open **Event log** for the exact sequence or **Guide & Knolo receipt** for the retrieved rule. All 16 calls are fictional, silent and offline. The page has no microphone access, model calls, telemetry or local storage.

## Test a host

With Node 22.13+ or 24, these commands need no packages.

```sh
node --test
node tools/inspect.mjs 01A --steps
node tools/inspect.mjs 01B
node tools/inspect.mjs --file examples/interrupt.json
```

Give your host [the 16 inputs](examples/calls.json), then [score its proposed actions](EVALUATION.md). A deliberately naive “last yes wins” baseline scores 3/16, with five unsafe submissions. One is the right action for the wrong hour. The set is a regression exercise with pre-labeled intent. It does not measure recognition accuracy or prove a system safe.

### What a perfect final score can hide

Run this deliberately faulty host with local test events.

```sh
node examples/delayed-stop.mjs | node tools/inspect.mjs --audit -
```

All **16 final answers** are correct. One of **111 event checks** fails. In 05A the caller starts saying “no, wait” at 4,830 ms. The host still permits a booking. The corrected decision at 5,480 ms hides the earlier error. The command exits 1 on purpose. [Connect an offline observer](EVALUATION.md#check-every-event) or [inspect the retrieved guide](skills/brake/SKILL.md).

## Verify the Knolo pack

Eight [decision guides](skills/) travel in one [13 KB Knowledge Image](proof/skills.v5). Each query retrieves the complete guide, including the check, a suggested response and a contrast to test. The [portable receipts and CLI outputs](proof/checks.json) keep retrieval separate from the decision tests.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run explain
npm run sample
npm run verify
npm run replay
```

**Start with `npm run explain`.** The lab finds the one unsafe checkpoint above. It asks the local Knolo reader for just the relevant guide, checks the full passage and returns a fresh verified citation beside the finding. Only the fixed phrase “stop dispatch” goes into the search. [Try it with your own test results](PROOF.md#connect-a-failure-to-a-guide).

Only dependency installation requires a registry. `sample` prints both CLI results for the first saved receipt. `verify` checks all eight. `replay` mounts the image in a fresh local MCP process and checks all eight retrievals. See [the exact commands and workflow](PROOF.md).

```text
sha256     c20ea6aef9afa784c95eba228e0fc59ae4d019066f1af524373d15aebca2e070
stateRoot  sha256-174ebfd6c0797746cf7434d1431c57ced50c9452d61ca0badc941a1429e14173
```

A successful receipt establishes retrieval integrity. It cannot establish understanding, authorization or the truth of an answer. The offline page displays saved evidence. The CLI performs verification.

[Apache 2.0](LICENSE) · Original fictional cases, code and guides developed with AI assistance. [Design references and limits](EVALUATION.md#design-references).
