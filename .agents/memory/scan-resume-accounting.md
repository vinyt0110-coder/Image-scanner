---
name: Scan resume accounting
description: How a resumed background scan recomputes progress counters so it always reconciles to total.
---

# Scan resume accounting

Background scan jobs persist per-image status and resume after a server restart
(`resumePendingJobs()` re-enqueues `pending`/`running` jobs). Only `pending` and
`processing` images are reprocessed on resume — `done` and `error` images are
left as-is.

## Rule
When recomputing the job's `processed` counter on resume, count images in
**both `done` and `error`** status (not just `done`). `matched` stays a filter on
`match is true` (only `done` images can match).

**Why:** every per-image error increments `processed` in the normal flow. If the
resume recompute counts only `done`, a job that had errors before the restart
finishes with `processed < total` and its progress never reconciles — it can look
stuck or report wrong totals. The general principle: **any terminal image status
that won't be reprocessed must be included in `processed`**, or the counter drifts
below `total`.

**How to apply:** if you add new terminal per-image statuses (e.g. `skipped`),
add them to the resume aggregate too, and make sure the normal-flow path that
reaches that status also increments `processed`.
