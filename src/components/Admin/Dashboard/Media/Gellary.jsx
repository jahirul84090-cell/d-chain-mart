"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "react-toastify";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  ImageOff,
  RefreshCw,
  WifiOff,
} from "lucide-react";

const ITEMS_PER_PAGE = 20;

function GallerySkeleton({ count }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
        <Skeleton key={index} className="aspect-square w-full rounded-xl" />
      ))}
    </div>
  );
}

function PageBtn({ onClick, disabled, label, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-sm transition-all hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export default function GalleryPage() {
  const [images, setImages] = useState([]);
  const [totalImages, setTotalImages] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const totalPages = Math.max(Math.ceil(totalImages / ITEMS_PER_PAGE), 1);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchImages() {
      setIsLoading(true);
      setLoadError(null);

      try {
        const res = await fetch(
          `/api/upload?page=${page}&limit=${ITEMS_PER_PAGE}`,
          { signal: controller.signal }
        );

        // The response status was never checked. An unauthorised or expired
        // session answers with a JSON error object, so `data.images` came back
        // undefined and the `images.length` below threw — the page went blank
        // with no indication why.
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }

        const data = await res.json();

        setImages(Array.isArray(data.images) ? data.images : []);
        setTotalImages(Number(data.total) || 0);
      } catch (error) {
        if (error.name === "AbortError") return;
        console.error("Failed to fetch images:", error);
        setLoadError(error.message || "Something went wrong.");
        setImages([]);
        setTotalImages(0);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    fetchImages();
    return () => controller.abort();
  }, [page, reloadToken]);

  // Deleting enough images to shrink the library can leave the viewer parked on
  // a page that no longer exists.
  useEffect(() => {
    if (!isLoading && page > totalPages) setPage(totalPages);
  }, [isLoading, page, totalPages]);

  const handleCopy = useCallback(async (image) => {
    // `Media.url` is the column; this used to read `image.imageUrl`, which does
    // not exist — so the clipboard received the string "undefined" while the
    // toast reported success. Copying a URL is the only thing this page is for.
    const url = image?.url;

    if (!url) {
      toast.error("That image has no URL recorded.");
      return;
    }

    try {
      // `navigator.clipboard` is unavailable outside a secure context, which
      // includes plain-HTTP access over a LAN address.
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error("Clipboard unavailable");
      }

      setCopiedId(image.id);
      toast.success("Image URL copied.");
      setTimeout(
        () => setCopiedId((current) => (current === image.id ? null : current)),
        1500
      );
    } catch (error) {
      console.error("Failed to copy URL:", error);
      toast.error(
        "Could not copy automatically. The URL is shown under the image."
      );
    }
  }, []);

  const pageNumbers = useMemo(() => {
    const windowSize = 7;
    if (totalPages <= windowSize) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const pages = new Set([1, totalPages, page]);
    pages.add(Math.max(1, page - 1));
    pages.add(Math.min(totalPages, page + 1));

    const sorted = [...pages].sort((a, b) => a - b);
    const withGaps = [];

    sorted.forEach((value, index) => {
      if (index > 0 && value - sorted[index - 1] > 1) withGaps.push("gap");
      withGaps.push(value);
    });

    return withGaps;
  }, [page, totalPages]);

  const rangeStart = totalImages === 0 ? 0 : (page - 1) * ITEMS_PER_PAGE + 1;
  const rangeEnd = Math.min(page * ITEMS_PER_PAGE, totalImages);

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Image Gallery
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isLoading
                ? "Loading images…"
                : `${totalImages.toLocaleString("en-BD")} ${
                    totalImages === 1 ? "image" : "images"
                  } · click one to copy its URL`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        {loadError ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card px-6 py-20 text-center shadow-sm">
            <WifiOff className="h-12 w-12 text-red-500/60" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                Could not load the gallery
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                {loadError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReloadToken((token) => token + 1)}
              className="mt-1 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-indigo-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        ) : isLoading ? (
          <GallerySkeleton count={ITEMS_PER_PAGE} />
        ) : images.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card px-6 py-20 text-center shadow-sm">
            <ImageOff className="h-12 w-12 text-muted-foreground/40" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                No images yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Uploaded images appear here.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {images.map((image) => (
              <Card
                key={image.id}
                className="group overflow-hidden border-border bg-card p-0 transition-shadow hover:shadow-lg"
              >
                <CardContent className="relative p-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(image)}
                    aria-label={`Copy URL for ${image.title || "image"}`}
                    className="relative block aspect-square w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Image
                      src={image.url}
                      // `altText` is nullable; passing undefined to next/image
                      // is invalid. An empty string marks it decorative.
                      alt={image.altText || image.title || ""}
                      width={500}
                      height={500}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-slate-900/0 opacity-0 transition-all group-hover:bg-slate-900/50 group-hover:opacity-100">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-900">
                        {copiedId === image.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy URL
                          </>
                        )}
                      </span>
                    </span>
                  </button>

                  {/* Shown so the URL is still recoverable by hand when the
                      clipboard API is unavailable. */}
                  <p className="truncate border-t border-border px-2 py-1.5 font-mono text-[10px] text-muted-foreground">
                    {image.url}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {!loadError && totalPages > 1 ? (
          <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-sm sm:flex-row">
            <p className="text-xs text-muted-foreground">
              Showing{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {rangeStart}–{rangeEnd}
              </span>{" "}
              of{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {totalImages.toLocaleString("en-BD")}
              </span>
            </p>

            {/* A library of 800 images used to render 40 page buttons. */}
            <div className="flex items-center gap-1.5">
              <PageBtn
                onClick={() => setPage(1)}
                disabled={page === 1 || isLoading}
                label="First page"
              >
                <ChevronsLeft className="h-3.5 w-3.5" />
              </PageBtn>
              <PageBtn
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1 || isLoading}
                label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </PageBtn>

              {pageNumbers.map((value, index) =>
                value === "gap" ? (
                  <span
                    key={`gap-${index}`}
                    aria-hidden="true"
                    className="px-1 text-xs text-muted-foreground"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPage(value)}
                    disabled={isLoading}
                    aria-current={value === page ? "page" : undefined}
                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold tabular-nums shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                      value === page
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {value}
                  </button>
                )
              )}

              <PageBtn
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || isLoading}
                label="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </PageBtn>
              <PageBtn
                onClick={() => setPage(totalPages)}
                disabled={page >= totalPages || isLoading}
                label="Last page"
              >
                <ChevronsRight className="h-3.5 w-3.5" />
              </PageBtn>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
