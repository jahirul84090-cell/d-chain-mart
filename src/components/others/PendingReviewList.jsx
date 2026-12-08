"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { MessageSquare } from "lucide-react";
import { useSession } from "next-auth/react";

const PendingReviewsList = () => {
  const API_ENDPOINT = "/api/reviews/pending?limit=5";

  const { status } = useSession();
  const [pendingProducts, setPendingProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (status === "loading") return;

    if (status !== "authenticated") {
      setLoading(false);
      return;
    }

    const fetchPendingReviews = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(API_ENDPOINT);
        const data = await response.json();

        if (response.ok) {
          setPendingProducts(data.products);
        } else {
          setError(data.error || "Failed to load pending reviews.");
        }
      } catch (e) {
        setError("An unexpected error occurred while fetching data.");
      } finally {
        setLoading(false);
      }
    };
    fetchPendingReviews();
  }, [status]);

  const pendingCount = pendingProducts.length;

  if (loading) {
    return (
      <div className="w-full animate-pulse rounded-xl border border-border p-5">
        <div className="mb-4 h-5 w-2/3 rounded bg-muted"></div>
        <div className="space-y-2">
          <div className="h-4 rounded bg-muted"></div>
          <div className="h-4 w-5/6 rounded bg-muted"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full rounded-xl border border-border p-5">
        <p className="text-sm font-medium text-destructive">Could not load your reviews</p>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="w-full rounded-xl border border-border p-5">
        <p className="text-sm font-medium">Log in to see your reviews</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Products waiting for your review appear here once you are signed in
        </p>
      </div>
    );
  }

  return (
    <div className="w-full rounded-xl border border-border p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <MessageSquare className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-base font-medium">Reviews pending</h3>
        </div>

        <span className="shrink-0 text-2xl font-medium leading-none tabular-nums">
          {pendingCount}
        </span>
      </div>

      <p className="border-b border-border pb-4 text-sm text-muted-foreground">
        {pendingCount > 0
          ? `${pendingCount} ${pendingCount === 1 ? "product is" : "products are"} waiting for your review`
          : "Nothing waiting for a review right now"}
      </p>

      {pendingCount > 0 && (
        <div className="mt-4 space-y-3">
          <h4 className="text-[13px] font-medium">Products</h4>
          {pendingProducts.map((product) => (
            <div
              key={product.id}
              className="flex items-center justify-between gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative size-10 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                  <Image
                    src={product.imageUrl || "/placeholder.png"}
                    alt={product.name || "Product"}
                    fill
                    className="object-contain p-1"
                    sizes="40px"
                  />
                </div>
                <span className="min-w-0 truncate text-sm font-medium">
                  {product.name}
                </span>
              </div>

              <Link
                className="shrink-0 text-[13px] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                href={`/${product?.slug}`}
              >
                Review
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PendingReviewsList;
