import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  index,
} from "drizzle-orm/pg-core";

export const scanJobsTable = pgTable("scan_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  query: text("query").notNull(),
  status: text("status").notNull().default("pending"),
  total: integer("total").notNull().default(0),
  processed: integer("processed").notNull().default(0),
  matched: integer("matched").notNull().default(0),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const scanImagesTable = pgTable(
  "scan_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => scanJobsTable.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    objectPath: text("object_path").notNull(),
    status: text("status").notNull().default("pending"),
    match: boolean("match"),
    confidence: integer("confidence"),
    reason: text("reason"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("scan_images_job_id_idx").on(t.jobId),
    index("scan_images_job_status_idx").on(t.jobId, t.status),
  ],
);

export type ScanJob = typeof scanJobsTable.$inferSelect;
export type ScanImage = typeof scanImagesTable.$inferSelect;
