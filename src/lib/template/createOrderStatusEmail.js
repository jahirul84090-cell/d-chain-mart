import { escapeHtml } from "../mailer";
import { orderNumber } from "../format";
import { SITE_NAME, SITE_URL } from "../site";
import { emailButton, emailLayout } from "./layout";
import { shippingBlock } from "./order-shared";

const COPY = {
  PROCESSING: {
    title: "We are preparing your order",
    text: "Your order has been confirmed and is being packed.",
  },
  SHIPPED: {
    title: "Your order is on the way",
    text: "Your parcel has been handed to the courier.",
  },
  DELIVERED: {
    title: "Your order has been delivered",
    text: "We hope you enjoy your purchase. You can now leave a review from your orders page.",
  },
  CANCELLED: {
    title: "Your order has been cancelled",
    text: "If you have already paid, our team will contact you about the refund.",
  },
};

// Statuses a customer is told about by email.
export const NOTIFY_STATUSES = Object.keys(COPY);

export function createOrderStatusEmail(order, user) {
  const copy = COPY[order.status];
  if (!copy) return null;
  const ref = orderNumber(order.id);

  const tracking =
    order.status === "SHIPPED" && (order.trackingNumber || order.courierName)
      ? `<div style="background-color:#f9fafb;padding:14px;border-radius:6px;font-size:14px;margin-top:12px;">
          ${order.courierName ? `<p style="margin:0;"><strong>Courier:</strong> ${escapeHtml(order.courierName)}</p>` : ""}
          ${order.trackingNumber ? `<p style="margin:4px 0 0;"><strong>Tracking number:</strong> ${escapeHtml(order.trackingNumber)}</p>` : ""}
        </div>`
      : "";

  const reason =
    order.status === "CANCELLED" && order.cancelReason
      ? `<p style="font-size:14px;"><strong>Reason:</strong> ${escapeHtml(order.cancelReason)}</p>`
      : "";

  const body = `
    <p>Dear ${escapeHtml(user?.name || "customer")},</p>
    <p>${copy.text}</p>
    ${reason}
    ${tracking}
    ${order.status === "CANCELLED" ? "" : shippingBlock(order)}
    ${emailButton(`${SITE_URL}/orders/confirm/${order.id}`, "View your order")}
  `;

  return {
    subject: `${copy.title} — ${ref} | ${SITE_NAME}`,
    html: emailLayout({ title: copy.title, intro: `Order ${ref}`, body }),
  };
}
