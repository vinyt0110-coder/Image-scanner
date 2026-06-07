import { Router, type IRouter } from "express";
import { AnalyzeImagesBody } from "@workspace/api-zod";
import { AI_CONCURRENCY, aiConfigured, analyzeWithRetry } from "../lib/aiVision";

const router: IRouter = Router();

router.post("/analyze-images", async (req, res): Promise<void> => {
  const parsed = AnalyzeImagesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (!aiConfigured()) {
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

  const workerCount = Math.min(AI_CONCURRENCY, images.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (!signal.aborted && !res.writableEnded) {
    send({ type: "done", total: images.length, matched });
    res.end();
  }
});

export default router;
