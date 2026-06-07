import { useState } from "react";
import { Link, useLocation } from "wouter";
import {
  useListScans,
  useDeleteScan,
  getListScansQueryKey,
  type ScanSummary,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Search, Plus, Trash2, ChevronRight, ImageIcon, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ScanStatusBadge } from "@/components/ScanStatusBadge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function ScanRow({ scan }: { scan: ScanSummary }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const deleteScan = useDeleteScan({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListScansQueryKey() });
        toast({ description: "Scan deleted." });
      },
      onError: (err) =>
        toast({ variant: "destructive", description: `Could not delete scan: ${err.message}` }),
    },
  });

  const pct = scan.total > 0 ? Math.round((scan.processed / scan.total) * 100) : 0;
  const isActive = scan.status === "pending" || scan.status === "running";

  return (
    <div className="group relative flex items-center gap-4 rounded-xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/40">
      <Link
        href={`/scan/${scan.id}`}
        className="flex flex-1 items-center gap-4 min-w-0"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Search className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold">{scan.query}</p>
            <ScanStatusBadge status={scan.status} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <ImageIcon className="h-3.5 w-3.5" />
              {scan.processed} / {scan.total} analyzed
            </span>
            <span className="flex items-center gap-1 text-green-600 dark:text-green-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {scan.matched} matches
            </span>
            <span>{formatDate(scan.createdAt)}</span>
          </div>
          {isActive && <Progress value={pct} className="mt-2 h-1.5" />}
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </Link>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            title="Delete scan"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this scan?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the scan, its results, and the uploaded photos. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteScan.mutate({ id: scan.id })}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function ScanList() {
  const [, navigate] = useLocation();

  const { data, isLoading, isError, error } = useListScans({
    query: {
      queryKey: getListScansQueryKey(),
      refetchInterval: (query) => {
        const scans = query.state.data?.scans ?? [];
        return scans.some((s) => s.status === "pending" || s.status === "running")
          ? 3000
          : false;
      },
    },
  });

  const scans = data?.scans ?? [];

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
              <Search className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Photo Finder</h1>
              <p className="text-xs font-medium text-muted-foreground">Archive Scans</p>
            </div>
          </div>
          <Button onClick={() => navigate("/new")} className="h-11 rounded-xl px-5 font-semibold">
            <Plus className="mr-2 h-4 w-4" />
            New scan
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        {isLoading ? (
          <div className="py-24 text-center text-muted-foreground">Loading scans...</div>
        ) : isError ? (
          <div className="py-24 text-center text-destructive">
            Failed to load scans: {error?.message}
          </div>
        ) : scans.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted">
              <Search className="h-8 w-8 text-muted-foreground/50" />
            </div>
            <h3 className="text-lg font-medium">No scans yet</h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Start an archive scan to search a large batch of site photos for a feature you describe.
            </p>
            <Button onClick={() => navigate("/new")} className="mt-6 rounded-xl">
              <Plus className="mr-2 h-4 w-4" />
              New scan
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {scans.map((scan) => (
              <ScanRow key={scan.id} scan={scan} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
