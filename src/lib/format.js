// Shared display formatting so money, dates and order numbers look the
// same on every page.

// ৳1,65,000 (Bangladeshi digit grouping). Returns "—" for missing values.
export function formatBDT(amount, { decimals = 0 } = {}) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  return `৳${n.toLocaleString("en-BD", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

// Short, readable order reference shown to customers and admins.
export function orderNumber(id) {
  return id ? `DCM-${String(id).replace(/-/g, "").slice(0, 8).toUpperCase()}` : "—";
}

// The store runs on Bangladesh time. Fixing the zone means an order placed at
// 10pm in Dhaka reads as 10pm for the customer and for staff on any machine,
// and never slips to the previous day for someone working abroad.
export const BD_TIME_ZONE = "Asia/Dhaka";

export function formatDate(value, { withTime = false } = {}) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  // en-GB keeps the day-month-year order that is read locally; hour12 gives
  // the AM/PM clock rather than 22:12.
  const text = d.toLocaleString("en-GB", {
    timeZone: BD_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit", hour12: true } : {}),
  });
  // en-GB prints a lowercase "pm"; uppercase sits better beside the figures.
  return text.replace(/\b(am|pm)\b/g, (m) => m.toUpperCase());
}

export const ORDER_STATUS_LABEL = {
  PENDING: "Pending",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

// One-line address for summaries.
export function formatAddress(a) {
  if (!a) return "—";
  return [a.street, a.city, a.state, a.zipCode, a.country]
    .map((v) => (v == null ? "" : String(v).trim()))
    .filter((v) => v && v !== "null" && v !== "undefined")
    .join(", ");
}
