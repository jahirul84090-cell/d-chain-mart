import { escapeHtml } from "../mailer";
import { formatBDT } from "../format";
import { orderShipping } from "../order-status";

const cell = "padding:10px;border-bottom:1px solid #eeeeee;";

// Item table used by the customer and admin order emails.
export function orderItemsTable(order) {
  const rows = order.items
    .map((item) => {
      const snap = item.productSnapshot || {};
      const variant = [snap.selectedSize, snap.selectedColor].filter(Boolean).join(" / ");
      return `<tr>
        <td style="${cell}">${escapeHtml(snap.name || "Item")}${
          variant ? `<br><span style="font-size:12px;color:#6b7280;">${escapeHtml(variant)}</span>` : ""
        }</td>
        <td style="${cell}text-align:center;">${item.quantity}</td>
        <td style="${cell}text-align:right;">${formatBDT(item.pricePaid)}</td>
        <td style="${cell}text-align:right;">${formatBDT(item.pricePaid * item.quantity)}</td>
      </tr>`;
    })
    .join("");

  // orderTotal = subtotal - discount + delivery, so the goods subtotal has to
  // add the discount back rather than just subtracting the delivery fee.
  const discount = order.discountAmount || 0;
  const subtotal = order.orderTotal - (order.deliveryFee || 0) + discount;
  // The code is printed as a keycap, matching how it looks on the site.
  const couponTag = order.couponCode
    ? ` <span style="display:inline-block;padding:1px 6px;border:1px solid #e5e7eb;border-radius:4px;background-color:#f9fafb;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#4b5563;">${escapeHtml(
        order.couponCode
      )}</span>`
    : "";
  const discountRow = discount
    ? `<tr><td style="padding:4px 10px;text-align:right;">Discount${couponTag}</td><td style="padding:4px 10px;text-align:right;">&minus;${formatBDT(discount)}</td></tr>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:20px;font-size:14px;">
    <thead>
      <tr style="background-color:#f3f4f6;">
        <th style="padding:10px;text-align:left;">Item</th>
        <th style="padding:10px;text-align:center;">Qty</th>
        <th style="padding:10px;text-align:right;">Price</th>
        <th style="padding:10px;text-align:right;">Total</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:12px;font-size:14px;">
    <tr><td style="padding:4px 10px;text-align:right;">Subtotal</td><td style="padding:4px 10px;text-align:right;width:120px;">${formatBDT(subtotal)}</td></tr>
    ${discountRow}
    <tr><td style="padding:4px 10px;text-align:right;">Delivery</td><td style="padding:4px 10px;text-align:right;">${formatBDT(order.deliveryFee || 0)}</td></tr>
    <tr><td style="padding:10px;text-align:right;font-size:16px;border-top:1px solid #dddddd;"><strong>Total</strong></td><td style="padding:10px;text-align:right;font-size:16px;border-top:1px solid #dddddd;"><strong>${formatBDT(order.orderTotal)}</strong></td></tr>
  </table>`;
}

export function shippingBlock(order) {
  const s = orderShipping(order);
  if (!s) return "";
  const line2 = [s.city, s.state, s.zipCode].filter(Boolean).join(", ");
  return `<div style="background-color:#f9fafb;padding:14px;border-radius:6px;margin-top:16px;font-size:14px;">
    <p style="margin:0 0 4px;"><strong>Deliver to</strong></p>
    ${s.name ? `<p style="margin:0;">${escapeHtml(s.name)}</p>` : ""}
    <p style="margin:0;">${escapeHtml(s.street || "")}</p>
    ${line2 ? `<p style="margin:0;">${escapeHtml(line2)}</p>` : ""}
    ${s.phone ? `<p style="margin:0;">Phone: ${escapeHtml(s.phone)}</p>` : ""}
  </div>`;
}

export const paymentName = (order) =>
  order.paymentMethodName || order.paymentMethod?.name || "—";
