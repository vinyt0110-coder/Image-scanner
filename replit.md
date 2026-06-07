# Photo Finder

Upload a batch of site-visit photos, describe in plain English the feature you're looking for (e.g. "exposed rebar", "standing water"), and AI vision flags which photos match — each with a confidence score and a one-line reason.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env (AI): `PORTKEY_API_KEY` (secret), `PORTKEY_VIRTUAL_KEY` (secret), `PORTKEY_BASE_URL` (the org's self-hosted Portkey gateway, e.g. `https://portkey.bain.dev/v1`). Optional: `AI_MODEL` (defaults to `gpt-5.2`).
- Optional env: `DATABASE_URL` — Postgres connection string (not used by Photo Finder)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- API contract (source of truth): `lib/api-spec/openapi.yaml` → run codegen to regenerate Zod schemas (`@workspace/api-zod`) and React Query hooks (`@workspace/api-client-react`).
- AI vision endpoint: `artifacts/api-server/src/routes/analyze.ts` (`POST /api/analyze-images`, streams SSE).
- Frontend: `artifacts/photo-finder/` (React + Vite, served at `/`). Image downscaling in `src/lib/image-utils.ts`; analysis lifecycle in `src/hooks/use-photo-analysis.ts`.

## Architecture decisions

- AI calls route through a **self-hosted Portkey gateway** (no direct OpenAI access; Replit AI Integrations are disabled for the org). See `.agents/memory/portkey-gateway.md`. A `403 Error Code: 033` means a base-URL/workspace mismatch, not a bad virtual key.
- The gateway is called with **raw `fetch`** (`POST ${PORTKEY_BASE_URL}/chat/completions`, auth headers from `portkey-ai`'s `createHeaders`), **not the OpenAI SDK** — the SDK's bundled fetch hangs indefinitely inside the esbuild-bundled server. See `.agents/memory/sse-streaming-abort.md`.
- Client cancellation/disconnect is detected via `res.on("close")` (guarded by `res.writableEnded`), never `req.on("close")` (which fires when the request body finishes). The disconnect aborts an `AbortController` whose signal is passed into each `fetch`.
- `/api/analyze-images` streams results as **SSE** (one event per image, out of order) so the UI updates live during a ~100-image batch. The frontend consumes it with `fetch` + `ReadableStream` (no generated hook is used for it).
- Images are **downscaled client-side** (max 1024px JPEG) before upload; the server bumps the Express JSON body limit to 60mb to accept a full batch.
- The server runs analysis with bounded **concurrency (5)** plus retry/backoff on 429/5xx.
- No database is used by Photo Finder.

## Product

Photo Finder helps someone reviewing large batches of site-visit photos (spanning many years) quickly surface just the few that match a plain-English description. Add up to 100 photos, type the feature to find, and each photo is flagged match / no-match with a 0–100 confidence and a one-line reason; results can be filtered to matches only and sorted by confidence.

## User preferences

- No emojis in the UI.

## Gotchas

- AI requires `PORTKEY_BASE_URL` pointed at the org's gateway — the public `api.portkey.ai` will 403 with the org's keys.
- After editing `lib/api-spec/openapi.yaml`, run `pnpm --filter @workspace/api-spec run codegen` before typechecking. The generated Zod body schema is named after the operation (e.g. `AnalyzeImagesBody`), not the component name.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
