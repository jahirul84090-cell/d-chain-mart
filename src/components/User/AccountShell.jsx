"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { CreditCard, Heart, LayoutGrid, LogOut, MapPin, Package } from "lucide-react";

const LINKS = [
  { href: "/details", label: "Overview", icon: LayoutGrid },
  { href: "/orders", label: "My orders", icon: Package },
  { href: "/wishlist", label: "Wishlist", icon: Heart },
  { href: "/loans/details", label: "EMI & loans", icon: CreditCard },
  { href: "/profile", label: "Profile & addresses", icon: MapPin },
];

/**
 * Shared frame for every "My account" page: side navigation on desktop,
 * a horizontally scrollable tab bar on mobile.
 */
export default function AccountShell({ children }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isActive = (href) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="bg-background">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[230px_1fr] lg:px-8 lg:py-10">
        <aside aria-label="My account">
          {/* Whose account this is belongs here, not in the page heading. */}
          <div className="mb-5 hidden lg:block">
            <p className="truncate text-sm font-medium text-foreground">
              {session?.user?.name || "Your account"}
            </p>
            <p className="truncate text-[13px] text-muted-foreground">
              {session?.user?.email}
            </p>
          </div>

          <nav className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
            <ul className="flex gap-2 lg:flex-col lg:gap-1">
              {LINKS.map(({ href, label, icon: Icon }) => (
                <li key={href} className="shrink-0">
                  <Link
                    href={href}
                    aria-current={isActive(href) ? "page" : undefined}
                    className={`flex h-9 items-center gap-3 whitespace-nowrap rounded-md px-3 text-sm transition-colors ${
                      isActive(href)
                        ? "bg-muted font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}

              <li className="shrink-0 lg:mt-2 lg:border-t lg:border-border lg:pt-2">
                <button
                  type="button"
                  onClick={() => signOut({ callbackUrl: "/" })}
                  className="flex h-9 w-full items-center gap-3 whitespace-nowrap rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <LogOut className="size-4 shrink-0" aria-hidden="true" />
                  Sign out
                </button>
              </li>
            </ul>
          </nav>
        </aside>

        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
