import { useState } from "react";
import { useLocation, useRoute } from "wouter";
import {
  useGetScan,
  useGetScanImages,
  useCancelScan,
  useDeleteScan,
  getGetScanQueryKey,
  getGetScanImagesQueryKey,
  getListScansQueryKey,
  type ScanImage,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  StopCircle,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScanStatusBadge } from "@/components/ScanStatusBadge";
import { objectSrc } from "@/lib/upload";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const PAGE_SIZE = 200;

function ImageCard({ image }: { image: ScanImage }) {
  const isMatch = image.match === true;
  const isError = image.status === "error";

  return (
    <div className="group overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="relative aspect-square bg-muted">
        <img
          src={objectSrc(image.objectPath)}
          alt={image.filename}
          loading="lazy"
          className="h-full w-full object-cover"
        />
        {isError ? (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-destructive/90 px-2 py-0.5 text-xs font-medium text-destructive-foreground">
            <AlertTriangle className="h-3 w-3" /> Error
          </span>
        ) : image.status === "done" ? (
          <span
            className={
              isMatch
                ? "absolute left-2 top-2 flex items-center gap-1 rounded-full bg-green-600/90 px-2 py-0.5 text-xs font-medium text-white"
                : "absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white"
            }
          >
            {isMatch ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
            {isMatch ? "Match" : "No match"}
          </span>
        ) : (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
            <Loader2 className="h-3 w-3 animate-spin" /> Pending
          </span>
        )}
        {image.status === "done" && typeof image.confidence === "number" && (
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
            {image.confidence}%
          </span>
        )}
      </div>
      <div className="space-y-1 p-3">
        <p className="truncate text-xs font-medium" title={image.filename}>
          {image.filename}
        </p>
        {isError ? (
          <p className="text-xs text-destructive">{image.error}</p>
        ) : image.reason ? (
          <p className="line-clamp-2 text-xs text-muted-foreground">{image.reason}</p>
        ) : null}
      </div>
    </div>
  );
}

export default function ScanDetail() {
  const [, params] = useRoute("/scan/:id");
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const id = params?.id ?? "";

  const [filter, setFilter] = useState<"all" | "matches">("all");
  const [sort, setSort] = useState<"default" | "confidence">("default");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const { data: scan, isError, error } = useGetScan(id, {
    query: {
      queryKey: getGetScanQueryKey(id),
      enabled: Boolean(id),
      refetchInterval: (query) => {
        const s = query.state.data;
        return s && (s.status === "pending" || s.status === "running") ? 2500 : false;
      },
    },
  });

  const isActive =
    scan?.status === "pending" || scan?.status === "running";

  const { data: imagesData, isLoading: imagesLoading } = useGetScanImages(
    id,
    { filter, sort, limit, offset: 0 },
    {
      query: {
        queryKey: getGetScanImagesQueryKey(id, { filter, sort, limit, offset: 0 }),
        enabled: Boolean(id),
        refetchInterval: isActive ? 2500 : false,
        placeholderData: (prev) => prev,
      },
    },
  );

  const cancelScan = useCancelScan({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetScanQueryKey(id) });
        toast({ description: "Scan canceled." });
      },
      onError: (err) =>
        toast({ variant: "destructive", description: `Could not cancel: ${err.message}` }),
    },
  });

  const deleteScan = useDeleteScan({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListScansQueryKey() });
        toast({ description: "Scan deleted." });
        navigate("/");
      },
      onError: (err) =>
        toast({ variant: "destructive", description: `Could not delete: ${err.message}` }),
    },
  });

  if (isError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
        <p className="text-destructive">Failed to load scan: {error?.message}</p>
        <Button variant="outline" onClick={() => navigate("/")}>
          Back to scans
        </Button>
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Loading scan...
      </div>
    );
  }

  const pct = scan.total > 0 ? Math.round((scan.processed / scan.total) * 100) : 0;
  const canCancel = scan.status === "pending" || scan.status === "running";
  const images = imagesData?.images ?? [];
  const total = imagesData?.total ?? 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-start gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/")}
              className="h-9 w-9 shrink-0"
              title="Back"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold tracking-tight">{scan.query}</h1>
                <ScanStatusBadge status={scan.status} />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span>{scan.processed} / {scan.total} analyzed</span>
                <span className="flex items-center gap-1 text-green-600 dark:text-green-400">
                  <CheckCircle2 className="h-4 w-4" />
                  {scan.matched} matches
                </span>
                {scan.error && <span className="text-destructive">{scan.error}</span>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {canCancel && (
                <Button
                  variant="outline"
                  onClick={() => cancelScan.mutate({ id })}
                  className="h-9"
                >
                  <StopCircle className="mr-2 h-4 w-4" />
                  Cancel
                </Button>
              )}
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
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
                      onClick={() => deleteScan.mutate({ id })}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
          {canCancel && <Progress value={pct} className="mt-3 h-2" />}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <ToggleGroup
            type="single"
            value={filter}
            onValueChange={(v) => {
              if (v) {
                setFilter(v as "all" | "matches");
                setLimit(PAGE_SIZE);
              }
            }}
            className="rounded-lg bg-muted/50 p-1"
          >
            <ToggleGroupItem value="all" className="h-8 rounded-md px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-sm">
              All
            </ToggleGroupItem>
            <ToggleGroupItem value="matches" className="h-8 rounded-md px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-sm">
              Matches only
            </ToggleGroupItem>
          </ToggleGroup>

          <Separator orientation="vertical" className="hidden h-6 sm:block" />

          <Select
            value={sort}
            onValueChange={(v) => {
              setSort(v as "default" | "confidence");
              setLimit(PAGE_SIZE);
            }}
          >
            <SelectTrigger className="h-9 w-[180px] border-none bg-muted/50">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Default order</SelectItem>
              <SelectItem value="confidence">Highest confidence</SelectItem>
            </SelectContent>
          </Select>

          <span className="ml-auto text-sm text-muted-foreground">
            {total} {filter === "matches" ? "matches" : "photos"}
          </span>
        </div>

        {imagesLoading && images.length === 0 ? (
          <div className="py-24 text-center text-muted-foreground">Loading photos...</div>
        ) : images.length === 0 ? (
          <div className="py-24 text-center">
            <p className="text-lg font-medium">
              {filter === "matches" ? "No matches found yet" : "No photos to show"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {canCancel
                ? "Results appear here as photos are analyzed."
                : "Try switching the filter."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {images.map((image) => (
                <ImageCard key={image.id} image={image} />
              ))}
            </div>
            {images.length < total && (
              <div className="mt-8 flex justify-center">
                <Button
                  variant="outline"
                  onClick={() => setLimit((l) => l + PAGE_SIZE)}
                >
                  Load more ({images.length} of {total})
                </Button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
