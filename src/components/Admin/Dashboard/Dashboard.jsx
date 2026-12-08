import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { AppSidebar } from "./Dashboard-Kit/app-sidebar";
import AdminBreadcrumb from "./AdminBreadcrumb";
import DashboardSearch from "./DashboardSearch";
import { ThemeProvider } from "./ThemeProvider";
import ThemeToggle from "./ThemeToggle";

export default function Dashboard({ children }) {
  return (
    <ThemeProvider>
      <SidebarProvider>
        <AppSidebar />
        {/* min-w-0 lets wide tables scroll inside their card instead of the page */}
        <SidebarInset className="min-w-0 bg-gray-50/60 dark:bg-gray-950">
          {/* The two outer groups share the leftover width equally, so the
              search sits in the middle of the header whatever the breadcrumb
              says. Both can shrink; the search keeps its size. */}
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-white/95 px-4 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <SidebarTrigger className="-ml-1" aria-label="Toggle sidebar" />
              <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
              <AdminBreadcrumb />
            </div>

            <DashboardSearch />

            <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
              <ThemeToggle />
              <Link
                href="/"
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
              >
                <span className="hidden sm:inline">View store</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </header>
          <div className="min-w-0 flex-1">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </ThemeProvider>
  );
}
