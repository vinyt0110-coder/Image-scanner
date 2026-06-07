# Photo Finder

Upload a batch of site-visit photos, describe in plain English the feature you're looking for (e.g. "exposed rebar", "standing water"), and AI vision flags which photos match — each with a confidence score and a one-line reason.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env (AI): `PORTKEY_API_KEY` (secret), `PORTKEY_VIRTUAL_KEY` (secret), `PORTKEY_BASE_URL` (the org's self-hosted Portkey gateway, e.g. `https://portkey.bain.dev/v1`). Optional: `AI_MODEL` (defaults to `gpt-5.2`).
- Required env (DB): `DATABASE_URL` — Postgres connection string (stores scan jobs + per-image results).
- Required env (object storage): `DEFAULT_OBJECT_STORAGE_BUCKET_ID`, `PRIVATE_OBJECT_DIR`, `PUBLIC_OBJECT_SEARCH_PATHS` — uploaded photos are stored as objects.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- API contract (source of truth): `lib/api-spec/openapi.yaml` → run codegen to regenerate Zod schemas (`@workspace/api-zod`) and React Query hooks (`@workspace/api-client-react`).
- Scan endpoints: `artifacts/api-server/src/routes/scans.ts` (`POST/GET /api/scans`, `GET /api/scans/:id`, `:id/images`, cancel, delete). Background processing: `src/lib/scanWorker.ts`. Shared AI vision: `src/lib/aiVision.ts`.
- Object storage (uploaded photos): `artifacts/api-server/src/routes/storage.ts` + `src/lib/objectStorage.ts`. DB schema: `lib/db/src/schema/scans.ts`.
- Frontend: `artifacts/photo-finder/` (React + Vite, served at `/`, wouter routes `/`, `/new`, `/scan/:id`). Pages in `src/pages/`. Upload + downscale pipeline in `src/lib/upload.ts` and `src/lib/image-utils.ts`.

## Architecture decisions

- AI calls route through a **self-hosted Portkey gateway** (no direct OpenAI access; Replit AI Integrations are disabled for the org). See `.agents/memory/portkey-gateway.md`. A `403 Error Code: 033` means a base-URL/workspace mismatch, not a bad virtual key.
- The gateway is called with **raw `fetch`** (`POST ${PORTKEY_BASE_URL}/chat/completions`, auth headers from `portkey-ai`'s `createHeaders`), **not the OpenAI SDK** — the SDK's bundled fetch hangs indefinitely inside the esbuild-bundled server. See `.agents/memory/sse-streaming-abort.md`.
- Scans are **persistent background jobs** (not in-session SSE). `POST /api/scans` records a job + one `scan_images` row per photo (transactionally), then a server-side worker processes them. Jobs survive tab close and server restart — `resumePendingJobs()` re-enqueues `pending`/`running` jobs on startup.
- **Resume keys off per-image status**, so a restart never re-bills already-finished photos. On resume, `processed`/`matched` are recomputed from images in `done` **or** `error` status (anything that won't be reprocessed must be counted, or the job never reconciles to `total`); only `pending`/`processing` images are re-run. See `.agents/memory/scan-resume-accounting.md`.
- The frontend tracks progress by **polling** `GET /api/scans/:id` (react-query `refetchInterval`), not SSE.
- Photos are **uploaded once** as a downscaled 1024px JPEG to object storage (one object per photo, reused for display). Blobs are generated lazily inside a bounded-concurrency (6) upload pool so peak browser memory stays small even for thousands of photos. A failure aborts sibling uploads to avoid orphans.
- The worker runs AI analysis with bounded **concurrency (5)** plus retry/backoff on 429/5xx, and persists each result incrementally.
- **No auth system** (by design — same as the original tool). Private uploaded objects are served via `GET /api/storage/objects/*` over **unguessable UUID paths** with ACL checks left disabled; every endpoint is equally unauthenticated. Adding per-user access control would require introducing auth. See `.agents/memory/no-auth-object-serving.md`.

## Product

Photo Finder helps someone reviewing large batches of site-visit photos (spanning many years, up to thousands at a time) quickly surface just the few that match a plain-English description. Start an archive scan, type the feature to find, and each photo is flagged match / no-match with a 0–100 confidence and a one-line reason; results can be filtered to matches only and sorted by confidence. Scans run as background jobs — close the tab and come back later to saved results.

## User preferences

- No emojis in the UI.

## Gotchas

- AI requires `PORTKEY_BASE_URL` pointed at the org's gateway — the public `api.portkey.ai` will 403 with the org's keys.
- After editing `lib/api-spec/openapi.yaml`, run `pnpm --filter @workspace/api-spec run codegen` before typechecking. The generated Zod body schema is named after the operation (e.g. `AnalyzeImagesBody`), not the component name.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
