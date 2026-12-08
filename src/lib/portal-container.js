// Admin pages scope dark mode to a wrapper div (id="admin-theme-root") instead
// of <html>, so the storefront never inherits it. Radix portals (dropdowns,
// dialogs, popovers, selects...) render into document.body by default, which
// sits outside that wrapper, so the `.dark` variant never reaches them and
// they render light inside a dark admin page. Pointing the portal at the
// wrapper instead keeps them inside its scope. Outside the admin area the id
// doesn't exist, so this falls back to Radix's normal document.body behavior.
export function getPortalContainer() {
  if (typeof document === "undefined") return undefined;
  return document.getElementById("admin-theme-root") || undefined;
}
