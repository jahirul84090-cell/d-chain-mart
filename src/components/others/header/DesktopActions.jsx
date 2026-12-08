// components/header/DesktopActions.jsx
"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useSession, signIn } from "next-auth/react";
import { toast } from "react-toastify";
import { User, Heart, ShoppingCart, Loader2, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { useCartWithSession } from "@/lib/cartStore";
import { formatBDT } from "@/lib/format";

import { useWishlistWithSession } from "../Header";
import AccountDropdownContent, {
  AvatarLetterFallback,
} from "./AccountDropdownContent";
import CountBadge from "./CountBadge";

const BADGE_CLASS =
  "absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-foreground px-1 text-[10px] font-medium tabular-nums text-primary";

const ACTION_BUTTON_CLASS =
  "relative size-9 rounded-md text-primary-foreground transition-colors hover:bg-primary-foreground/15";

// Guests keep a cart and wishlist in this browser; this says so quietly.
const GUEST_NOTE_CLASS =
  "rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground";

const AccountDropdown = () => {
  const { data: session, status } = useSession();
  const [imageError, setImageError] = useState(false);

  const userImage = useMemo(
    () =>
      session?.user?.image && session.user.image.trim() !== ""
        ? session.user.image
        : null,
    [session]
  );

  useEffect(() => {
    if (status === "authenticated") {
      setImageError(false);
    }
  }, [userImage, status]);

  const DesktopAvatarContent = () => {
    if (status !== "authenticated")
      return <User className="size-5 text-primary-foreground" />;

    const displayName = session.user.name || session.user.email.split("@")[0];

    if (userImage && !imageError) {
      return (
        <div className="relative size-5">
          <Image
            src={userImage}
            alt={displayName}
            fill
            className="rounded-full object-cover"
            sizes="20px"
            onError={() => setImageError(true)}
          />
        </div>
      );
    }

    if (displayName) {
      return <AvatarLetterFallback displayName={displayName} />;
    }

    return <User className="size-5 text-primary-foreground" />;
  };

  if (status === "loading") {
    return (
      <Button
        variant="ghost"
        size="icon"
        className={ACTION_BUTTON_CLASS}
        aria-label="Loading account status"
      >
        <Loader2 className="size-5 animate-spin text-primary-foreground" />
      </Button>
    );
  }

  if (status === "unauthenticated") {
    return (
      <Button
        variant="ghost"
        size="icon"
        className={ACTION_BUTTON_CLASS}
        onClick={() => signIn(null, { callbackUrl: "/" })}
        aria-label="Sign in"
      >
        <User className="size-5 text-primary-foreground" />
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={ACTION_BUTTON_CLASS}
          aria-label="Account menu"
        >
          <DesktopAvatarContent />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="w-60" align="end">
        {/* Note: onClose is not strictly necessary here, but kept for consistency */}
        <AccountDropdownContent onClose={() => {}} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

// --- Wishlist Dropdown (uses useWishlistWithSession) ---

const WishlistDropdown = () => {
  const { wishlist, toggleWishlist, isToggling } = useWishlistWithSession();
  const { status } = useSession();
  const isLoggedIn = status === "authenticated";
  // The confirm dialog is rendered outside the dropdown (not nested in its
  // content) so its own portal/focus-trap doesn't fight the dropdown's.
  const [removeTarget, setRemoveTarget] = useState(null);

  const handleRemove = (product) => {
    toggleWishlist(product, true).catch(() => {
      toast.error("Could not remove that item");
    });
    setRemoveTarget(null);
  };

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={ACTION_BUTTON_CLASS}
          aria-label="Wishlist"
        >
          <Heart className="size-5 text-primary-foreground" />
          {wishlist.length > 0 && (
            <CountBadge count={wishlist.length} className={BADGE_CLASS} />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 p-0" align="end">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-medium">
            Wishlist <span className="tabular-nums text-muted-foreground">{wishlist.length}</span>
          </p>
        </div>

        <div className="max-h-80 space-y-3 overflow-y-auto p-4">
          {!isLoggedIn && (
            <p className={GUEST_NOTE_CLASS}>
              Log in to keep this across devices
            </p>
          )}
          {wishlist.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              <Heart className="mx-auto mb-2 size-5" />
              <p>Your wishlist is empty</p>
            </div>
          ) : (
            wishlist.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 border-b border-border pb-3 last:border-b-0 last:pb-0"
              >
                <div className="relative size-12 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                  <Image
                    src={
                      item.mainImage ||
                      "/placeholder.png"
                    }
                    alt={item.name}
                    fill
                    className="object-contain p-1"
                    sizes="48px"
                  />
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                  <Link
                    href={`/${item.slug}`}
                    className="block truncate text-sm font-medium leading-tight transition-colors hover:text-primary"
                  >
                    {item.name}
                  </Link>
                  <p className="mt-1 text-sm tabular-nums">
                    {item.price ? formatBDT(item.price) : "—"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setRemoveTarget(item)}
                  disabled={isToggling}
                  className="mt-0.5 size-8 shrink-0 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Remove ${item.name}`}
                >
                  {isToggling ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </Button>
              </div>
            ))
          )}
        </div>

        <DropdownMenuSeparator />
        <div className="p-4 pt-0">
          <Button asChild variant="outline" className="h-10 w-full text-sm font-medium">
            <Link href="/wishlist">View wishlist</Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>

    <AlertDialog open={!!removeTarget} onOpenChange={(open) => !open && setRemoveTarget(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove from wishlist?</AlertDialogTitle>
          <AlertDialogDescription>
            {removeTarget && `Remove "${removeTarget.name}" from your wishlist?`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => handleRemove(removeTarget)}
            className="bg-destructive text-white hover:bg-destructive/90 focus:ring-destructive/40"
          >
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
};

// --- Cart Dropdown (uses useCartWithSession) ---

const CartDropdown = () => {
  const { cartItems, removeFromCart } = useCartWithSession();
  const { status } = useSession();
  const [isRemoving, setIsRemoving] = useState(null);

  const handleRemove = async (dbItemId, identifier) => {
    setIsRemoving(identifier);
    try {
      // removeFromCart already shows its own "Item removed from cart."
      // toast on success, so showing another one here just stacks a second,
      // redundant notification on top of it.
      await removeFromCart(dbItemId, identifier);
    } catch (error) {
      console.error("Cart removal failed:", error);
      toast.error(error.message || "Failed to remove item from cart.");
    } finally {
      setIsRemoving(null);
    }
  };

  const totalPrice = cartItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={ACTION_BUTTON_CLASS}
          aria-label="Shopping Cart"
        >
          <ShoppingCart className="size-5 text-primary-foreground" />
          {cartItems.length > 0 && (
            <CountBadge count={cartItems.length} className={BADGE_CLASS} />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 p-0" align="end">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-medium">
            Cart <span className="tabular-nums text-muted-foreground">{cartItems.length}</span>
          </p>
        </div>

        <div className="max-h-80 space-y-3 overflow-y-auto p-4">
          {status !== "authenticated" && (
            <p className={GUEST_NOTE_CLASS}>
              Log in to keep this across devices
            </p>
          )}
          {cartItems.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              <ShoppingCart className="mx-auto mb-2 size-5" />
              <p>Your cart is empty</p>
            </div>
          ) : (
            cartItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 border-b border-border pb-3 last:border-b-0 last:pb-0"
              >
                <div className="relative size-12 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                  <Image
                    src={
                      item.image ||
                      "/placeholder.png"
                    }
                    alt={item.name}
                    fill
                    className="object-contain p-1"
                    sizes="48px"
                  />
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                  <Link
                    href={`/${item.slug}`}
                    className="block truncate text-sm font-medium leading-tight transition-colors hover:text-primary"
                  >
                    {item.name}
                  </Link>
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Qty {item.quantity}
                  </p>
                  <p className="mt-1 text-sm tabular-nums">
                    {formatBDT(item.price * item.quantity)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemove(item.dbItemId, item.id)}
                  disabled={isRemoving === item.id}
                  className="mt-0.5 size-8 shrink-0 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Remove ${item.name}`}
                >
                  {isRemoving === item.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </Button>
              </div>
            ))
          )}
        </div>

        <div className="border-t border-border p-4">
          <div className="mb-3 flex items-baseline justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="font-medium tabular-nums">
              {formatBDT(totalPrice)}
            </span>
          </div>
          <div className="flex gap-2 flex-col">
            {cartItems.length === 0 ? (
              <Button asChild className="h-10 w-full text-sm font-medium">
                <Link href="/allproducts">Browse products</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" className="h-10 w-full text-sm font-medium">
                  <Link href="/cart">View cart</Link>
                </Button>
                <Button asChild className="h-10 w-full text-sm font-medium">
                  <Link href="/checkout">Checkout</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
};

const DesktopActions = () => (
  <>
    <div className="hidden md:block">
      <AccountDropdown />
    </div>
    <WishlistDropdown />
    <CartDropdown />
  </>
);

export default DesktopActions;
