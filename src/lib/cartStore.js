import { create } from "zustand";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import { useEffect } from "react";

const QUANTITY_SYNC_DELAY_MS = 500;

export const cartItemKey = (productId, size, color) =>
  `${productId}-${size || "no-size"}-${color || "no-color"}`;

const toClientItem = (item) => ({
  id: cartItemKey(item.productId, item.selectedSize, item.selectedColor),
  productId: item.productId,
  name: item.product.name,
  price: item.product.price,
  quantity: item.quantity,
  stockAmount: item.product.stockAmount,
  selectedSize: item.selectedSize,
  selectedColor: item.selectedColor,
  image: item.product.mainImage,
  dbItemId: item.id,
  slug: item.product.slug,
});

// ─── Guest cart ──────────────────────────────────────────────────────────────
// Visitors who are not signed in keep their cart in this browser. Only the
// product id, variant and quantity are stored; names, prices and stock are
// always fetched fresh from the server. After sign-in the lines are moved
// into the customer's saved cart.
const GUEST_CART_KEY = "dcm_guest_cart_v1";

function readGuestLines() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(GUEST_CART_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // Storage blocked (private mode) or corrupted: start with an empty cart.
    return [];
  }
}

function writeGuestLines(lines) {
  try {
    if (lines.length) window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(lines));
    else window.localStorage.removeItem(GUEST_CART_KEY);
  } catch {
    // The cart still works for this visit; it just will not survive a reload.
  }
}

const toGuestLines = (items) =>
  items.map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    selectedSize: item.selectedSize || null,
    selectedColor: item.selectedColor || null,
  }));

// Asks the server what the given lines look like right now.
async function resolveGuestLines(lines) {
  const response = await fetch("/api/cart/guest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ lines }),
  });
  if (!response.ok) throw new Error(await readError(response, "Failed to load cart."));
  const data = await response.json();
  // For a guest the line key doubles as the item id used by the cart UI.
  return {
    items: (data.items || []).map((item) => ({ ...item, dbItemId: item.id })),
    notices: data.notices || [],
  };
}

async function readError(response, fallback) {
  try {
    const data = await response.json();
    return data?.error || fallback;
  } catch {
    return fallback;
  }
}

// One pending timer per cart line, so quick changes to different items
// never cancel each other's server update.
const pendingQuantityTimers = new Map();

// Shared in-flight cart request, so many components loading at once make one call.
let cartRequest = null;

// How long an add waits for the cart to load before going ahead anyway.
const CART_READY_TIMEOUT_MS = 3000;

const useCartStore = create((set, get) => {
  // Which cart to write to is only known once the session has resolved and
  // the first load has finished. An add that arrives before then would take
  // the signed-in path for a visitor who is not signed in and come back as
  // "Unauthorized", so it waits here instead.
  const waitForCart = async () => {
    const deadline = Date.now() + CART_READY_TIMEOUT_MS;
    while (!get().hasLoaded && Date.now() < deadline) {
      if (cartRequest) await cartRequest.catch(() => {});
      else await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  const syncQuantity = async (dbItemId, newQuantity, clientItemId, previousQuantity) => {
    try {
      const response = await fetch("/api/cart", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ itemId: dbItemId, quantity: newQuantity }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to update quantity."));
      }
      set({
        cartItems: get().cartItems.map((item) =>
          item.id === clientItemId ? { ...item, isUpdating: false } : item
        ),
      });
    } catch (error) {
      // Roll back to the last quantity the server accepted.
      set({
        cartItems: get().cartItems.map((item) =>
          item.id === clientItemId
            ? { ...item, quantity: previousQuantity, isUpdating: false }
            : item
        ),
      });
      toast.error(error.message);
    } finally {
      get().updateTotals();
    }
  };

  return {
    // "user" = saved cart of a signed-in customer, "guest" = browser cart.
    mode: null,
    cartId: null,
    cartItems: [],
    totalItems: 0,
    totalPrice: 0,
    isInitializing: false,
    hasLoaded: false,

    updateTotals: () => {
      const { cartItems } = get();
      set({
        totalItems: cartItems.reduce((sum, item) => sum + item.quantity, 0),
        totalPrice: cartItems.reduce((sum, item) => sum + item.quantity * item.price, 0),
      });
    },

    initializeCart: async () => {
      if (cartRequest) return cartRequest;
      cartRequest = (async () => {
      set({ isInitializing: true, mode: "user" });
      try {
        // Anything added before signing in is moved into the saved cart first.
        const guestLines = readGuestLines();
        if (guestLines.length) {
          const merge = await fetch("/api/cart/merge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({ lines: guestLines }),
          });
          // Keep the browser copy if the merge failed, so nothing is lost.
          if (merge.ok) {
            writeGuestLines([]);
            const result = await merge.json().catch(() => ({}));
            (result.notices || []).forEach((notice) => toast.info(notice));
          }
        }

        const response = await fetch("/api/cart", { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`Failed to fetch cart: ${response.statusText}`);
        }
        const cart = await response.json();
        set({ cartId: cart.id, cartItems: cart.items.map(toClientItem) });
        get().updateTotals();
      } catch (error) {
        console.error("Error initializing cart:", error);
        set({ cartId: null, cartItems: [], totalItems: 0, totalPrice: 0 });
      } finally {
        set({ isInitializing: false, hasLoaded: true });
        cartRequest = null;
      }
      })();
      return cartRequest;
    },

    // Loads the browser cart of a visitor who is not signed in.
    initializeGuestCart: async () => {
      if (cartRequest) return cartRequest;
      cartRequest = (async () => {
        set({ isInitializing: true, mode: "guest", cartId: null });
        try {
          const lines = readGuestLines();
          const { items, notices } = lines.length
            ? await resolveGuestLines(lines)
            : { items: [], notices: [] };
          set({ cartItems: items });
          writeGuestLines(toGuestLines(items));
          notices.forEach((notice) => toast.info(notice));
          get().updateTotals();
        } catch (error) {
          console.error("Error loading guest cart:", error);
          set({ cartItems: [], totalItems: 0, totalPrice: 0 });
        } finally {
          set({ isInitializing: false, hasLoaded: true });
          cartRequest = null;
        }
      })();
      return cartRequest;
    },

    /**
     * Adds a product variant to the cart. Stock, availability and the chosen
     * size/colour are validated by the server. Returns true on success.
     */
    addToCart: async (productId, quantity, selectedSize, selectedColor, { silent = false } = {}) => {
      await waitForCart();
      const key = cartItemKey(productId, selectedSize, selectedColor);
      const existing = get().cartItems.find((item) => item.id === key);

      if (get().mode === "guest") {
        try {
          const lines = [
            ...toGuestLines(get().cartItems),
            { productId, quantity, selectedSize: selectedSize || null, selectedColor: selectedColor || null },
          ];
          const { items, notices } = await resolveGuestLines(lines);
          const added = items.find((item) => item.id === key);
          const wanted = (existing?.quantity || 0) + quantity;

          set({ cartItems: items });
          writeGuestLines(toGuestLines(items));
          get().updateTotals();

          if (!added || added.quantity < wanted) {
            // Stock, availability or variant problem: the server says which.
            throw new Error(
              notices[0] ||
                (added ? `Only ${added.stockAmount} available in stock.` : "This product is no longer available.")
            );
          }
          if (!silent) toast.success(existing ? "Cart updated." : "Added to cart!");
          return true;
        } catch (error) {
          if (!silent) toast.error(error.message);
          return false;
        }
      }

      try {
        const response = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            productId,
            quantity,
            selectedSize: selectedSize || null,
            selectedColor: selectedColor || null,
          }),
        });
        if (!response.ok) {
          throw new Error(await readError(response, "Failed to add to cart."));
        }
        await get().initializeCart();
        if (!silent) {
          toast.success(existing ? "Cart updated." : "Added to cart!");
        }
        return true;
      } catch (error) {
        if (!silent) toast.error(error.message);
        return false;
      }
    },

    updateCartItemQuantity: (dbItemId, newQuantity, clientItemId) => {
      const item = get().cartItems.find((i) => i.id === clientItemId);
      if (!item) return;

      if (newQuantity <= 0) {
        get().removeFromCart(dbItemId, clientItemId);
        return;
      }

      if (item.stockAmount != null && newQuantity > item.stockAmount) {
        toast.error(`Only ${item.stockAmount} available in stock.`);
        return;
      }

      // Remember the last confirmed quantity for rollback.
      const previousQuantity = item.isUpdating ? item.previousQuantity : item.quantity;

      set({
        cartItems: get().cartItems.map((i) =>
          i.id === clientItemId
            ? { ...i, quantity: newQuantity, isUpdating: true, previousQuantity }
            : i
        ),
      });
      get().updateTotals();

      if (get().mode === "guest") {
        // Nothing to sync: the browser copy is the cart.
        set({
          cartItems: get().cartItems.map((i) =>
            i.id === clientItemId ? { ...i, isUpdating: false } : i
          ),
        });
        writeGuestLines(toGuestLines(get().cartItems));
        return;
      }

      clearTimeout(pendingQuantityTimers.get(clientItemId));
      pendingQuantityTimers.set(
        clientItemId,
        setTimeout(() => {
          pendingQuantityTimers.delete(clientItemId);
          syncQuantity(dbItemId, newQuantity, clientItemId, previousQuantity);
        }, QUANTITY_SYNC_DELAY_MS)
      );
    },

    removeFromCart: async (dbItemId, clientItemId) => {
      const previousItems = get().cartItems;
      if (!previousItems.some((item) => item.id === clientItemId)) return;

      clearTimeout(pendingQuantityTimers.get(clientItemId));
      pendingQuantityTimers.delete(clientItemId);

      set({ cartItems: previousItems.filter((item) => item.id !== clientItemId) });
      get().updateTotals();

      if (get().mode === "guest") {
        writeGuestLines(toGuestLines(get().cartItems));
        toast.success("Item removed from cart.");
        return;
      }

      try {
        const response = await fetch("/api/cart", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ itemId: dbItemId }),
        });
        if (!response.ok) {
          throw new Error(await readError(response, "Failed to remove item."));
        }
        toast.success("Item removed from cart.");
      } catch (error) {
        set({ cartItems: previousItems });
        get().updateTotals();
        toast.error(error.message);
      }
    },

    clearCart: async () => {
      const previous = get();
      set({ cartItems: [], totalItems: 0, totalPrice: 0 });
      if (previous.mode === "guest") {
        writeGuestLines([]);
        toast.success("Cart cleared.");
        return;
      }
      try {
        const response = await fetch("/api/cart", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({}),
        });
        if (!response.ok) {
          throw new Error(await readError(response, "Failed to clear cart."));
        }
        toast.success("Cart cleared.");
      } catch (error) {
        set({
          cartItems: previous.cartItems,
          totalItems: previous.totalItems,
          totalPrice: previous.totalPrice,
        });
        toast.error(error.message);
      }
    },

    // Local reset after an order: the server already emptied the cart.
    resetCart: () => {
      pendingQuantityTimers.forEach((t) => clearTimeout(t));
      pendingQuantityTimers.clear();
      set({ cartItems: [], totalItems: 0, totalPrice: 0 });
    },

    // Forget everything (e.g. on sign-out) so the next user loads fresh.
    resetSession: () => {
      pendingQuantityTimers.forEach((t) => clearTimeout(t));
      pendingQuantityTimers.clear();
      set({ mode: null, cartId: null, cartItems: [], totalItems: 0, totalPrice: 0, hasLoaded: false });
    },
  };
});

export function useCartWithSession() {
  const { status } = useSession();
  const store = useCartStore();
  const { mode, isInitializing, initializeCart, initializeGuestCart, resetSession } = store;

  // Signed in → the saved cart (after moving in anything added as a guest).
  // Signed out → the browser cart. Switching account state reloads the right
  // one, so one person's cart is never shown to another.
  useEffect(() => {
    if (status === "loading") return;
    const wanted = status === "authenticated" ? "user" : "guest";
    // Many components use this hook at once; read the live store so only the
    // first of them switches the cart and the rest see it already done.
    const live = useCartStore.getState();
    if (live.isInitializing || live.mode === wanted) return;
    if (live.mode) resetSession();
    if (wanted === "user") initializeCart();
    else initializeGuestCart();
  }, [status, mode, isInitializing, initializeCart, initializeGuestCart, resetSession]);

  return { ...store, isGuest: mode === "guest" };
}

export default useCartStore;
