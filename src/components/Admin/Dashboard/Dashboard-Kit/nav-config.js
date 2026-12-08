import {
  BadgeCheck,
  Boxes,
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  Newspaper,
  Receipt,
  ShoppingBasket,
  Truck,
  Users,
  Wallet,
  Landmark,
} from "lucide-react";

/**
 * Single source of truth for admin navigation.
 *
 * The sidebar renders from `navMain`; the header breadcrumb resolves labels
 * from `SEGMENT_LABELS`. Keeping both here stops the two from drifting apart
 * as pages are added.
 */
export const navMain = [
  {
    title: "Overview",
    url: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Orders",
    url: "/dashboard/order/manage",
    icon: Receipt,
  },
  {
    title: "Products",
    icon: ShoppingBasket,
    items: [
      { title: "Manage Products", url: "/dashboard/product/manage" },
      { title: "Add Product", url: "/dashboard/product/add" },
      { title: "Categories", url: "/dashboard/product/category" },
    ],
  },
  {
    title: "Inventory",
    icon: Boxes,
    items: [
      { title: "Stock", url: "/dashboard/inventory" },
      { title: "Sales", url: "/dashboard/inventory-sales" },
      { title: "Reports", url: "/dashboard/inventory-reports" },
    ],
  },
  {
    title: "Invoices",
    url: "/dashboard/invoice",
    icon: FileText,
  },
  {
    title: "Loans",
    url: "/dashboard/loans",
    icon: Wallet,
  },
  {
    title: "Reviews",
    url: "/dashboard/reviews",
    icon: BadgeCheck,
  },
  {
    title: "Customers",
    url: "/dashboard/users",
    icon: Users,
    superAdminOnly: true,
  },
  {
    title: "Media",
    url: "/dashboard/media",
    icon: ImageIcon,
  },
  {
    title: "Posts",
    url: "/dashboard/posts",
    icon: Newspaper,
  },
  {
    title: "Delivery Fees",
    url: "/dashboard/delivery-fees",
    icon: Truck,
  },
  {
    title: "Payment Methods",
    url: "/dashboard/payment-method",
    icon: Landmark,
  },
];

/** Human labels for each URL segment, used to build the breadcrumb. */
const SEGMENT_LABELS = {
  dashboard: "Dashboard",
  order: "Orders",
  product: "Products",
  category: "Categories",
  manage: "Manage",
  add: "Add",
  edit: "Edit",
  inventory: "Inventory",
  "inventory-sales": "Inventory Sales",
  "inventory-reports": "Inventory Reports",
  invoice: "Invoices",
  loans: "Loans",
  reviews: "Reviews",
  users: "Customers",
  media: "Media",
  posts: "Posts",
  "delivery-fees": "Delivery Fees",
  "payment-method": "Payment Methods",
};

/**
 * Segments that group other pages but have no page of their own, so their
 * crumb must render as plain text rather than a dead link.
 */
const NON_NAVIGABLE = new Set(["order", "product"]);

/** uuid, cuid and other opaque record ids. */
const ID_PATTERN = /^(c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f-]+|[0-9a-f]{16,})$/i;

/**
 * Turns `/dashboard/order/edit/2f9a…` into
 * [Dashboard, Orders, Edit, Details] with hrefs for everything navigable.
 */
export function buildBreadcrumbs(pathname) {
  const segments = String(pathname || "").split("/").filter(Boolean);
  const crumbs = [];
  let href = "";

  for (const segment of segments) {
    href += `/${segment}`;

    crumbs.push({
      href,
      label: ID_PATTERN.test(segment)
        ? "Details"
        : SEGMENT_LABELS[segment] ?? segment.replace(/-/g, " "),
      navigable: !NON_NAVIGABLE.has(segment) && !ID_PATTERN.test(segment),
    });
  }

  return crumbs;
}
