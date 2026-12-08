import { create } from "zustand";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import { useEffect } from "react";

/**
 * Debounce keyed per cart line.
 *
 * The previous implementation shared one timer across the whole cart, so
 * editing item B within the window called `clearTimeout` on item A's pending
 * request. A's quantity was never persisted, and because `isUpdating` is only
 * cleared in that request's `finally`, A's controls stayed disabled behind a
 * spinner until the page was reloaded.
 */
function createKeyedDebounce(fn, delay) {
  const timers = new Map();

  const schedule = (key, ...args) => {
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        fn(...args);
      }, delay)
    );
  };

  schedule.cancel = (key) => {
    clearTimeout(timers.get(key));
    timers.delete(key);
  };

  return schedule;
}

/** A cart line is identified by product plus its chosen variation. */
const lineId = (productId, selectedSize, selectedColor) =>
  `${productId}-${selectedSize || "no-size"}-${selectedColor || "no-color"}`;

const totalsOf = (items) => ({
  totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
  totalPrice: items.reduce((sum, item) => sum + item.quantity * item.price, 0),
});

const toClientItem = (item) => ({
  id: lineId(item.productId, item.selectedSize, item.selectedColor),
  productId: item.productId,
  name: item.product.name,
  price: item.product.price,
  quantity: item.quantity,
  selectedSize: item.selectedSize,
  selectedColor: item.selectedColor,
  image: item.product.mainImage,
  dbItemId: item.id,
  slug: item.product.slug,
  isUpdating: false,
});

const EMPTY_CART = {
  cartId: null,
  cartItems: [],
  totalItems: 0,
  totalPrice: 0,
};

const useCartStore = create((set, get) => {
  /**
   * Quantity to restore if a pending update fails, captured once per line
   * when the first change is made.
   *
   * The old code stored `originalQuantity` on the item and overwrote it on
   * every click, so a rollback after several rapid changes restored an
   * intermediate value rather than the quantity the customer started from.
   */
  const revertTo = new Map();

  const applyItems = (updater) =>
    set((state) => {
      const cartItems = updater(state.cartItems);
      return { cartItems, ...totalsOf(cartItems) };
    });

  const patchLine = (clientItemId, patch) =>
    applyItems((items) =>
      items.map((item) =>
        item.id === clientItemId ? { ...item, ...patch } : item
      )
    );

  const pushQuantity = async (dbItemId, quantity, clientItemId) => {
    try {
      const response = await fetch("/api/cart", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ action: "update", itemId: dbItemId, quantity }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        // The server knows the live stock; clamp to what it reports rather
        // than throwing the customer back to an arbitrary earlier number.
        const fallback =
          payload.code === "INSUFFICIENT_STOCK" &&
          Number.isInteger(payload.available)
            ? Math.max(payload.available, 0)
            : revertTo.get(clientItemId);

        if (fallback === 0) {
          applyItems((items) =>
            items.filter((item) => item.id !== clientItemId)
          );
        } else if (fallback !== undefined) {
          patchLine(clientItemId, { quantity: fallback });
        }

        throw new Error(payload.error || "Failed to update item quantity");
      }

      revertTo.delete(clientItemId);
    } catch (error) {
      console.error("Error updating cart item quantity:", error);
      toast.error(error.message);
    } finally {
      // Always clears, even when this line's request was the one that failed.
      patchLine(clientItemId, { isUpdating: false });
    }
  };

  const debouncedPushQuantity = createKeyedDebounce(pushQuantity, 500);

  return {
    ...EMPTY_CART,

    // Distinguishes "no items" from "not loaded yet" — checkout renders an
    // empty-cart state and must not show it before the cart has arrived.
    initialized: false,

    initializeCart: async () => {
      try {
        const response = await fetch("/api/cart", {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(`Failed to fetch cart: ${response.statusText}`);
        }

        const cart = await response.json();
        const cartItems = (cart.items || []).map(toClientItem);

        set({
          cartId: cart.id,
          cartItems,
          ...totalsOf(cartItems),
          initialized: true,
        });
      } catch (error) {
        console.error("Error initializing cart:", error);
        set({ ...EMPTY_CART, initialized: true });
      }
    },

    resetCart: () => {
      revertTo.clear();
      set({ ...EMPTY_CART, initialized: false });
    },

    /**
     * @param productMeta optional { name, price, image, slug } so the
     *   optimistic row can show the real product instead of a placeholder.
     * @returns { success, error } — this never throws, so callers that need
     *   to know whether the item actually landed must read the result.
     *   The wishlist relied on a throw that never came and removed items
     *   from the wishlist even when the add had failed.
     */
    addToCart: async (
      productId,
      quantity,
      selectedSize,
      selectedColor,
      productMeta
    ) => {
      const qty = Number(quantity) || 0;
      if (!productId || qty < 1) {
        return { success: false, error: "Invalid product or quantity" };
      }

      const id = lineId(productId, selectedSize, selectedColor);

      // Read and write in the same tick. The old code snapshotted the array,
      // awaited a stock request, then spread the now-stale snapshot — so two
      // quick adds of different products lost one of them.
      const before = get().cartItems.find((item) => item.id === id);

      applyItems((items) =>
        before
          ? items.map((item) =>
              item.id === id
                ? { ...item, quantity: item.quantity + qty, isUpdating: true }
                : item
            )
          : [
              ...items,
              {
                id,
                dbItemId: null,
                productId,
                // The real price, so the header total moves to its predicted
                // value instead of dipping and correcting. The old placeholder
                // used price 0 and the name "Loading...".
                name: productMeta?.name ?? "Adding…",
                price: Number(productMeta?.price) || 0,
                image: productMeta?.image ?? null,
                slug: productMeta?.slug ?? null,
                quantity: qty,
                selectedSize: selectedSize ?? null,
                selectedColor: selectedColor ?? null,
                isUpdating: true,
              },
            ]
      );

      try {
        const response = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify({
            action: "add",
            productId,
            quantity: qty,
            selectedSize,
            selectedColor,
          }),
        });

        const payload = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(payload.error || "Failed to add to cart");
        }

        // Reconcile this one line from the response. Refetching the entire
        // cart after every add was a third round trip for data we already had.
        if (payload.cartId) set({ cartId: payload.cartId });

        patchLine(id, {
          dbItemId: payload.id ?? null,
          quantity: payload.quantity ?? qty,
          name: payload.product?.name ?? productMeta?.name ?? "Item",
          price: payload.product?.price ?? (Number(productMeta?.price) || 0),
          image: payload.product?.mainImage ?? productMeta?.image ?? null,
          slug: payload.product?.slug ?? productMeta?.slug ?? null,
          isUpdating: false,
        });

        toast.success("Item added to cart!");
        return { success: true };
      } catch (error) {
        console.error("Error adding to cart:", error);

        // Undo only this line. Restoring a whole-array snapshot also discarded
        // anything added while this request was in flight.
        if (before) {
          patchLine(id, { quantity: before.quantity, isUpdating: false });
        } else {
          applyItems((items) => items.filter((item) => item.id !== id));
        }

        toast.error(error.message);
        return { success: false, error: error.message };
      }
    },

    updateCartItemQuantity: (dbItemId, newQuantity, clientItemId) => {
      const current = get().cartItems.find((item) => item.id === clientItemId);
      if (!current) return;

      if (newQuantity < 1) {
        debouncedPushQuantity.cancel(clientItemId);
        get().removeFromCart(dbItemId, clientItemId);
        return;
      }

      // Captured once, so the rollback target is the quantity the customer
      // started from rather than whatever the previous click left behind.
      if (!revertTo.has(clientItemId)) {
        revertTo.set(clientItemId, current.quantity);
      }

      patchLine(clientItemId, { quantity: newQuantity, isUpdating: true });
      debouncedPushQuantity(clientItemId, dbItemId, newQuantity, clientItemId);
    },

    removeFromCart: async (dbItemId, clientItemId) => {
      const items = get().cartItems;
      const index = items.findIndex((item) => item.id === clientItemId);
      if (index === -1) return;

      const removed = items[index];
      debouncedPushQuantity.cancel(clientItemId);
      revertTo.delete(clientItemId);

      applyItems((current) =>
        current.filter((item) => item.id !== clientItemId)
      );

      // A line that was never persisted has nothing to delete server-side.
      if (!dbItemId) return;

      try {
        const response = await fetch("/api/cart", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify({ action: "remove", itemId: dbItemId }),
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || "Failed to remove item");
        }

        toast.success("Item removed from cart.");
      } catch (error) {
        console.error("Error removing from cart:", error);

        // Put it back where it was, without disturbing anything else.
        applyItems((current) => {
          if (current.some((item) => item.id === clientItemId)) return current;
          const restored = [...current];
          restored.splice(Math.min(index, restored.length), 0, {
            ...removed,
            isUpdating: false,
          });
          return restored;
        });

        toast.error(error.message);
      }
    },

    /**
     * @param options.silent suppress the toast — checkout clears the cart on
     *   success, where "Cart cleared." next to "Order placed" is just noise.
     */
    clearCart: async ({ silent = true } = {}) => {
      const previous = get().cartItems;
      const previousCartId = get().cartId;

      revertTo.clear();
      set({ cartItems: [], totalItems: 0, totalPrice: 0 });

      try {
        const response = await fetch("/api/cart", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify({ action: "clear" }),
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || "Failed to clear cart");
        }

        if (!silent) toast.success("Cart cleared.");
      } catch (error) {
        console.error("Error clearing cart:", error);
        set({ cartItems: previous, cartId: previousCartId, ...totalsOf(previous) });
        toast.error(error.message);
      }
    },
  };
});

/**
 * Loads the cart once per authenticated session and clears it on sign-out.
 *
 * The previous version listed the whole store object in its dependency array.
 * That reference changes on every state update, and a failed `initializeCart`
 * reset `cartId` to null — which re-satisfied the guard and retried, forever.
 * A ref makes the attempt happen exactly once per sign-in.
 */
// Module scope, not a ref. The header renders this hook once per mobile nav
// item (five of them) plus the desktop actions, so a per-instance guard still
// produced six identical cart fetches on every page load.
let cartInitAttempted = false;

export function useCartWithSession() {
  const { status } = useSession();
  const store = useCartStore();
  const initializeCart = useCartStore((state) => state.initializeCart);
  const resetCart = useCartStore((state) => state.resetCart);

  useEffect(() => {
    if (status === "authenticated" && !cartInitAttempted) {
      cartInitAttempted = true;
      initializeCart();
      return;
    }

    if (status === "unauthenticated" && cartInitAttempted) {
      cartInitAttempted = false;
      resetCart();
    }
  }, [status, initializeCart, resetCart]);

  return store;
}

export default useCartStore;
