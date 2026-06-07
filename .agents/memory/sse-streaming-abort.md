---
name: SSE streaming abort & client-disconnect detection
description: Why req.on("close") prematurely aborts SSE handlers, and why the OpenAI SDK hangs in the bundled server while raw fetch works.
---

# SSE handler: detect client disconnect with `res.on("close")`, NOT `req.on("close")`

In Express 5 / Node, `req.on("close")` on the request stream fires when the **request body is fully read** (right after the body is parsed), not when the client disconnects. Using it to drive an `AbortController` aborts mid-handler, which (a) aborts in-flight `fetch` calls passed that signal, and (b) makes the final `if (!signal.aborted) { send(done); res.end() }` block skip — leaving the socket open until the client times out.

**Correct pattern** for a long-lived SSE response that wants true client-cancellation:

```ts
const controller = new AbortController();
res.on("close", () => {
  if (!res.writableEnded) controller.abort(); // only abort on real disconnect
});
```

`res.on("close")` fires after `res.end()` (normal completion — guarded out by `writableEnded`) or on real client disconnect (abort fires). Pass `controller.signal` into each `fetch`.

**Why:** a single misplaced close listener produced three confusing symptoms — SDK call hanging with no error, raw fetch hanging when a signal was passed, and results streaming but `done`/`res.end()` never firing. All three were the same premature abort.

**How to apply:** any streaming/SSE route in this repo (e.g. `artifacts/api-server/src/routes/analyze.ts`). Verify by curling the route and confirming it returns promptly with a final `done` event, not a hang to the client's `--max-time`.

# Use raw `fetch` (not the OpenAI SDK) for AI calls in the esbuild-bundled server

The OpenAI SDK's `chat.completions.create()` hangs indefinitely (default 10-min timeout, no error) inside the esbuild-bundled long-lived API server, even though the identical call resolves in ~2s when run as a standalone bundled script. Raw `fetch` to the same Portkey gateway endpoint works in ~1s in the same server process.

**Why:** the SDK's bundled fetch/dispatcher deadlocks in this server context; the network and credentials are fine (a raw `fetch` probe returned 200). Reproducing in an isolated script will mislead you — it only manifests in the running bundled server.

**How to apply:** call the gateway with native `fetch` (`POST ${PORTKEY_BASE_URL}/chat/completions`, headers from portkey-ai `createHeaders`, JSON body). Reasoning models (`gpt-5*`, `o*`) use `max_completion_tokens` + `reasoning_effort`, not `max_tokens`/`temperature`. The `openai` npm package is not a dependency of api-server anymore.
