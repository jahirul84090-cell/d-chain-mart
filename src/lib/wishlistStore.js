import { create } from "zustand";
import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";

const withStockStatus = (product) => ({
  ...product,
  isOutOfStock: (product?.stockAmount ?? 0) <= 0,
});

const useWishlistStore = create((set, get) => ({
  wishlist: [],
  isLoading: true,
  // Reserved for failures that make the page unusable (the initial fetch).
  // Per-item failures are reported with a toast instead — writing them here
  // replaced the entire page with an error screen for three seconds.
  error: null,
  initialized: false,
  isAddingAllToCart: false,

  setIsAddingAllToCart: (val) => set({ isAddingAllToCart: val }),

  fetchWishlist: async () => {
    set({ isLoading: true, error: null });
    try {
      const response = await fetch("/api/wishlist", {
        credentials: "include",
        cache: "no-store",
      });

      if (response.status === 401) {
        set({
          wishlist: [],
          isLoading: false,
          initialized: true,
          error: null,
          unauthenticated: true,
        });
        return;
      }

      if (!response.ok) throw new Error("Failed to fetch wishlist.");

      const data = await response.json();

      set({
        wishlist: (data.products || []).map(withStockStatus),
        isLoading: false,
        initialized: true,
        unauthenticated: false,
      });
    } catch (error) {
      console.error("Error fetching wishlist:", error);
      set({ error: error.message, isLoading: false, initialized: true });
    }
  },

  /**
   * Adds or removes a single product.
   *
   * Rollback restores only the affected product. The previous version
   * snapshotted the whole array and restored that, so a second toggle made
   * while the first was in flight was silently discarded.
   */
  toggleWishlist: async (product, isCurrentlyInWishlist) => {
    const action = isCurrentlyInWishlist ? "remove" : "add";
    const method = isCurrentlyInWishlist ? "DELETE" : "PATCH";
    const entry = withStockStatus(product);

    set((state) => ({
      wishlist: isCurrentlyInWishlist
        ? state.wishlist.filter((item) => item.id !== product.id)
        : state.wishlist.some((item) => item.id === product.id)
          ? state.wishlist
          : [...state.wishlist, entry],
    }));

    try {
      const response = await fetch("/api/wishlist", {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ productId: product.id }),
      });

      if (!response.ok) {
        throw new Error(`Failed to ${action} product from wishlist.`);
      }

      return { success: true };
    } catch (error) {
      console.error(`Error with ${action} operation:`, error);

      set((state) => ({
        wishlist: isCurrentlyInWishlist
          ? state.wishlist.some((item) => item.id === product.id)
            ? state.wishlist
            : [...state.wishlist, entry]
          : state.wishlist.filter((item) => item.id !== product.id),
      }));

      toast.error(error.message);
      return { success: false, error: error.message };
    }
  },

  /** Removes several products in one pass, keeping any that fail. */
  removeMany: async (products) => {
    const results = await Promise.all(
      products.map((product) => get().toggleWishlist(product, true))
    );
    return results.filter((result) => result.success).length;
  },

  clearWishlist: async () => {
    const previous = get().wishlist;
    set({ wishlist: [] });

    try {
      const response = await fetch("/api/wishlist", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        // An empty body tells the endpoint to clear everything.
        body: JSON.stringify({}),
      });

      if (!response.ok) throw new Error("Failed to clear wishlist.");

      toast.success("Wishlist cleared.");
      return { success: true };
    } catch (error) {
      console.error("Error clearing wishlist:", error);
      set({ wishlist: previous });
      toast.error(error.message);
      return { success: false, error: error.message };
    }
  },
}));

// Module scope for the same reason as the cart: the mobile nav renders five
// consumers of this hook, and it previously lived in Header.jsx — which its
// own children imported from, a circular dependency.
let wishlistInitAttempted = false;

export function useWishlistWithSession() {
  const { status } = useSession();
  const store = useWishlistStore();
  const fetchWishlist = useWishlistStore((state) => state.fetchWishlist);

  useEffect(() => {
    if (status === "authenticated" && !wishlistInitAttempted) {
      wishlistInitAttempted = true;
      fetchWishlist();
      return;
    }

    // Clear on sign-out; the badge used to keep showing the previous
    // account's count.
    if (status === "unauthenticated" && wishlistInitAttempted) {
      wishlistInitAttempted = false;
      useWishlistStore.setState({ wishlist: [], initialized: false });
    }
  }, [status, fetchWishlist]);

  return store;
}

export default useWishlistStore;
