// Small helpers about EMI orders that are safe to import anywhere (browser
// included): no database access here.

// Orders created for EMI sales carry this prefix in their transaction number.
export const EMI_ORDER_PREFIX = "EMI_";

export const isEmiOrder = (order) =>
  String(order?.transactionNumber || "").startsWith(EMI_ORDER_PREFIX);
