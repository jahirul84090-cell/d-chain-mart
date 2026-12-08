"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Check, Copy, ImageOff } from "lucide-react";
import { toast } from "react-toastify";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

const ITEMS_PER_PAGE = 20;

export default function GalleryViewer({ refreshKey = 0 }) {
  const [images, setImages] = useState([]);
  const [totalImages, setTotalImages] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  // The id of the tile whose URL was just copied, so the tick shows on that
  // one tile — copying a link is what this page is for, so it gets the
  // clearest feedback on the page.
  const [copiedId, setCopiedId] = useState(null);

  const totalPages = Math.ceil(totalImages / ITEMS_PER_PAGE);

  const fetchImages = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/upload?page=${page}&limit=${ITEMS_PER_PAGE}`);
      const data = await response.json();
      setImages(data.images || []);
      setTotalImages(data.total || 0);
    } catch (error) {
      console.error("Failed to fetch images:", error);
      toast.error("Could not load the gallery");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchImages();
  }, [fetchImages, refreshKey]);

  // A new upload lands on page 1, so go back there to actually see it.
  useEffect(() => {
    if (refreshKey > 0) setPage(1);
  }, [refreshKey]);

  const copyUrl = async (image) => {
    try {
      await navigator.clipboard.writeText(image.url);
      setCopiedId(image.id);
      setTimeout(() => setCopiedId((id) => (id === image.id ? null : id)), 2000);
    } catch {
      toast.error("Could not copy that link");
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-5 py-4 dark:border-gray-800">
        <div>
          <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Library</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Select an image to copy its link
          </p>
        </div>
        {!loading && totalImages > 0 && (
          <span className="shrink-0 text-sm text-gray-500 tabular-nums dark:text-gray-400">
            {totalImages} image{totalImages === 1 ? "" : "s"}
          </span>
        )}
      </div>

      <div className="p-5">
        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square w-full rounded-xl" />
            ))}
          </div>
        ) : images.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
            <ImageOff className="size-6 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              No images yet
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Upload one above to get started
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {images.map((image) => {
              const copied = copiedId === image.id;
              return (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => copyUrl(image)}
                  aria-label={`Copy link for ${image.altText || image.title || "image"}`}
                  className="group relative block aspect-square overflow-hidden rounded-xl border border-gray-200 bg-gray-50 transition-colors hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-gray-700 dark:bg-gray-800/60"
                >
                  <Image
                    src={image.url}
                    alt={image.altText || image.title || ""}
                    fill
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                    className="object-cover"
                  />

                  {/* The copy affordance only appears on hover/focus, so the
                      photos themselves stay the loudest thing in the grid. */}
                  <span
                    className={`absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gray-900/75 py-1.5 text-xs font-medium text-white transition-opacity ${
                      copied
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="size-3.5" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        Copy link
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <Pagination className="mt-6">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  onClick={() => page > 1 && setPage(page - 1)}
                  aria-disabled={page <= 1}
                  className={page <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                />
              </PaginationItem>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNumber) => (
                <PaginationItem key={pageNumber}>
                  <PaginationLink
                    onClick={() => setPage(pageNumber)}
                    isActive={page === pageNumber}
                    className="cursor-pointer tabular-nums"
                  >
                    {pageNumber}
                  </PaginationLink>
                </PaginationItem>
              ))}

              <PaginationItem>
                <PaginationNext
                  onClick={() => page < totalPages && setPage(page + 1)}
                  aria-disabled={page >= totalPages}
                  className={
                    page >= totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"
                  }
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
      </div>
    </section>
  );
}
