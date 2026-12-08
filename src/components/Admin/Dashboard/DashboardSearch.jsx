"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { CornerDownLeft, Search } from "lucide-react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { data as navData } from "./Dashboard-Kit/app-sidebar";

// Things that are not a page in the sidebar but are what someone is usually
// after when they reach for search. Each one still lands on a real screen.
const ACTIONS = [
  { title: "Add a product", url: "/dashboard/product/add", keywords: "new create item" },
  { title: "Create a manual order", url: "/dashboard/invoice", keywords: "new sale invoice counter phone" },
  { title: "Record an inventory sale", url: "/dashboard/inventory-sales", keywords: "new sell stock book" },
  { title: "Inventory reports", url: "/dashboard/inventory-reports", keywords: "profit monthly emi" },
  { title: "Email customers", url: "/dashboard/email", keywords: "campaign offer newsletter send" },
  { title: "Security", url: "/dashboard/security", keywords: "two-factor 2fa authenticator password" },
];

// Searching should find a page by what it is for, not only by its label —
// "refund" should reach Orders, "discount" should reach Coupons.
const SYNONYMS = {
  "/dashboard": "home overview summary stats",
  "/dashboard/order/manage": "sales refund cancel ship delivery track invoice",
  "/dashboard/invoice": "manual order counter walk-in bill",
  "/dashboard/product/manage": "catalogue catalog items stock price",
  "/dashboard/product/add": "new product create",
  "/dashboard/product/category": "categories taxonomy",
  "/dashboard/reviews": "ratings stars feedback comments",
  "/dashboard/users": "customers people accounts buyers",
  "/dashboard/messages": "contact enquiries inbox support",
  "/dashboard/email": "campaign newsletter offer bulk marketing",
  "/dashboard/loans": "emi instalment installment finance credit",
  "/dashboard/inventory": "stock book shelf buy sell margin profit",
  "/dashboard/coupons": "discount promo code voucher offer",
  "/dashboard/payment-method": "bkash nagad bank cash on delivery",
  "/dashboard/delivery-fees": "shipping charge courier zone",
  "/dashboard/media": "images photos uploads library",
};

const isMac = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");

/**
 * Plain substring matching, ranked, instead of cmdk's default fuzzy search.
 *
 * Fuzzy matching treats the query as letters that merely appear in order, so
 * "emi" also hits M-e-d-i-a Library and Dashboard. On a short list of fixed
 * page names that buries the one result somebody wanted. Each item's value is
 * "<title> <parent> <synonyms>", so a title match outranks a synonym match.
 */
function matches(value, search) {
  const haystack = value.toLowerCase();
  const needle = search.trim().toLowerCase();
  if (!needle) return 1;

  // Every word typed has to appear somewhere, so "add prod" still works.
  const words = needle.split(/\s+/);
  if (!words.every((word) => haystack.includes(word))) return 0;

  if (haystack.startsWith(needle)) return 1;
  // A hit inside the title (the first few words) beats one in the synonyms.
  return haystack.indexOf(needle) >= 0 && haystack.indexOf(needle) < 24 ? 0.8 : 0.5;
}

export default function DashboardSearch() {
  const router = useRouter();
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [mac, setMac] = useState(false);

  // Read after mount so the server and the browser render the same markup.
  useEffect(() => setMac(isMac()), []);

  // Built from the sidebar's own list, so a page added there is searchable
  // without being registered anywhere else.
  const pages = useMemo(() => {
    const role = session?.user?.role;
    const out = [];
    for (const item of navData.navMain) {
      if (item.superAdminOnly && role !== "SUPER_ADMIN") continue;

      if (item.items?.length) {
        // A parent with children is only a heading, so list the children.
        for (const child of item.items) {
          out.push({
            title: child.title,
            parent: item.title,
            url: child.url,
            icon: item.icon,
          });
        }
        continue;
      }
      if (item.url && item.url !== "#") {
        out.push({ title: item.title, url: item.url, icon: item.icon });
      }
    }
    return out;
  }, [session?.user?.role]);

  // ⌘K on a Mac, Ctrl+K elsewhere, and "/" when not already typing.
  useEffect(() => {
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || "") ||
        event.target?.isContentEditable;

      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
        return;
      }
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const go = useCallback(
    (url) => {
      setOpen(false);
      router.push(url);
    },
    [router]
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search the dashboard"
        className="inline-flex h-9 w-40 shrink-0 items-center gap-2 rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50/80 dark:bg-gray-800/80 px-3 text-sm text-gray-500 dark:text-gray-400 transition-colors hover:border-gray-300 hover:dark:border-gray-600 hover:bg-white hover:dark:bg-gray-900 hover:text-gray-900 hover:dark:text-gray-100 sm:w-72"
      >
        <Search className="size-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
        <span className="truncate">Search</span>
        <kbd className="ml-auto hidden shrink-0 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-1.5 font-mono text-[11px] leading-5 text-gray-500 dark:text-gray-400 sm:inline-block">
          {mac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search the dashboard"
        description="Jump to any page"
        filter={matches}
      >
        <CommandInput placeholder="Go to a page, or type what you need" />
        <CommandList>
          <CommandEmpty className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
            Nothing matches that
          </CommandEmpty>

          <CommandGroup heading="Pages">
            {pages.map((page) => (
              <CommandItem
                key={page.url}
                // Searched against: the label first, then where it sits, then
                // the words someone might use instead of its name. The order
                // matters — `matches` ranks an early hit above a late one.
                value={`${page.title} ${page.parent || ""} ${SYNONYMS[page.url] || ""}`}
                onSelect={() => go(page.url)}
                className="gap-3"
              >
                {page.icon && (
                  <page.icon className="size-4 shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />
                )}
                <span className="flex-1 truncate text-gray-900 dark:text-gray-100">{page.title}</span>
                {page.parent && (
                  <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{page.parent}</span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandGroup heading="Actions">
            {ACTIONS.map((action) => (
              <CommandItem
                key={action.title}
                value={`${action.title} ${action.keywords}`}
                onSelect={() => go(action.url)}
                className="gap-3"
              >
                <CornerDownLeft className="size-4 shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />
                <span className="flex-1 truncate text-gray-900 dark:text-gray-100">{action.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
