import { useState, useCallback, useRef } from "react";
import { processImageFile } from "@/lib/image-utils";

export type PhotoStatus = "idle" | "analyzing" | "match" | "no-match" | "error";

export interface PhotoItem {
  id: string;
  file: File;
  filename: string;
  dataUrl: string | null;
  thumbnailDataUrl: string | null;
  status: PhotoStatus;
  confidence?: number;
  reason?: string;
  errorMsg?: string;
}

interface AnalyzeResponseEvent {
  type: "result" | "done";
  id?: string;
  match?: boolean;
  confidence?: number;
  reason?: string;
  error?: string | null;
  total?: number;
  matched?: number;
}

export function usePhotoAnalysis() {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState({ analyzed: 0, total: 0, matched: 0 });
  const abortControllerRef = useRef<AbortController | null>(null);

  const addPhotos = useCallback(async (files: File[]) => {
    const newItems: PhotoItem[] = files.map(file => ({
      id: crypto.randomUUID(),
      file,
      filename: file.name,
      dataUrl: null,
      thumbnailDataUrl: null,
      status: "idle",
    }));

    setPhotos(prev => [...prev, ...newItems].slice(0, 100)); // Max 100

    // Process images asynchronously to avoid blocking UI
    newItems.forEach(async (item) => {
      try {
        const { dataUrl, thumbnailDataUrl } = await processImageFile(item.file);
        setPhotos(prev => prev.map(p => 
          p.id === item.id 
            ? { ...p, dataUrl, thumbnailDataUrl } 
            : p
        ));
      } catch (err) {
        setPhotos(prev => prev.map(p => 
          p.id === item.id 
            ? { ...p, status: "error", errorMsg: "Failed to process image" } 
            : p
        ));
      }
    });
  }, []);

  const removePhoto = useCallback((id: string) => {
    setPhotos(prev => prev.filter(p => p.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    if (isAnalyzing && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setPhotos([]);
    setIsAnalyzing(false);
    setProgress({ analyzed: 0, total: 0, matched: 0 });
  }, [isAnalyzing]);

  const stopAnalysis = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsAnalyzing(false);
    }
  }, []);

  const startAnalysis = useCallback(async (query: string) => {
    if (!query || photos.length === 0) return;

    setIsAnalyzing(true);
    setProgress({ analyzed: 0, total: photos.length, matched: 0 });
    
    // Reset statuses
    setPhotos(prev => prev.map(p => ({
      ...p,
      status: p.status === "error" && !p.dataUrl ? "error" : "analyzing",
      confidence: undefined,
      reason: undefined,
      errorMsg: undefined
    })));

    const validPhotos = photos.filter(p => p.dataUrl);

    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch("/api/analyze-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          images: validPhotos.map(p => ({ id: p.id, dataUrl: p.dataUrl }))
        }),
        signal: abortControllerRef.current.signal
      });

      if (!response.ok) {
        throw new Error(`API Error: ${response.statusText}`);
      }

      if (!response.body) {
        throw new Error("No response body");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        
        // The last part might be incomplete, keep it in the buffer
        buffer = parts.pop() || "";

        for (const part of parts) {
          if (!part.trim()) continue;
          if (part.startsWith("data: ")) {
            try {
              const data = JSON.parse(part.slice(6).trim()) as AnalyzeResponseEvent;
              
              if (data.type === "result" && data.id) {
                setPhotos(prev => prev.map(p => {
                  if (p.id === data.id) {
                    return {
                      ...p,
                      status: data.error ? "error" : (data.match ? "match" : "no-match"),
                      confidence: data.confidence,
                      reason: data.reason,
                      errorMsg: data.error || undefined
                    };
                  }
                  return p;
                }));
                setProgress(prev => ({ 
                  ...prev, 
                  analyzed: prev.analyzed + 1,
                  matched: prev.matched + (data.match ? 1 : 0)
                }));
              } else if (data.type === "done") {
                setIsAnalyzing(false);
              }
            } catch (err) {
              console.error("Failed to parse SSE message:", part, err);
            }
          }
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        console.log("Analysis aborted");
      } else {
        console.error("Analysis error:", err);
      }
      setIsAnalyzing(false);
    }
  }, [photos]);

  return {
    photos,
    isAnalyzing,
    progress,
    addPhotos,
    removePhoto,
    clearAll,
    startAnalysis,
    stopAnalysis
  };
}
