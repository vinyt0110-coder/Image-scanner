import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, scanImagesTable, scanJobsTable } from "@workspace/db";
import { CreateScanBody, GetScanImagesQueryParams } from "@workspace/api-zod";
import { aiConfigured } from "../lib/aiVision";
import { cancelJob, deleteObjects, enqueueJob } from "../lib/scanWorker";

const router: IRouter = Router();

const INSERT_CHUNK = 1000;

router.get("/scans", async (req: Request, res: Response) => {
  try {
    const scans = await db
      .select({
        id: scanJobsTable.id,
        query: scanJobsTable.query,
        status: scanJobsTable.status,
        total: scanJobsTable.total,
        processed: scanJobsTable.processed,
        matched: scanJobsTable.matched,
        createdAt: scanJobsTable.createdAt,
        finishedAt: scanJobsTable.finishedAt,
      })
      .from(scanJobsTable)
      .orderBy(desc(scanJobsTable.createdAt))
      .limit(200);
    res.json({ scans });
  } catch (err) {
    req.log.error({ err }, "Failed to list scans");
    res.status(500).json({ error: "Failed to list scans" });
  }
});

router.post("/scans", async (req: Request, res: Response) => {
  const parsed = CreateScanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }

  if (!aiConfigured()) {
    res
      .status(503)
      .json({ error: "AI provider is not configured (missing Portkey credentials)." });
    return;
  }

  const { query, images } = parsed.data;

  try {
    // Insert the job and all its image rows atomically so a mid-insert failure
    // can never leave behind a partial job with an incorrect total.
    const jobId = await db.transaction(async (tx) => {
      const [job] = await tx
        .insert(scanJobsTable)
        .values({ query, status: "pending", total: images.length })
        .returning({ id: scanJobsTable.id });

      if (!job) throw new Error("Failed to insert scan job");

      for (let i = 0; i < images.length; i += INSERT_CHUNK) {
        const chunk = images.slice(i, i + INSERT_CHUNK).map((img) => ({
          jobId: job.id,
          filename: img.filename,
          objectPath: img.objectPath,
          status: "pending",
        }));
        await tx.insert(scanImagesTable).values(chunk);
      }

      return job.id;
    });

    enqueueJob(jobId);
    res.json({ id: jobId });
  } catch (err) {
    req.log.error({ err }, "Failed to create scan");
    res.status(500).json({ error: "Failed to create scan" });
  }
});

router.get("/scans/:id", async (req: Request, res: Response) => {
  const jobId = String(req.params.id);
  try {
    const job = await db.query.scanJobsTable.findFirst({
      where: eq(scanJobsTable.id, jobId),
    });
    if (!job) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    res.json({
      id: job.id,
      query: job.query,
      status: job.status,
      total: job.total,
      processed: job.processed,
      matched: job.matched,
      error: job.error,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to get scan");
    res.status(500).json({ error: "Failed to get scan" });
  }
});

router.get("/scans/:id/images", async (req: Request, res: Response) => {
  const parsed = GetScanImagesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query parameters" });
    return;
  }
  const { filter, sort, limit, offset } = parsed.data;
  const jobId = String(req.params.id);

  try {
    const job = await db.query.scanJobsTable.findFirst({
      where: eq(scanJobsTable.id, jobId),
      columns: { id: true },
    });
    if (!job) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }

    const where =
      filter === "matches"
        ? and(eq(scanImagesTable.jobId, jobId), eq(scanImagesTable.match, true))
        : eq(scanImagesTable.jobId, jobId);

    const orderBy =
      sort === "confidence"
        ? [desc(scanImagesTable.confidence), asc(scanImagesTable.createdAt)]
        : [asc(scanImagesTable.createdAt)];

    const images = await db
      .select({
        id: scanImagesTable.id,
        filename: scanImagesTable.filename,
        objectPath: scanImagesTable.objectPath,
        status: scanImagesTable.status,
        match: scanImagesTable.match,
        confidence: scanImagesTable.confidence,
        reason: scanImagesTable.reason,
        error: scanImagesTable.error,
      })
      .from(scanImagesTable)
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);

    const [countRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(scanImagesTable)
      .where(where);

    res.json({ images, total: countRow?.total ?? 0 });
  } catch (err) {
    req.log.error({ err }, "Failed to get scan images");
    res.status(500).json({ error: "Failed to get scan images" });
  }
});

router.post("/scans/:id/cancel", async (req: Request, res: Response) => {
  try {
    await cancelJob(String(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "Failed to cancel scan");
    res.status(500).json({ error: "Failed to cancel scan" });
  }
});

router.delete("/scans/:id", async (req: Request, res: Response) => {
  const jobId = String(req.params.id);
  try {
    await cancelJob(jobId);

    const objects = await db
      .select({ objectPath: scanImagesTable.objectPath })
      .from(scanImagesTable)
      .where(eq(scanImagesTable.jobId, jobId));

    await db.delete(scanJobsTable).where(eq(scanJobsTable.id, jobId));

    // Best-effort storage cleanup, decoupled from the response.
    void deleteObjects(objects.map((o) => o.objectPath));

    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete scan");
    res.status(500).json({ error: "Failed to delete scan" });
  }
});

export default router;
