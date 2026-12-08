import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    // `fixed inset-0` covered the sidebar too, so every navigation blanked
    // the whole app instead of just the pane being replaced.
    <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4 animate-in fade-in duration-500">
      <div className="relative h-12 w-12">
        <Loader2 className="absolute inset-0 h-full w-full animate-spin text-primary" />
      </div>
      <p className="text-sm font-medium text-muted-foreground animate-in slide-in-from-top-2">
        Loading content...
      </p>
    </div>
  );
}
