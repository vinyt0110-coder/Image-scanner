import { requestUploadUrl } from "@workspace/api-client-react";
import { imageFileToBlob } from "./image-utils";

export interface UploadedImage {
  filename: string;
  objectPath: string;
}

export interface UploadOptions {
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Downscale and upload a batch of image files to object storage with bounded
 * concurrency. Blobs are generated lazily inside each worker and dropped right
 * after upload, so peak browser memory stays proportional to `concurrency`
 * rather than the size of the whole batch (which may be thousands of photos).
 */
export async function uploadFiles(
  files: File[],
  { concurrency = 6, signal, onProgress }: UploadOptions = {},
): Promise<UploadedImage[]> {
  const results: UploadedImage[] = new Array(files.length);
  let next = 0;
  let done = 0;

  // Internal controller so that if one worker fails (or the caller aborts), all
  // in-flight uploads in the other workers are aborted too — preventing orphan
  // uploads from continuing after the batch has already failed.
  const internal = new AbortController();
  const onExternalAbort = () => internal.abort();
  if (signal) {
    if (signal.aborted) internal.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  async function worker(): Promise<void> {
    while (true) {
      if (internal.signal.aborted) throw new DOMException("Aborted", "AbortError");
      const i = next++;
      if (i >= files.length) return;

      const file = files[i];
      const blob = await imageFileToBlob(file);
      const { uploadURL, objectPath } = await requestUploadUrl({
        name: file.name,
        size: blob.size,
        contentType: "image/jpeg",
      });

      const put = await fetch(uploadURL, {
        method: "PUT",
        body: blob,
        headers: { "Content-Type": "image/jpeg" },
        signal: internal.signal,
      });
      if (!put.ok) {
        throw new Error(`Upload failed for "${file.name}" (HTTP ${put.status})`);
      }

      results[i] = { filename: file.name, objectPath };
      done += 1;
      onProgress?.(done, files.length);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, files.length) },
    () => worker(),
  );

  try {
    await Promise.all(
      workers.map((p) =>
        p.catch((err) => {
          internal.abort();
          throw err;
        }),
      ),
    );
  } finally {
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }

  return results;
}

export function objectSrc(objectPath: string): string {
  return `/api/storage${objectPath}`;
}
