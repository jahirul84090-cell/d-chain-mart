"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const MAX_FILES = 10;
const MAX_SIZE = 10 * 1024 * 1024;
const VALID_TYPES = ["image/jpeg", "image/png", "image/jpg"];

export default function ImageUpload({ onUploaded }) {
  const [selected, setSelected] = useState([]); // [{ file, preview }]
  const [error, setError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const inputRef = useRef(null);

  // Object URLs hold the file in memory until they're released.
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  useEffect(
    () => () => selectedRef.current.forEach((item) => URL.revokeObjectURL(item.preview)),
    []
  );

  const addFiles = (incoming) => {
    setError("");

    if (selected.length + incoming.length > MAX_FILES) {
      setError(`You can upload ${MAX_FILES} images at a time`);
      return;
    }

    const rejected = [];
    const accepted = incoming.filter((file) => {
      if (!VALID_TYPES.includes(file.type)) {
        rejected.push(`${file.name} is not a JPG or PNG`);
        return false;
      }
      if (file.size > MAX_SIZE) {
        rejected.push(`${file.name} is over 10MB`);
        return false;
      }
      return true;
    });

    if (rejected.length) setError(rejected.join(" · "));
    if (accepted.length) {
      setSelected((prev) => [
        ...prev,
        ...accepted.map((file) => ({ file, preview: URL.createObjectURL(file) })),
      ]);
    }
  };

  const removeAt = (index) => {
    setSelected((prev) => {
      URL.revokeObjectURL(prev[index].preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const upload = async () => {
    if (!selected.length) return;
    setIsUploading(true);
    setError("");

    const formData = new FormData();
    selected.forEach((item) => formData.append("files", item.file));

    try {
      const response = await fetch("/api/upload", { method: "POST", body: formData });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Could not upload those images");
      }
      selected.forEach((item) => URL.revokeObjectURL(item.preview));
      setSelected([]);
      onUploaded?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <div className="border-b border-gray-100 px-5 py-4 dark:border-gray-800">
        <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Upload</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          JPG or PNG, up to 10MB each, {MAX_FILES} at a time
        </p>
      </div>

      <div className="space-y-4 p-5">
        <label
          htmlFor="media-file-input"
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 px-6 py-10 text-center transition-colors hover:border-primary hover:bg-gray-50 focus-within:ring-2 focus-within:ring-primary/40 dark:border-gray-600 dark:hover:bg-gray-800/60"
        >
          <UploadCloud
            className="size-6 text-gray-400 dark:text-gray-500"
            aria-hidden="true"
          />
          <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
            Drop images here or <span className="text-primary">browse</span>
          </span>
          <input
            id="media-file-input"
            ref={inputRef}
            type="file"
            accept=".jpg,.jpeg,.png"
            multiple
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files ? Array.from(e.target.files) : []);
              e.target.value = "";
            }}
          />
        </label>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {selected.length > 0 && (
          <div className="space-y-4">
            <p className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
              {selected.length} selected
            </p>

            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8">
              {selected.map((item, index) => (
                <div
                  key={item.preview}
                  className="group relative aspect-square overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/60"
                >
                  <Image
                    src={item.preview}
                    alt=""
                    fill
                    unoptimized
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeAt(index)}
                    aria-label={`Remove ${item.file.name}`}
                    className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-md bg-gray-900/70 text-white opacity-0 transition-opacity hover:bg-gray-900 focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <Button onClick={upload} disabled={isUploading}>
                {isUploading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ImagePlus className="size-4" aria-hidden="true" />
                )}
                {isUploading
                  ? "Uploading"
                  : `Upload ${selected.length} image${selected.length > 1 ? "s" : ""}`}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  selected.forEach((item) => URL.revokeObjectURL(item.preview));
                  setSelected([]);
                  setError("");
                }}
                disabled={isUploading}
              >
                Clear
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
