import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { createScan } from "@workspace/api-client-react";
import { ArrowLeft, Search, Trash2, Play, ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Dropzone } from "@/components/Dropzone";
import { uploadFiles } from "@/lib/upload";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Phase = "idle" | "uploading" | "creating";

export default function NewScan() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [files, setFiles] = useState<File[]>([]);
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [uploaded, setUploaded] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const busy = phase !== "idle";

  const addFiles = (incoming: File[]) => {
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const merged = [...prev];
      for (const f of incoming) {
        const key = `${f.name}:${f.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(f);
        }
      }
      return merged.slice(0, 5000);
    });
  };

  const canStart = files.length > 0 && query.trim().length > 0 && !busy;

  const runScan = async () => {
    setConfirmOpen(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("uploading");
    setUploaded(0);

    try {
      const images = await uploadFiles(files, {
        concurrency: 6,
        signal: controller.signal,
        onProgress: (done) => setUploaded(done),
      });

      setPhase("creating");
      const { id } = await createScan({ query: query.trim(), images });
      toast({ description: "Scan started." });
      navigate(`/scan/${id}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        toast({ description: "Upload canceled." });
      } else {
        toast({
          variant: "destructive",
          description: `Could not start scan: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      setPhase("idle");
      abortRef.current = null;
    }
  };

  const cancelUpload = () => {
    abortRef.current?.abort();
  };

  const uploadPct = files.length > 0 ? Math.round((uploaded / files.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate("/")}
            disabled={busy}
            className="h-9 w-9"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-lg font-bold tracking-tight">New archive scan</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-2">
          <label className="text-sm font-semibold">What are you looking for?</label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
              <Search className="h-4 w-4" />
            </div>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Describe the feature, e.g. 'exposed rebar' or 'standing water'"
              className="h-11 rounded-xl pl-9 text-base"
              disabled={busy}
            />
          </div>
        </div>

        <div className="space-y-3">
          <label className="text-sm font-semibold">Photos</label>
          {files.length === 0 ? (
            <Dropzone onDrop={addFiles} className="min-h-[260px]" disabled={busy} />
          ) : (
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ImageIcon className="h-4 w-4 text-muted-foreground" />
                  <span>{files.length} photos selected</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFiles([])}
                  disabled={busy}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Clear
                </Button>
              </div>
              {!busy && (
                <div className="mt-4">
                  <Dropzone onDrop={addFiles} className="min-h-[120px]" />
                </div>
              )}
            </div>
          )}
        </div>

        {busy && (
          <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
            <div className="flex items-center justify-between text-sm font-medium">
              <span className="animate-pulse text-muted-foreground">
                {phase === "uploading"
                  ? `Uploading photos... ${uploaded} / ${files.length}`
                  : "Starting scan..."}
              </span>
              {phase === "uploading" && <span className="text-primary">{uploadPct}%</span>}
            </div>
            <Progress value={phase === "uploading" ? uploadPct : 100} className="h-2" />
            {phase === "uploading" && (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={cancelUpload}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <Button
            onClick={() => setConfirmOpen(true)}
            disabled={!canStart}
            className="h-11 rounded-xl px-6 font-semibold"
          >
            <Play className="mr-2 h-4 w-4" />
            Start scan
          </Button>
        </div>
      </main>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start scanning {files.length} photos?</AlertDialogTitle>
            <AlertDialogDescription>
              Each photo will be analyzed by AI vision for "{query.trim()}". This makes{" "}
              {files.length} AI requests and runs in the background — you can close this tab and
              come back to the results.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runScan}>Start scan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
