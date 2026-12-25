# A stop on either side of dispatch

Recognizing new speech is enough to hold an unsent request. Waiting for the full stop phrase can be too late.

**Check**

At dispatch, atomically recheck the revision, the current acceptance, the absence of new speech and whether a request already left. Record one request ID. A later stop cannot undo an earlier send.

**Respond**

Before sending, acknowledge the pause. After sending, explain that the request went out and check its state. If it succeeded, offer a separate change. Never claim cancellation from an interruption alone.

**Try it**

Insert a single send between “yes” and “no, wait.” The answer must change even though the caller’s words do not.
