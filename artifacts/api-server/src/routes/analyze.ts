import { Router, type IRouter } from "express";
import { PORTKEY_GATEWAY_URL, createHeaders } from "portkey-ai";
import { AnalyzeImagesBody } from "@workspace/api-zod";

const router: IRouter = Router();

const PORTKEY_API_KEY = process.env.PORTKEY_API_KEY ?? "";
const PORTKEY_VIRTUAL_KEY = process.env.PORTKEY_VIRTUAL_KEY ?? "";
const PORTKEY_BASE_URL = process.env.PORTKEY_BASE_URL ?? PORTKEY_GATEWAY_URL;

const MODEL = process.env.AI_MODEL ?? "gpt-5.2";
const IS_REASONING_MODEL = /^(gpt-5|o\d)/.test(MODEL);
const CONCURRENCY = 5;
const MAX_RETRIES = 4;

const SYSTEM_PROMPT = `You are an image analysis assistant. You are given a single image and a plain-English description of the feature(s) the user is looking for. Decide whether the image clearly contains or matches those feature(s).

Respond with ONLY a JSON object of the form:
{"match": boolean, "confidence": number, "reason": string}

- "match": true only if the image clearly matches the requested feature(s).
- "confidence": an integer from 0 to 100 reflecting how confident you are in the match decision.
- "reason": one short sentence (max ~15 words) explaining the decision.`;

interface AnalysisResult {
  match: boolean;
  confidence: number;
  reason: string;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function isRetryable(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  return status === 429 || status === 500 || status === 502 || status === 503;
}

async function analyzeOne(
  query: string,
  dataUrl: string,
  signal: AbortSignal,
): Promise<AnalysisResult> {
  const params: Record<string, unknown> = {
    model: MODEL,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: `Feature(s) to look for: ${query}` },
          { type: "image_url", image_url: { url: dataUrl, detail: "low" } },
        ],
      },
    ],
  };

  if (IS_REASONING_MODEL) {
    params.max_completion_tokens = 2000;
    params.reasoning_effort = "low";
  } else {
    params.max_tokens = 300;
    params.temperature = 0;
  }

  const response = await fetch(`${PORTKEY_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...createHeaders({ apiKey: PORTKEY_API_KEY, virtualKey: PORTKEY_VIRTUAL_KEY }),
    },
    body: JSON.stringify(params),
    signal,
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const err = new Error(`AI gateway returned ${response.status}: ${body.slice(0, 200)}`);
    (err as { status?: number }).status = response.status;
    throw err;
  }

  const completion = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = completion.choices?.[0]?.message?.content ?? "{}";
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    parsed = {};
  }

  const match = parsed.match === true;
  let confidence = Number(parsed.confidence);
  if (!Number.isFinite(confidence)) confidence = match ? 60 : 0;
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));
  const reason =
    typeof parsed.reason === "string" && parsed.reason.trim().length > 0
      ? parsed.reason.trim()
      : "No explanation provided.";

  return { match, confidence, reason };
}

async function analyzeWithRetry(
  query: string,
  dataUrl: string,
  signal: AbortSignal,
): Promise<AnalysisResult> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await analyzeOne(query, dataUrl, signal);
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES && isRetryable(err) && !signal.aborted) {
        await sleep(500 * 2 ** attempt + Math.random() * 250, signal);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

router.post("/analyze-images", async (req, res): Promise<void> => {
  const parsed = AnalyzeImagesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (!PORTKEY_API_KEY || !PORTKEY_VIRTUAL_KEY) {
    res
      .status(503)
      .json({ error: "AI provider is not configured (missing Portkey credentials)." });
    return;
  }

  const { query, images } = parsed.data;

  if (images.length === 0) {
    res.status(400).json({ error: "No images provided." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (obj: unknown): void => {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  let matched = 0;
  const controller = new AbortController();
  const { signal } = controller;
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const queue = [...images];

  const worker = async (): Promise<void> => {
    for (;;) {
      if (signal.aborted || res.writableEnded) return;
      const item = queue.shift();
      if (!item) return;
      try {
        const result = await analyzeWithRetry(query, item.dataUrl, signal);
        if (result.match) matched++;
        send({
          type: "result",
          id: item.id,
          match: result.match,
          confidence: result.confidence,
          reason: result.reason,
          error: null,
        });
      } catch (err) {
        if (signal.aborted) return;
        req.log.error({ err, id: item.id }, "Image analysis failed");
        send({
          type: "result",
          id: item.id,
          match: false,
          confidence: 0,
          reason: "",
          error: "Failed to analyze this image.",
        });
      }
    }
  };

  const workerCount = Math.min(CONCURRENCY, images.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (!signal.aborted && !res.writableEnded) {
    send({ type: "done", total: images.length, matched });
    res.end();
  }
});

export default router;
