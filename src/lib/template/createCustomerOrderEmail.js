import { escapeHtml } from "../mailer";
import { formatDate, orderNumber } from "../format";
import { SITE_NAME, SITE_URL } from "../site";
import { emailButton, emailLayout } from "./layout";
import { orderItemsTable, paymentName, shippingBlock } from "./order-shared";

export function createCustomerOrderEmail(order, user) {
  const ref = orderNumber(order.id);
  const isCod = !!order.paymentMethod?.isCashOnDelivery;

  const body = `
    <p>Dear ${escapeHtml(user?.name || "customer")},</p>
    <p>Thank you for shopping with ${escapeHtml(SITE_NAME)}. We have received your order and will contact you if we need anything else.</p>
    <div style="background-color:#f9fafb;padding:14px;border-radius:6px;font-size:14px;">
      <p style="margin:0;"><strong>Order number:</strong> ${ref}</p>
      <p style="margin:4px 0 0;"><strong>Order date:</strong> ${formatDate(order.createdAt || new Date())}</p>
      <p style="margin:4px 0 0;"><strong>Payment:</strong> ${escapeHtml(paymentName(order))}${
        isCod ? " (pay when you receive the parcel)" : " (we will verify your payment shortly)"
      }</p>
    </div>
    ${orderItemsTable(order)}
    ${shippingBlock(order)}
    ${emailButton(`${SITE_URL}/orders/confirm/${order.id}`, "View your order")}
  `;

  return emailLayout({
    title: "Order confirmation",
    intro: `Order ${ref}`,
    body,
  });
}

export const customerOrderSubject = (order) =>
  `Your ${SITE_NAME} order ${orderNumber(order.id)} is confirmed`;
