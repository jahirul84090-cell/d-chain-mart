import { escapeHtml } from "../mailer";
import { formatBDT, orderNumber } from "../format";
import { SITE_URL } from "../site";
import { emailButton, emailLayout } from "./layout";
import { orderItemsTable, paymentName, shippingBlock } from "./order-shared";

export function createAdminOrderEmail(order, user) {
  const ref = orderNumber(order.id);
  const isCod = !!order.paymentMethod?.isCashOnDelivery;

  const body = `
    <ul style="list-style:none;padding:0;margin:0;font-size:14px;">
      <li style="margin-bottom:6px;"><strong>Order:</strong> ${ref}</li>
      <li style="margin-bottom:6px;"><strong>Customer:</strong> ${escapeHtml(user?.name || "—")} &lt;${escapeHtml(user?.email || "")}&gt;</li>
      <li style="margin-bottom:6px;"><strong>Total:</strong> ${formatBDT(order.orderTotal)}</li>
      <li style="margin-bottom:6px;"><strong>Payment:</strong> ${escapeHtml(paymentName(order))}</li>
      ${
        isCod
          ? ""
          : `<li style="margin-bottom:6px;"><strong>Transaction ID:</strong> ${escapeHtml(order.transactionNumber || "—")}</li>`
      }
      ${
        order.customerNote
          ? `<li style="margin-bottom:6px;"><strong>Customer note:</strong> ${escapeHtml(order.customerNote)}</li>`
          : ""
      }
    </ul>
    ${orderItemsTable(order)}
    ${shippingBlock(order)}
    ${emailButton(`${SITE_URL}/dashboard/order/${order.id}`, "Open order in dashboard", "#2563eb")}
  `;

  return emailLayout({
    title: "New order",
    intro: `${ref} · ${formatBDT(order.orderTotal)}`,
    body,
    accent: "#b91c1c",
  });
}

export const adminOrderSubject = (order) =>
  `New order ${orderNumber(order.id)} — ${formatBDT(order.orderTotal)}`;
