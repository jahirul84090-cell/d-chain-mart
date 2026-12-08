"use client";

import { createContext, useContext, useEffect, useState } from "react";

// Scoped to the admin dashboard on purpose: the `dark` class goes on a div
// inside the admin shell, not on <html>, so toggling this never touches the
// storefront. The storefront's own colors are not built for a dark theme and
// were never asked to be, so this stays contained to the area that was.
const STORAGE_KEY = "dchinmart-admin-theme";

const ThemeContext = createContext({ theme: "light", toggle: () => {} });

export function useAdminTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }) {
  // Starts "light" on the server and on first paint, then reads the saved
  // choice once mounted. A brief light flash for a returning dark-mode admin
  // is an acceptable trade here — this is a staff tool behind a login, not a
  // public page where that first impression matters.
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") setTheme(saved);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  const toggle = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      {/* text-foreground re-anchors color inheritance at this node: body's
          color was already resolved against the light --foreground before
          this div redefines the variable, so anything here with no explicit
          text-* class (bare <label>/<p> from shadcn primitives) would
          otherwise keep inheriting the light-mode color straight through.
          The id is also where getPortalContainer() points Radix portals
          (dialogs, dropdowns, selects...) so they render inside this scope
          instead of document.body, where they'd miss the `.dark` class. */}
      <div id="admin-theme-root" className={theme === "dark" ? "dark text-foreground" : undefined}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
