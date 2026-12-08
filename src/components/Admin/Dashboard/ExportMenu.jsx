"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "react-toastify";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEFAULT_RANGE, RANGE_PRESETS, resolveRange } from "@/lib/date-range";

/**
 * Downloads a report from `endpoint`, carrying the filters the list is showing
 * plus a date range chosen here.
 *
 * props
 *   endpoint    the export route
 *   params      the list's current filters, as an object
 *   dateLabel   what the date range applies to, e.g. "Order date". Omit to
 *               hide the range picker entirely.
 *   initialRange  { preset, from, to } to open on, when the list already has
 *               a date filter of its own.
 */
export default function ExportMenu({
  endpoint,
  params,
  dateLabel,
  initialRange,
  label = "Export",
  disabled,
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [preset, setPreset] = useState(initialRange?.preset || DEFAULT_RANGE);
  const [from, setFrom] = useState(initialRange?.from || "");
  const [to, setTo] = useState(initialRange?.to || "");

  // Follow the list's own date filter when it changes underneath.
  const seeded = `${initialRange?.preset || ""}|${initialRange?.from || ""}|${
    initialRange?.to || ""
  }`;
  useEffect(() => {
    if (!initialRange) return;
    setPreset(initialRange.preset || DEFAULT_RANGE);
    setFrom(initialRange.from || "");
    setTo(initialRange.to || "");
    // Only when the list's filter actually changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seeded]);

  // What the chosen range comes to, so the menu can name it before download.
  const resolved = useMemo(
    () => resolveRange(preset, { from, to }),
    [preset, from, to]
  );

  const download = async (format) => {
    setBusy(format);
    try {
      const query = new URLSearchParams(params || {});
      query.set("format", format);
      if (dateLabel && preset !== "all") {
        query.set("range", preset);
        if (preset === "custom") {
          if (from) query.set("from", from);
          if (to) query.set("to", to);
        }
      }

      const res = await fetch(`${endpoint}?${query}`);
      if (!res.ok) {
        const message = await res
          .json()
          .then((data) => data.error)
          .catch(() => null);
        throw new Error(message || "Could not build the export");
      }

      // The filename the server chose, so both formats stay consistent.
      const disposition = res.headers.get("Content-Disposition") || "";
      const named = /filename="([^"]+)"/.exec(disposition);
      const blob = await res.blob();

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = named ? named[1] : `export.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Give the browser a moment to start the download before releasing it.
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setOpen(false);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2" disabled={disabled || !!busy}>
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-4" aria-hidden="true" />
          )}
          {label}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-72 p-0">
        {dateLabel && (
          <div className="space-y-3 border-b border-gray-100 dark:border-gray-800 p-4">
            <div className="space-y-2">
              <Label htmlFor="export-range" className="text-xs text-gray-500 dark:text-gray-400">
                {dateLabel}
              </Label>
              <Select value={preset} onValueChange={setPreset}>
                <SelectTrigger id="export-range">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RANGE_PRESETS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {preset === "custom" && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="export-from" className="text-xs text-gray-500 dark:text-gray-400">
                    From
                  </Label>
                  <Input
                    id="export-from"
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="export-to" className="text-xs text-gray-500 dark:text-gray-400">
                    To
                  </Label>
                  <Input
                    id="export-to"
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* Say what the file will cover before it is built. */}
            <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{resolved.label}</p>
          </div>
        )}

        <div className="p-2">
          <button
            type="button"
            onClick={() => download("xlsx")}
            disabled={!!busy}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-gray-100 transition-colors hover:bg-gray-50 hover:dark:bg-gray-800/60 disabled:opacity-50"
          >
            {busy === "xlsx" ? (
              <Loader2 className="size-4 animate-spin text-gray-500 dark:text-gray-400" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="size-4 text-gray-500 dark:text-gray-400" aria-hidden="true" />
            )}
            Excel
          </button>
          <button
            type="button"
            onClick={() => download("pdf")}
            disabled={!!busy}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-gray-100 transition-colors hover:bg-gray-50 hover:dark:bg-gray-800/60 disabled:opacity-50"
          >
            {busy === "pdf" ? (
              <Loader2 className="size-4 animate-spin text-gray-500 dark:text-gray-400" aria-hidden="true" />
            ) : (
              <FileText className="size-4 text-gray-500 dark:text-gray-400" aria-hidden="true" />
            )}
            PDF
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
