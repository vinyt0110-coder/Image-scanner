import { and, eq, inArray, sql } from "drizzle-orm";
import { db, scanImagesTable, scanJobsTable } from "@workspace/db";
import { AI_CONCURRENCY, analyzeWithRetry } from "./aiVision";
import { ObjectNotFoundError, ObjectStorageService } from "./objectStorage";
import { logger } from "./logger";

const objectStorage = new ObjectStorageService();

// In-process registry of jobs currently being worked, keyed by job id, so a
// cancel request can abort the in-flight analyses for that job.
const running = new Map<string, AbortController>();

async function loadImageDataUrl(objectPath: string): Promise<string> {
  const file = await objectStorage.getObjectEntityFile(objectPath);
  const [buffer] = await file.download();
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}

export function enqueueJob(jobId: string): void {
  if (running.has(jobId)) return;
  void processJob(jobId).catch((err) => {
    logger.error({ err, jobId }, "Scan job failed");
    void db
      .update(scanJobsTable)
      .set({ status: "error", error: "Scan failed unexpectedly.", finishedAt: new Date() })
      .where(and(eq(scanJobsTable.id, jobId), inArray(scanJobsTable.status, ["pending", "running"])))
      .catch(() => undefined);
  });
}

async function processJob(jobId: string): Promise<void> {
  const controller = new AbortController();
  running.set(jobId, controller);
  const { signal } = controller;

  try {
    const job = await db.query.scanJobsTable.findFirst({
      where: eq(scanJobsTable.id, jobId),
    });
    if (!job) return;
    if (job.status === "completed" || job.status === "canceled") return;

    // Recompute counters from already-finished images so a resumed job (after a
    // server restart) never re-counts or re-bills work that finished earlier.
    // "Processed" counts both successfully analyzed (done) and failed (error)
    // images, since only pending/processing images are resumed below — otherwise
    // a job with prior errors would finish with processed < total.
    const [agg] = await db
      .select({
        processed: sql<number>`count(*)::int`,
        matched: sql<number>`count(*) filter (where ${scanImagesTable.match} is true)::int`,
      })
      .from(scanImagesTable)
      .where(
        and(
          eq(scanImagesTable.jobId, jobId),
          inArray(scanImagesTable.status, ["done", "error"]),
        ),
      );

    await db
      .update(scanJobsTable)
      .set({
        status: "running",
        startedAt: job.startedAt ?? new Date(),
        processed: agg?.processed ?? 0,
        matched: agg?.matched ?? 0,
        error: null,
      })
      .where(eq(scanJobsTable.id, jobId));

    const pending = await db
      .select({ id: scanImagesTable.id, objectPath: scanImagesTable.objectPath })
      .from(scanImagesTable)
      .where(
        and(
          eq(scanImagesTable.jobId, jobId),
          inArray(scanImagesTable.status, ["pending", "processing"]),
        ),
      );

    const queue = [...pending];

    const worker = async (): Promise<void> => {
      for (;;) {
        if (signal.aborted) return;
        const item = queue.shift();
        if (!item) return;

        try {
          await db
            .update(scanImagesTable)
            .set({ status: "processing" })
            .where(eq(scanImagesTable.id, item.id));

          const dataUrl = await loadImageDataUrl(item.objectPath);
          const result = await analyzeWithRetry(job.query, dataUrl, signal);

          if (signal.aborted) return;

          await db
            .update(scanImagesTable)
            .set({
              status: "done",
              match: result.match,
              confidence: result.confidence,
              reason: result.reason,
              error: null,
            })
            .where(eq(scanImagesTable.id, item.id));

          await db
            .update(scanJobsTable)
            .set({
              processed: sql`${scanJobsTable.processed} + 1`,
              matched: sql`${scanJobsTable.matched} + ${result.match ? 1 : 0}`,
            })
            .where(eq(scanJobsTable.id, jobId));
        } catch (err) {
          if (signal.aborted) return;
          const message =
            err instanceof ObjectNotFoundError
              ? "Image not found in storage."
              : "Failed to analyze this image.";
          logger.error({ err, imageId: item.id, jobId }, "Scan image failed");
          await db
            .update(scanImagesTable)
            .set({ status: "error", error: message })
            .where(eq(scanImagesTable.id, item.id));
          await db
            .update(scanJobsTable)
            .set({ processed: sql`${scanJobsTable.processed} + 1` })
            .where(eq(scanJobsTable.id, jobId));
        }
      }
    };

    const workerCount = Math.max(1, Math.min(AI_CONCURRENCY, queue.length));
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (signal.aborted) {
      await db
        .update(scanJobsTable)
        .set({ status: "canceled", finishedAt: new Date() })
        .where(and(eq(scanJobsTable.id, jobId), eq(scanJobsTable.status, "running")));
    } else {
      // Guard on status='running' so a cancel that landed during the final
      // batch (setting status='canceled') is never overwritten with 'completed'.
      await db
        .update(scanJobsTable)
        .set({ status: "completed", finishedAt: new Date() })
        .where(and(eq(scanJobsTable.id, jobId), eq(scanJobsTable.status, "running")));
    }
  } finally {
    running.delete(jobId);
  }
}

export async function cancelJob(jobId: string): Promise<void> {
  const controller = running.get(jobId);
  if (controller) controller.abort();
  await db
    .update(scanJobsTable)
    .set({ status: "canceled", finishedAt: new Date() })
    .where(and(eq(scanJobsTable.id, jobId), inArray(scanJobsTable.status, ["pending", "running"])));
}

export async function deleteObjects(objectPaths: string[]): Promise<void> {
  for (const objectPath of objectPaths) {
    try {
      const file = await objectStorage.getObjectEntityFile(objectPath);
      await file.delete({ ignoreNotFound: true });
    } catch (err) {
      if (err instanceof ObjectNotFoundError) continue;
      logger.warn({ err, objectPath }, "Failed to delete object from storage");
    }
  }
}

// On server startup, resume any jobs that were mid-flight (or never started)
// before the process stopped. Per-image status guarantees no double work.
export async function resumePendingJobs(): Promise<void> {
  try {
    const jobs = await db
      .select({ id: scanJobsTable.id })
      .from(scanJobsTable)
      .where(inArray(scanJobsTable.status, ["pending", "running"]));
    for (const job of jobs) {
      enqueueJob(job.id);
    }
    if (jobs.length > 0) {
      logger.info({ count: jobs.length }, "Resumed pending scan jobs");
    }
  } catch (err) {
    logger.error({ err }, "Failed to resume pending scan jobs");
  }
}
