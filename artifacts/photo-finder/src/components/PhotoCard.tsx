import React from "react";
import { PhotoItem } from "@/hooks/use-photo-analysis";
import { X, CheckCircle2, XCircle, AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "./ui/button";

interface PhotoCardProps {
  photo: PhotoItem;
  onRemove?: (id: string) => void;
  className?: string;
}

export function PhotoCard({ photo, onRemove, className }: PhotoCardProps) {
  const isAnalyzed = photo.status === "match" || photo.status === "no-match";
  const isMatch = photo.status === "match";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "group relative flex flex-col rounded-lg border bg-card overflow-hidden transition-all duration-300",
        isMatch && "border-green-500 shadow-[0_0_0_1px_rgba(34,197,94,1)] ring-1 ring-green-500/20",
        photo.status === "no-match" && "opacity-60 grayscale-[0.5] hover:opacity-100 hover:grayscale-0",
        photo.status === "error" && "border-destructive",
        className
      )}
    >
      {/* Action Overlay */}
      {onRemove && photo.status !== "analyzing" && (
        <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
          <Button
            variant="destructive"
            size="icon"
            className="w-7 h-7 rounded-full shadow-md hover-elevate"
            onClick={() => onRemove(photo.id)}
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* Image Area */}
      <div className="relative aspect-square w-full bg-muted overflow-hidden flex items-center justify-center">
        {photo.thumbnailDataUrl ? (
          <img 
            src={photo.thumbnailDataUrl} 
            alt={photo.filename} 
            className="object-cover w-full h-full transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <Loader2 className="w-8 h-8 text-muted-foreground animate-spin" />
        )}
        
        {/* Status Badges Overlay */}
        <AnimatePresence>
          {photo.status === "analyzing" && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-background/50 backdrop-blur-[2px] flex items-center justify-center"
            >
              <div className="bg-background/90 text-foreground px-3 py-1.5 rounded-full shadow-sm flex items-center gap-2 font-medium text-sm">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>Analyzing</span>
              </div>
            </motion.div>
          )}

          {photo.status === "match" && (
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute top-2 left-2 bg-green-500 text-white p-1 rounded-full shadow-md"
            >
              <CheckCircle2 className="w-5 h-5" />
            </motion.div>
          )}

          {photo.status === "no-match" && (
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute top-2 left-2 bg-muted-foreground/80 text-white p-1 rounded-full shadow-md backdrop-blur-sm"
            >
              <XCircle className="w-4 h-4" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Content Area */}
      <div className="p-3 flex flex-col flex-1 text-sm border-t bg-card/50">
        <div className="font-mono text-xs text-muted-foreground truncate mb-2" title={photo.filename}>
          {photo.filename}
        </div>
        
        <div className="flex-1 flex flex-col justify-end">
          {photo.status === "error" ? (
            <div className="flex items-start gap-1.5 text-destructive mt-1">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="text-xs leading-tight">{photo.errorMsg || "Analysis failed"}</span>
            </div>
          ) : isAnalyzed ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className={cn(
                  "font-semibold text-xs uppercase tracking-wider",
                  isMatch ? "text-green-600 dark:text-green-400" : "text-muted-foreground"
                )}>
                  {isMatch ? "Match" : "No Match"}
                </span>
                {photo.confidence !== undefined && (
                  <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">
                    {photo.confidence}%
                  </span>
                )}
              </div>
              {photo.reason && (
                <p className="text-xs text-muted-foreground leading-snug line-clamp-2" title={photo.reason}>
                  {photo.reason}
                </p>
              )}
            </div>
          ) : (
            <div className="h-[42px] flex items-center text-xs text-muted-foreground/50 italic">
              Awaiting analysis...
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
