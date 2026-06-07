---
name: Portkey custom gateway for AI calls
description: How this project reaches an LLM — via a self-hosted Portkey gateway, not OpenAI directly or Replit AI integrations.
---

# AI access via self-hosted Portkey gateway

This project has NO direct OpenAI access and CANNOT use Replit AI Integrations (disabled for the org by admin). All LLM calls go through a **self-hosted Portkey gateway**.

**Why:** The user's organization runs its own Portkey deployment; they do not hand out raw OpenAI keys. Authentication is Portkey API key + Portkey virtual key, with the OpenAI provider credentials living inside Portkey.

**How to apply:**
- Use the `openai` SDK pointed at the Portkey gateway: `baseURL = PORTKEY_BASE_URL`, `apiKey: "dummy"` (real auth is in headers), and `defaultHeaders: createHeaders({ apiKey: PORTKEY_API_KEY, virtualKey: PORTKEY_VIRTUAL_KEY })` from `portkey-ai`.
- Env vars: `PORTKEY_API_KEY` (secret), `PORTKEY_VIRTUAL_KEY` (secret), `PORTKEY_BASE_URL` (shared env var). `AI_MODEL` optionally overrides the model.
- **The gateway base URL is the critical gotcha.** The org gateway is NOT the public `https://api.portkey.ai/v1`. Pointing at the public gateway with their keys gives `403 Forbidden, Error Code: 033` for every model/routing variant (033 = virtual-key authorization failure). Setting `PORTKEY_BASE_URL` to the org's gateway host fixes it. If you ever see 033, suspect a base-URL/workspace mismatch before blaming the virtual key.
- Model is GPT-5 family (reasoning model). For `gpt-5*`/`o*` models use `max_completion_tokens` (not `max_tokens`) and avoid setting a non-default `temperature`; set `reasoning_effort: "low"` for cheap classification-style calls.
