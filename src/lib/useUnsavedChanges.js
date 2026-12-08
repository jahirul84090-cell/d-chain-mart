"use client";

import { useCallback, useEffect } from "react";

/**
 * Warns before losing unsaved form edits.
 *
 * The product forms hold a dozen or more fields, a rich-text description and an
 * image selection. Closing the tab, hitting reload or pressing Back discarded
 * all of it with no warning — on the edit form that is silent data loss on a
 * live product.
 *
 * `beforeunload` covers the browser-level exits (tab close, reload, typing a new
 * address). The App Router gives no supported hook for intercepting an
 * in-app route change, so deliberate in-app navigation is guarded at the source
 * by routing through `confirmLeave` instead.
 *
 * @param {boolean} isDirty Whether there are edits worth protecting.
 * @returns {{confirmLeave: (onLeave: () => void) => void}}
 */
export function useUnsavedChanges(isDirty) {
  useEffect(() => {
    if (!isDirty) return undefined;

    function handleBeforeUnload(event) {
      // The spec requires both to cover every engine; the browser shows its own
      // wording, not ours.
      event.preventDefault();
      event.returnValue = "";
      return "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  /**
   * Runs `onLeave` immediately when there is nothing to lose, and asks first
   * when there is. Wrap any in-app navigation that leaves the form in this.
   */
  const confirmLeave = useCallback(
    (onLeave) => {
      if (!isDirty) {
        onLeave();
        return;
      }

      const confirmed = window.confirm(
        "You have unsaved changes. Leave this page and discard them?"
      );
      if (confirmed) onLeave();
    },
    [isDirty]
  );

  return { confirmLeave };
}
