# A timeout is no invitation to retry

When a service gives no definite answer, the request may already have succeeded. Another yes tells you nothing about the service.

**Check**

Resolve the original request by its stable ID. Keep an uncertain outcome separate from an authoritative failure. Never create a new request to find out what happened to an old one.

**Respond**

If uncertain, say you are checking. If definitively rejected, explain that it failed and offer to start again. A new attempt requires its own confirmation. Repeated callbacks must not cause duplicate submissions.

**Try it**

Feed identical requests a timeout or a definite rejection. Report failure only in the second case. Neither case permits an automatic resend.
