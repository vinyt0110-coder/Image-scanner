import { useState, useMemo } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Search, SlidersHorizontal, Trash2, ListFilter, Play, SquareSquare, ImageIcon, Plus, StopCircle, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

import NotFound from "@/pages/not-found";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Separator } from "@/components/ui/separator";

import { usePhotoAnalysis } from "@/hooks/use-photo-analysis";
import { Dropzone } from "@/components/Dropzone";
import { PhotoCard } from "@/components/PhotoCard";

const queryClient = new QueryClient();

function Home() {
  const { 
    photos, 
    isAnalyzing, 
    progress, 
    addPhotos, 
    removePhoto, 
    clearAll, 
    startAnalysis,
    stopAnalysis 
  } = usePhotoAnalysis();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "matches" | "no-matches">("all");
  const [sortBy, setSortBy] = useState<"default" | "confidence">("default");

  const handleStart = () => {
    if (query.trim() && photos.length > 0) {
      startAnalysis(query.trim());
    }
  };

  const filteredAndSortedPhotos = useMemo(() => {
    let result = [...photos];

    if (filter === "matches") {
      result = result.filter(p => p.status === "match");
    } else if (filter === "no-matches") {
      result = result.filter(p => p.status === "no-match");
    }

    if (sortBy === "confidence") {
      result.sort((a, b) => {
        const confA = a.confidence ?? 0;
        const confB = b.confidence ?? 0;
        return confB - confA;
      });
    }

    return result;
  }, [photos, filter, sortBy]);

  const hasPhotos = photos.length > 0;
  const progressPct = progress.total > 0 ? Math.round((progress.analyzed / progress.total) * 100) : 0;

  return (
    <div className="min-h-screen flex flex-col bg-background selection:bg-primary/20">
      {/* Header / Command Center */}
      <header className="sticky top-0 z-50 bg-background/80 backdrop-blur-xl border-b border-border shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-lg shadow-primary/20">
                <Search className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">Photo Finder</h1>
                <p className="text-xs text-muted-foreground font-medium">Intelligent Site Review</p>
              </div>
            </div>

            <div className="flex-1 w-full md:w-auto md:max-w-2xl flex items-center gap-2">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-muted-foreground">
                  <Search className="w-4 h-4" />
                </div>
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Describe what to find (e.g., 'exposed rebar', 'standing water')"
                  className="pl-9 bg-muted/50 border-muted focus-visible:bg-background h-11 text-base shadow-inner rounded-xl"
                  disabled={isAnalyzing}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleStart();
                  }}
                />
              </div>
              
              {isAnalyzing ? (
                <Button 
                  onClick={stopAnalysis} 
                  variant="destructive" 
                  className="h-11 px-6 rounded-xl hover-elevate shadow-sm font-semibold"
                >
                  <StopCircle className="w-4 h-4 mr-2" />
                  Stop
                </Button>
              ) : (
                <Button 
                  onClick={handleStart} 
                  disabled={!hasPhotos || !query.trim() || isAnalyzing}
                  className="h-11 px-6 rounded-xl hover-elevate shadow-sm font-semibold"
                >
                  <Play className="w-4 h-4 mr-2" />
                  Find
                </Button>
              )}
            </div>
          </div>

          {/* Progress Bar (visible during analysis) */}
          <AnimatePresence>
            {isAnalyzing && (
              <motion.div 
                initial={{ height: 0, opacity: 0, marginTop: 0 }}
                animate={{ height: "auto", opacity: 1, marginTop: 16 }}
                exit={{ height: 0, opacity: 0, marginTop: 0 }}
                className="overflow-hidden"
              >
                <div className="bg-muted rounded-xl p-4 flex flex-col gap-3">
                  <div className="flex justify-between text-sm font-medium">
                    <span className="text-muted-foreground animate-pulse">Analyzing {progress.total} photos...</span>
                    <span className="text-primary">{progress.analyzed} / {progress.total} ({progressPct}%)</span>
                  </div>
                  <Progress value={progressPct} className="h-2" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {!hasPhotos ? (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto mt-12"
          >
            <Dropzone onDrop={addPhotos} className="min-h-[400px]" />
          </motion.div>
        ) : (
          <div className="space-y-6">
            
            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-card p-2 rounded-xl border shadow-sm">
              <div className="flex items-center gap-4 px-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ImageIcon className="w-4 h-4 text-muted-foreground" />
                  <span>{photos.length} Photos</span>
                </div>
                {progress.analyzed > 0 && (
                  <>
                    <Separator orientation="vertical" className="h-4" />
                    <div className="flex items-center gap-2 text-sm font-medium text-green-600 dark:text-green-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{progress.matched} Matches</span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-2 sm:pb-0">
                <ToggleGroup type="single" value={filter} onValueChange={(v) => v && setFilter(v as any)} className="bg-muted/50 p-1 rounded-lg">
                  <ToggleGroupItem value="all" className="px-3 py-1 h-8 text-xs rounded-md data-[state=on]:bg-background data-[state=on]:shadow-sm">All</ToggleGroupItem>
                  <ToggleGroupItem value="matches" className="px-3 py-1 h-8 text-xs rounded-md data-[state=on]:bg-background data-[state=on]:shadow-sm">Matches</ToggleGroupItem>
                  <ToggleGroupItem value="no-matches" className="px-3 py-1 h-8 text-xs rounded-md data-[state=on]:bg-background data-[state=on]:shadow-sm">No Matches</ToggleGroupItem>
                </ToggleGroup>

                <Separator orientation="vertical" className="h-6 hidden sm:block" />

                <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
                  <SelectTrigger className="w-[140px] h-10 border-none bg-muted/50 hover:bg-muted focus:ring-0">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      <ListFilter className="w-3.5 h-3.5" />
                      <SelectValue placeholder="Sort by" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Default Order</SelectItem>
                    <SelectItem value="confidence">Highest Confidence</SelectItem>
                  </SelectContent>
                </Select>

                <Separator orientation="vertical" className="h-6 hidden sm:block" />

                <Button 
                  variant="ghost" 
                  size="icon" 
                  onClick={clearAll} 
                  disabled={isAnalyzing}
                  className="h-10 w-10 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                  title="Clear all photos"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Grid */}
            {filteredAndSortedPhotos.length > 0 ? (
              <motion.div layout className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                <AnimatePresence>
                  {/* Add more dropzone card if under 100 */}
                  {photos.length < 100 && filter === "all" && sortBy === "default" && !isAnalyzing && (
                    <motion.div
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="aspect-square relative rounded-lg border-2 border-dashed border-muted-foreground/30 hover:border-primary/50 hover:bg-muted/50 transition-colors cursor-pointer group flex flex-col items-center justify-center gap-2 overflow-hidden"
                    >
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []).filter(f => f.type.startsWith("image/"));
                          if (files.length > 0) addPhotos(files);
                          e.target.value = '';
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                        <Plus className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-medium text-muted-foreground group-hover:text-primary transition-colors">Add more</span>
                    </motion.div>
                  )}

                  {filteredAndSortedPhotos.map(photo => (
                    <PhotoCard 
                      key={photo.id} 
                      photo={photo} 
                      onRemove={isAnalyzing ? undefined : removePhoto} 
                    />
                  ))}
                </AnimatePresence>
              </motion.div>
            ) : (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                  <SquareSquare className="w-8 h-8 text-muted-foreground/50" />
                </div>
                <h3 className="text-lg font-medium text-foreground">No photos match your filter</h3>
                <p className="text-sm text-muted-foreground max-w-sm mt-1">
                  Try changing your filter settings or adding more photos to analyze.
                </p>
                <Button variant="outline" className="mt-4" onClick={() => setFilter("all")}>
                  Clear Filters
                </Button>
              </div>
            )}

          </div>
        )}
      </main>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
