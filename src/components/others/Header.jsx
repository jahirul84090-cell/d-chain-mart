"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Search,
  Menu,
  MapPin,
  PackageSearch,
  HelpCircle,
  Tag,
  Home,
  ShoppingBag,
  Phone,
  X,
  Loader2,
  Truck,
} from "lucide-react";
import Image from "next/image";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetClose,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

import { Button } from "@/components/ui/button";

import { Separator } from "@/components/ui/separator";

import { useSession } from "next-auth/react";


import HeaderSearchComponent from "@/components/others/AutoCompleteSearch";

import MobileBottomNav from "./header/MobileBottomNav";
import DesktopActions from "./header/DesktopActions";

const LOGO = {
  src: "/logo.png",
  alt: "D Chin Mart Logo",
  width: 100,
  height: 100,
};

const MOBILE_LOGO = {
  width: 60,
  height: 60,
};

const formatSlug = (name) => name.toLowerCase().replace(/\s/g, "-");

// Kept for existing imports; the logic lives in the wishlist store.
export { useWishlistWithSession } from "@/lib/wishlistStore";

const coreMenuLinks = [
  { name: "Home", icon: Home, href: "/" },
  { name: "Shop", icon: ShoppingBag, href: "/allproducts" },
  { name: "Contact", icon: Phone, href: "/contact" },
];

const extendedLinks = [
  { name: "Best deals", icon: Tag, href: "/allproducts?sort=deals" },
  { name: "Track my order", icon: PackageSearch, href: "/track-order" },
  { name: "Visit our store", icon: MapPin, href: "/contact#find-us" },
  { name: "Help & FAQ", icon: HelpCircle, href: "/faq" },
];

const toMenuCategories = (items = []) =>
  items.map((item) => ({
    id: item.id,
    name: item.name,
    slug: item.slug || formatSlug(item.name),
  }));

export default function EcommerceHeader({ initialCategories }) {
  const [activeTab, setActiveTab] = useState("menu");

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  // Categories are normally rendered on the server and passed in, so the
  // menu is ready immediately without an extra request.
  const hasInitial = Array.isArray(initialCategories);

  const [categories, setCategories] = useState(() =>
    hasInitial ? toMenuCategories(initialCategories) : []
  );

  const [loadingCategories, setLoadingCategories] = useState(!hasInitial);

  const [categoryError, setCategoryError] = useState(null);

  const searchInputRef = useRef(null);


  useEffect(() => {
    if (hasInitial) return;

    async function fetchCategories() {
      try {
        const response = await fetch("/api/admin/categories");

        if (!response.ok) {
          throw new Error(`Failed to fetch categories: ${response.statusText}`);
        }

        const { categories: data } = await response.json();

        setCategories(toMenuCategories(data));

        setCategoryError(null);
      } catch (error) {
        setCategoryError("Failed to load categories.");
      } finally {
        setLoadingCategories(false);
      }
    }

    fetchCategories();
  }, [hasInitial]);

  useEffect(() => {
    if (mobileSearchOpen && searchInputRef.current) {
      const inputElement = searchInputRef.current.querySelector("input");

      if (inputElement) {
        setTimeout(() => inputElement.focus(), 50);
      }
    }
  }, [mobileSearchOpen]);


  const closeMobileSearch = () => setMobileSearchOpen(false);

  // Desktop category bar: every category inline (not tucked behind a
  // dropdown) since the list is short enough to fit on one line.
  const categoryContent = loadingCategories ? (
    <span className="flex items-center gap-2 text-sm text-white/70">
      <Loader2 className="size-3.5 animate-spin" />
      Loading
    </span>
  ) : categoryError ? (
    <span className="text-sm text-white/70">{categoryError}</span>
  ) : categories.length === 0 ? (
    <span className="text-sm text-white/70">No categories yet</span>
  ) : (
    categories.map((cat) => (
      <Link
        key={cat.slug}
        href={`/category/${cat.slug}`}
        className="whitespace-nowrap text-sm font-normal uppercase text-white transition-colors hover:text-white/70"
      >
        {cat.name}
      </Link>
    ))
  );

  const mobileCategoryButtons = categories.map((cat) => (
    <SheetClose asChild key={cat.slug}>
      <Button
        asChild
        variant="outline"
        className="h-10 justify-start gap-2.5 truncate rounded-md text-sm font-normal"
      >
        <Link href={`/category/${cat.slug}`}>
          <span className="relative block size-6 shrink-0 overflow-hidden rounded-full border border-border bg-muted">
            <Image
              src={cat.imageUrl || "/placeholder.png"}
              alt=""
              fill
              sizes="24px"
              className="object-cover"
            />
          </span>
          {cat.name}
        </Link>
      </Button>
    </SheetClose>
  ));

  return (
    <>
      {/* DESKTOP HEADER — two rows: a light main bar (logo/search/icons)
          and a near-black bar carrying categories plus the core links. */}
      <header className="sticky top-0 z-[100] hidden w-full md:block">
        {/* Kept blue, unlike the reference's light bar: your logo is a white
            asset made for a dark background, so this row stays the one place
            that still carries your brand color. */}
        <div className="bg-primary">
          <div className="mx-auto flex h-[100px] max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
            <Link
              href="/"
              className="shrink-0 transition-opacity hover:opacity-85"
              aria-label={`${LOGO.alt} home`}
            >
              <Image
                src={LOGO.src}
                alt={LOGO.alt}
                width={LOGO.width}
                height={LOGO.height}
                className="h-14 w-auto object-contain"
                priority
              />
            </Link>

            {/* No max-width cap: logo and icons are both shrink-0, so the
                search bar simply fills whatever space is left between them —
                matching the reference header, which caps nothing here either. */}
            <div className="flex-1">
              <HeaderSearchComponent placeholder="Search for products" className="w-full" />
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <DesktopActions />
            </div>
          </div>
        </div>

        {/* Category bar: a dark navy tint of the brand blue rather than
            neutral black, so this bar reads as part of the same identity as
            the bar above it instead of a color borrowed from another site. */}
        <div className="bg-[#0f2438]">
          <div className="no-scrollbar mx-auto flex h-[50px] max-w-7xl items-center gap-[30px] overflow-x-auto px-4 sm:px-6 lg:px-8">
            {categoryContent}

            <span className="h-4 w-px shrink-0 bg-white/20" aria-hidden="true" />

            {coreMenuLinks.map((link) => (
              <Link
                key={link.name}
                href={link.href}
                className="whitespace-nowrap text-sm font-normal uppercase text-white transition-colors hover:text-white/70"
              >
                {link.name}
              </Link>
            ))}

            <div className="ml-auto hidden shrink-0 items-center gap-2 text-sm text-white/60 lg:flex">
              <Truck className="size-4 shrink-0" aria-hidden="true" />
              Cash on delivery nationwide
            </div>
          </div>
        </div>
      </header>

      {/* MOBILE HEADER */}
      <header className="sticky top-0 z-50 w-full bg-primary md:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
          {/* LEFT */}
          <div className="flex items-center gap-2">
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 rounded-md text-primary-foreground transition-colors hover:bg-primary-foreground/15"
                  aria-label="Open navigation menu"
                >
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>

              <SheetContent
                side="left"
                className="w-full max-w-sm bg-background p-0"
              >
                <SheetHeader className="border-b border-border px-5 py-4">
                  <SheetTitle className="text-base font-medium text-foreground">
                    D Chin Mart
                  </SheetTitle>
                </SheetHeader>

                <Tabs
                  value={activeTab}
                  onValueChange={setActiveTab}
                  className="w-full"
                >
                  <TabsList className="grid h-11 w-full grid-cols-2 rounded-none border-b border-border bg-transparent p-0">
                    <TabsTrigger
                      value="menu"
                      className="h-full rounded-none text-sm font-medium"
                    >
                      Menu
                    </TabsTrigger>

                    <TabsTrigger
                      value="categories"
                      className="h-full rounded-none text-sm font-medium"
                    >
                      Categories
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="menu" className="mt-0 px-3 py-2">
                    <ul className="space-y-1 py-1">
                      {coreMenuLinks.map((link) => (
                        <li key={link.name}>
                          <SheetClose asChild>
                            <Link
                              href={link.href}
                              className="flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                            >
                              <link.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                              {link.name}
                            </Link>
                          </SheetClose>
                        </li>
                      ))}
                    </ul>

                    <Separator className="my-2" />

                    <ul className="space-y-1">
                      {extendedLinks.map((link) => (
                        <li key={link.name}>
                          <SheetClose asChild>
                            <Link
                              href={link.href}
                              className="flex h-10 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              <link.icon className="size-4 shrink-0" aria-hidden="true" />
                              {link.name}
                            </Link>
                          </SheetClose>
                        </li>
                      ))}
                    </ul>

                    <Separator className="my-2" />

                    <div className="flex items-center gap-3 px-3 py-3 text-xs text-muted-foreground">
                      <Truck className="size-4 shrink-0" aria-hidden="true" />
                      Cash on delivery across Bangladesh
                    </div>
                  </TabsContent>

                  <TabsContent value="categories" className="mt-0 px-3 py-3">
                    {loadingCategories ? (
                      <div className="flex items-center justify-center gap-2 py-10">
                        <Loader2 className="size-4 animate-spin text-muted-foreground" />

                        <span className="text-sm text-muted-foreground">
                          Loading
                        </span>
                      </div>
                    ) : categoryError ? (
                      <div className="py-8 text-center text-sm text-destructive">
                        Could not load categories
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {mobileCategoryButtons}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </SheetContent>
            </Sheet>

            {/* MOBILE LOGO */}
            <Link
              href="/"
              className="shrink-0 transition-opacity hover:opacity-85"
              aria-label={`${LOGO.alt} home`}
            >
              <Image
                src={LOGO.src}
                alt={LOGO.alt}
                width={MOBILE_LOGO.width}
                height={MOBILE_LOGO.height}
                className="h-8 w-auto object-contain"
                priority
              />
            </Link>
          </div>

          {/* RIGHT */}
          <Button
            variant="ghost"
            size="icon"
            className="size-9 rounded-md text-primary-foreground transition-colors hover:bg-primary-foreground/15"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Open search"
          >
            <Search className="size-5" />
          </Button>
        </div>
      </header>

      {/* MOBILE SEARCH OVERLAY */}
      <div
        className={`
          fixed inset-0 z-[140] md:hidden
          transition-opacity duration-300
          ${
            mobileSearchOpen
              ? "opacity-100 visible bg-background/70 backdrop-blur-md"
              : "opacity-0 invisible"
          }
        `}
        onClick={closeMobileSearch}
        aria-hidden="true"
      />

      {/* MOBILE SEARCH */}
      <div
        className={`
          fixed top-0 left-0 right-0 z-[150] md:hidden
          bg-primary
          transition-transform duration-300 ease-out
          ${mobileSearchOpen ? "translate-y-0" : "-translate-y-full"}
        `}
        role="dialog"
        aria-modal="true"
        aria-label="Search"
      >
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-2 px-4">
          <div className="flex-1" ref={searchInputRef}>
            <HeaderSearchComponent
              placeholder="Search"
              className="w-full"
              isMobile={true}
              onClose={closeMobileSearch}
            />
          </div>

          <Button
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 rounded-md text-primary-foreground transition-colors hover:bg-primary-foreground/15"
            onClick={closeMobileSearch}
            aria-label="Close search"
          >
            <X className="size-5" />
          </Button>
        </div>
      </div>

      <MobileBottomNav />
    </>
  );
}
