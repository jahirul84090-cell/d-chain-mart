// components/ReviewForm.jsx
"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { toast } from "react-toastify";
import { Star, Plus, X, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const TITLE_MAX = 100;

// What each score means, shown next to the stars while picking.
const RATING_WORDS = ["Poor", "Fair", "Good", "Very good", "Excellent"];

const ReviewForm = ({ productId, userId }) => {
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    setValue,
    watch,
  } = useForm({
    defaultValues: {
      title: "",
      reviewText: "",
      rating: 0,
    },
  });
  const [uploadedImages, setUploadedImages] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [canReview, setCanReview] = useState(null);
  // The star the pointer sits on, so the row previews the score before the click.
  const [hoverRating, setHoverRating] = useState(0);
  const fileInputRef = useRef(null);
  const rating = Number(watch("rating")) || 0;
  const title = watch("title") || "";
  const shownRating = hoverRating || rating;

  // Check review eligibility
  useEffect(() => {
    const checkReviewEligibility = async () => {
      if (!userId) {
        setCanReview({
          eligible: false,
          message: "Log in to write a review",
          needsLogin: true,
        });
        return;
      }
      try {
        const response = await fetch(
          `/api/reviews/eligibility?productId=${productId}&userId=${userId}`
        );
        const data = await response.json();
        if (!response.ok)
          throw new Error(
            data.error || "Could not check whether you can review this"
          );
        setCanReview(data);
      } catch (error) {
        setCanReview({ eligible: false, message: error.message });
        toast.error(error.message, { toastId: "eligibility-error" });
      }
    };
    checkReviewEligibility();
  }, [productId, userId]);

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    const validTypes = ["image/jpeg", "image/png", "image/jpg"];

    if (files.length + uploadedImages.length > MAX_IMAGES) {
      toast.error(`Up to ${MAX_IMAGES} photos`, { toastId: "image-count" });
      return;
    }

    for (const file of files) {
      if (!validTypes.includes(file.type)) {
        toast.error(`${file.name} is not a JPG or PNG`, {
          toastId: "image-type",
        });
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error(`${file.name} is over 10 MB`, { toastId: "image-size" });
        return;
      }
    }

    const newImages = files.slice(0, MAX_IMAGES - uploadedImages.length);
    newImages.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadedImages((prev) => [
          ...prev,
          { file, preview: reader.result, uploading: false },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeImage = (index) => {
    setUploadedImages(uploadedImages.filter((_, i) => i !== index));
  };

  // Arrow keys move through the stars, so the rating works without a mouse.
  const handleStarKeyDown = (e) => {
    const back = e.key === "ArrowLeft" || e.key === "ArrowDown";
    const forward = e.key === "ArrowRight" || e.key === "ArrowUp";
    if (!back && !forward) return;
    e.preventDefault();
    const next = Math.min(5, Math.max(1, rating + (forward ? 1 : -1)));
    setValue("rating", next, { shouldValidate: true });
    e.currentTarget.parentElement
      ?.querySelector(`[data-star="${next}"]`)
      ?.focus();
  };

  const onSubmit = async (data) => {
    if (!canReview.eligible) {
      toast.error(canReview.message, { toastId: "review-ineligible" });
      return;
    }
    if (!data.reviewText.trim() && uploadedImages.length === 0) {
      toast.error("Add a few words or a photo", { toastId: "form-error" });
      return;
    }

    setIsSubmitting(true);
    setUploadedImages((prev) =>
      prev.map((img) => ({ ...img, uploading: true }))
    );

    const formData = new FormData();
    formData.append("reviewText", data.reviewText.trim());
    formData.append("title", data.title.trim());
    formData.append("rating", data.rating);
    formData.append("productId", productId);
    formData.append("userId", userId);
    uploadedImages.forEach((image) => {
      formData.append("images", image.file);
    });

    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        body: formData,
      });

      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not post your review");

      reset();
      setUploadedImages([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success("Review posted", { toastId: "submit-success" });
      setCanReview({
        eligible: false,
        message: "You have already reviewed this product",
      });
    } catch (error) {
      console.error("Submission error:", error);
      const message = error.message.includes("Network")
        ? "Network error, check your connection"
        : error.message || "Could not post your review";
      toast.error(message, { toastId: "submit-error" });
    } finally {
      setIsSubmitting(false);
      setUploadedImages((prev) =>
        prev.map((img) => ({ ...img, uploading: false }))
      );
    }
  };

  /* ── Checking eligibility ── */
  if (canReview === null) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-border p-5">
        <div className="h-4 w-28 animate-pulse rounded bg-muted" />
        <div className="mt-6 h-6 w-44 animate-pulse rounded bg-muted" />
        <div className="mt-6 h-9 w-full animate-pulse rounded-md bg-muted" />
        <div className="mt-6 h-24 w-full animate-pulse rounded-md bg-muted" />
      </div>
    );
  }

  /* ── Not eligible ── */
  if (!canReview.eligible) {
    return (
      <div className="mx-auto flex max-w-2xl items-start gap-3 rounded-xl border border-border p-5">
        <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-sm text-foreground">{canReview.message}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Reviews come from buyers who paid for this item and had it delivered
          </p>
          {canReview.needsLogin && (
            <Link
              href="/auth/login"
              className="mt-3 inline-flex text-sm font-medium text-primary underline-offset-4 transition-colors hover:underline"
            >
              Log in
            </Link>
          )}
        </div>
      </div>
    );
  }

  /* ── The form ── */
  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-border p-5">
      <h3 className="text-sm font-medium text-foreground">Write a review</h3>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-6">
        {/* Rating */}
        <div>
          <span className="block text-sm font-medium text-foreground">
            Your rating
          </span>
          <div
            className="mt-2 flex items-center gap-2"
            role="radiogroup"
            aria-label="Your rating"
          >
            <div className="-ml-1.5 flex items-center">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  data-star={star}
                  role="radio"
                  aria-checked={rating === star}
                  aria-label={`${star} ${star === 1 ? "star" : "stars"}, ${
                    RATING_WORDS[star - 1]
                  }`}
                  tabIndex={rating === star || (!rating && star === 1) ? 0 : -1}
                  disabled={isSubmitting}
                  onClick={() =>
                    setValue("rating", star, { shouldValidate: true })
                  }
                  onKeyDown={handleStarKeyDown}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  onFocus={() => setHoverRating(star)}
                  onBlur={() => setHoverRating(0)}
                  className="flex size-9 items-center justify-center rounded-md outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed"
                >
                  <Star
                    className={`size-6 transition-colors ${
                      star <= shownRating
                        ? "fill-rating text-rating"
                        : "fill-muted text-muted-foreground/45"
                    }`}
                  />
                </button>
              ))}
            </div>
            <span className="text-sm text-muted-foreground">
              {shownRating ? RATING_WORDS[shownRating - 1] : "Pick a rating"}
            </span>
          </div>
          <input
            type="hidden"
            {...register("rating", {
              required: "Pick a rating to post",
              min: { value: 1, message: "Pick a rating to post" },
              max: 5,
            })}
          />
          {errors.rating && (
            <p className="mt-2 text-xs text-destructive">
              {errors.rating.message}
            </p>
          )}
        </div>

        {/* Title */}
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <label
              htmlFor="review-title"
              className="text-sm font-medium text-foreground"
            >
              Title
            </label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {title.length}/{TITLE_MAX}
            </span>
          </div>
          <input
            id="review-title"
            type="text"
            maxLength={TITLE_MAX}
            className={`mt-2 block h-9 w-full rounded-md border bg-transparent px-3 text-sm outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 ${
              errors.title
                ? "border-destructive"
                : "border-input focus-visible:border-ring"
            }`}
            placeholder="Sums it up in a few words"
            {...register("title", {
              maxLength: {
                value: TITLE_MAX,
                message: `Keep the title under ${TITLE_MAX} characters`,
              },
            })}
            disabled={isSubmitting}
            aria-describedby={errors.title ? "title-error" : undefined}
          />
          {errors.title && (
            <p id="title-error" className="mt-2 text-xs text-destructive">
              {errors.title.message}
            </p>
          )}
        </div>

        {/* Review text */}
        <div>
          <label
            htmlFor="review-text"
            className="text-sm font-medium text-foreground"
          >
            Your review
          </label>
          <textarea
            id="review-text"
            rows="5"
            className="mt-2 block w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            placeholder="Condition it arrived in, how it runs day to day, what you would tell the next buyer"
            {...register("reviewText")}
            disabled={isSubmitting}
          />
        </div>

        {/* Photos */}
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium text-foreground">Photos</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {uploadedImages.length}/{MAX_IMAGES}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {uploadedImages.map((image, index) => (
              <div
                key={index}
                className="relative size-20 overflow-hidden rounded-md border border-border"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.preview}
                  alt={`Photo ${index + 1}`}
                  className={`size-full object-cover ${
                    image.uploading ? "opacity-40" : ""
                  }`}
                />
                {image.uploading ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label={`Remove photo ${index + 1}`}
                    className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-sm bg-foreground/70 text-background outline-none transition-colors hover:bg-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            ))}
            {uploadedImages.length < MAX_IMAGES && (
              <label
                htmlFor="image-upload"
                className="flex size-20 cursor-pointer items-center justify-center rounded-md border border-dashed border-border text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-within:ring-[3px] focus-within:ring-ring/50"
              >
                <Plus className="size-5" />
                <span className="sr-only">Add a photo</span>
                <input
                  id="image-upload"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/jpg"
                  className="sr-only"
                  onChange={handleImageChange}
                  disabled={isSubmitting}
                  ref={fileInputRef}
                />
              </label>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            JPG or PNG, up to 10 MB each
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={isSubmitting} aria-label="Post review">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {isSubmitting ? "Posting" : "Post review"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Your name and photo show with the review
          </span>
        </div>
      </form>
    </div>
  );
};

export default ReviewForm;
