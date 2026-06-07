import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Status = "pending" | "running" | "completed" | "canceled" | "error";

const LABELS: Record<Status, string> = {
  pending: "Pending",
  running: "Running",
  completed: "Completed",
  canceled: "Canceled",
  error: "Error",
};

const STYLES: Record<Status, string> = {
  pending: "bg-muted text-muted-foreground",
  running: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  completed: "bg-green-500/15 text-green-600 dark:text-green-400",
  canceled: "bg-muted text-muted-foreground",
  error: "bg-destructive/15 text-destructive",
};

export function ScanStatusBadge({ status }: { status: Status }) {
  return (
    <Badge variant="secondary" className={cn("shrink-0 border-0 font-medium", STYLES[status])}>
      {status === "running" && (
        <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
      )}
      {LABELS[status]}
    </Badge>
  );
}
