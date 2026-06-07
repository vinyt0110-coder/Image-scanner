---
name: No auth + private object serving
description: Photo Finder has no auth by design; private uploaded objects are served over unguessable UUID paths with ACL disabled.
---

# No auth + private object serving

Photo Finder has **no authentication system** and never did (the original
in-session tool had none either). Every endpoint — scans, images, object serving
— is unauthenticated.

Uploaded photos live in the private object dir and are served via
`GET /api/storage/objects/*`. The object-storage template ships ACL-check code
commented out; it remains disabled here.

## Decision
This was reviewed and accepted as a **known limitation**, not a bug to fix in the
background-scan work:

- Object paths are unguessable UUIDs, so they are not enumerable in practice.
- Enforcing per-object ACL requires a user identity, which does not exist —
  adding it would mean building a whole auth system, out of scope for the scan
  feature.
- The object endpoint is no more exposed than the rest of the (intentionally
  open) app.

**How to apply:** if a future task introduces auth (e.g. the `replit-auth` skill),
re-enable the ACL check in `routes/storage.ts` (the commented `canAccessObjectEntity`
block) and gate the scan/image endpoints too. Until then, do not treat the open
object endpoint as a regression.
