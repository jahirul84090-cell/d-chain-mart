"use client";

import { useState } from "react";
import AdminPageHeader from "../AdminPageHeader";
import MediaUploader from "./ImageUpload";
import GalleryViewer from "./Gellary";

export default function Media() {
  // Bumped after a successful upload so the gallery below refetches and the
  // images you just added actually appear, instead of needing a page reload.
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Media library"
        description="Upload images and copy their links to use on products and categories"
      />

      <MediaUploader onUploaded={() => setRefreshKey((n) => n + 1)} />
      <GalleryViewer refreshKey={refreshKey} />
    </div>
  );
}
