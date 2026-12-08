import { launchBrowser } from "./pdf-browser";

import { formatDate, orderNumber } from "./format";
import { orderShipping } from "./order-status";
import { isEmiOrder } from "./emi-order";
import {
  BUSINESS_ADDRESS_LINE,
  SITE_NAME,
  SITE_URL,
  SUPPORT_EMAIL,
  SUPPORT_PHONE_DISPLAY,
} from "./site";

// Customer-supplied values (names, addresses) must be escaped before they are
// placed into the invoice HTML that headless Chrome renders.
const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// "Tk" is used instead of the ৳ sign: the server's headless Chrome ships
// with very few fonts and the sign can print as an empty box.
const tk = (amount) =>
  `Tk ${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function generateInvoiceHtml(invoice) {
  const order = invoice.order;
  // orderTotal = subtotal - discount + delivery, so the coupon discount has to
  // be added back to show what the goods came to before it.
  const discountAmount = order.discountAmount || 0;
  const subtotal = order.orderTotal - (order.deliveryFee || 0) + discountAmount;
  const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const shipping = orderShipping(order) || {};
  const primaryColor = "#0056b3";

  const paymentMethod = order.paymentMethodName || order.paymentMethod?.name || "—";
  const isCod = !!order.paymentMethod?.isCashOnDelivery;
  const isEmi = isEmiOrder(order);
  const showTransaction =
    !isCod && order.transactionNumber && !/^(COD|MANUAL|EMI)_/.test(order.transactionNumber);
  const cityLine = [shipping.city, shipping.state, shipping.zipCode].filter(Boolean).join(", ");

  const rows = order.items
    .map((item) => {
      const snap = item.productSnapshot || {};
      // The name saved with the order is used, so renaming a product later
      // does not change an invoice that was already issued.
      const name = snap.name || item.product?.name || "Item";
      const variant = [snap.selectedSize, snap.selectedColor].filter(Boolean).join(" / ");
      return `
        <tr>
          <td>${esc(name)}${variant ? `<div class="variant">${esc(variant)}</div>` : ""}</td>
          <td class="num">${item.quantity}</td>
          <td class="num">${tk(item.pricePaid)}</td>
          <td class="num">${tk(item.quantity * item.pricePaid)}</td>
        </tr>`;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Invoice ${esc(invoice.invoiceNumber)}</title>
        <style>
            body { font-family: 'Open Sans', Arial, Helvetica, sans-serif; margin: 0; padding: 32px; color: #333; line-height: 1.5; font-size: 13px; }
            .container { max-width: 850px; margin: 0 auto; }
            .header-section { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 32px; border-bottom: 3px solid ${primaryColor}; padding-bottom: 16px; }
            .company-info h1 { margin: 0; font-size: 28px; color: ${primaryColor}; font-weight: 700; letter-spacing: .5px; }
            .company-info p { margin: 2px 0; font-size: 12px; color: #666; }
            .invoice-info { text-align: right; }
            .invoice-info h2 { margin: 0; color: #555; font-size: 20px; font-weight: 600; text-transform: uppercase; }
            .invoice-info p { margin: 3px 0; }
            .details { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 28px; }
            .details-box { background-color: #f8f8f8; padding: 14px 16px; border-radius: 4px; flex: 1; border-left: 4px solid ${primaryColor}; }
            .details-box h3 { margin: 0 0 8px; font-size: 13px; color: ${primaryColor}; font-weight: 700; }
            .details-box p { margin: 3px 0; font-size: 12px; }
            table.items { width: 100%; border-collapse: collapse; }
            table.items th, table.items td { text-align: left; padding: 11px 10px; border-bottom: 1px solid #eee; vertical-align: top; }
            table.items th { background-color: ${primaryColor}; color: white; font-weight: 600; text-transform: uppercase; font-size: 11px; }
            table.items tr:nth-child(even) td { background-color: #fafafa; }
            .num { text-align: right !important; white-space: nowrap; }
            .variant { font-size: 11px; color: #777; margin-top: 2px; }
            table.totals { width: 42%; margin-top: 16px; margin-left: auto; border-collapse: collapse; border: 1px solid #e0e0e0; }
            table.totals td { padding: 9px 12px; }
            /* The coupon code as a keycap, matching the site and the emails. */
            .coupon { display: inline-block; padding: 1px 6px; border: 1px solid #e0e0e0; border-radius: 4px; background-color: #fafafa; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; color: #555555; }
            table.totals .grand td { border-top: 1px solid #e0e0e0; font-weight: 700; color: ${primaryColor}; font-size: 15px; background-color: #f0f8ff; }
            .paid { display: inline-block; margin-top: 4px; padding: 2px 10px; border-radius: 10px; font-size: 11px; font-weight: 700; color: #fff; }
            .footer-section { text-align: center; margin-top: 56px; font-size: 11px; color: #777; border-top: 1px solid #e0e0e0; padding-top: 16px; }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header-section">
                <div class="company-info">
                    <h1>${esc(SITE_NAME)}</h1>
                    <p>${esc(BUSINESS_ADDRESS_LINE)}</p>
                    <p>${esc(SUPPORT_PHONE_DISPLAY)} &middot; ${esc(SUPPORT_EMAIL)}</p>
                    <p>${esc(SITE_URL.replace(/^https?:\/\//, ""))}</p>
                </div>
                <div class="invoice-info">
                    <h2>Invoice</h2>
                    <p><strong>Invoice No:</strong> ${esc(invoice.invoiceNumber)}</p>
                    <p><strong>Order No:</strong> ${esc(orderNumber(order.id))}</p>
                    <p><strong>Order date:</strong> ${esc(formatDate(order.createdAt))}</p>
                    <p><strong>Invoice date:</strong> ${esc(formatDate(invoice.createdAt))}</p>
                    <span class="paid" style="background-color: ${order.isPaid ? "#15803d" : "#b45309"};">${order.isPaid ? "PAID" : isEmi ? "EMI PLAN" : "PAYMENT DUE"}</span>
                </div>
            </div>

            <div class="details">
                <div class="details-box">
                    <h3>BILL TO</h3>
                    <p><strong>${esc(order.user?.name || shipping.name || "Customer")}</strong></p>
                    <p>${esc(order.user?.email || "")}</p>
                    ${order.user?.phoneNumber ? `<p>${esc(order.user.phoneNumber)}</p>` : ""}
                </div>
                <div class="details-box">
                    <h3>SHIP TO</h3>
                    ${shipping.name ? `<p><strong>${esc(shipping.name)}</strong></p>` : ""}
                    <p>${esc(shipping.street || "")}</p>
                    ${cityLine ? `<p>${esc(cityLine)}</p>` : ""}
                    ${shipping.phone ? `<p>Phone: ${esc(shipping.phone)}</p>` : ""}
                </div>
                <div class="details-box">
                    <h3>PAYMENT</h3>
                    <p><strong>Method:</strong> ${esc(paymentMethod)}</p>
                    ${showTransaction ? `<p><strong>Transaction ID:</strong> ${esc(order.transactionNumber)}</p>` : ""}
                    <p><strong>Status:</strong> ${order.isPaid ? "Paid" : isEmi ? "Paying in installments" : isCod ? "Pay on delivery" : "Awaiting verification"}</p>
                </div>
            </div>

            <table class="items">
                <thead>
                    <tr>
                        <th style="width: 52%;">Item</th>
                        <th class="num" style="width: 10%;">Qty</th>
                        <th class="num" style="width: 18%;">Unit price</th>
                        <th class="num" style="width: 20%;">Total</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>

            <table class="totals">
                <tbody>
                    <tr><td>Subtotal</td><td class="num">${tk(subtotal)}</td></tr>
                    ${
                      discountAmount
                        ? `<tr><td>Discount${order.couponCode ? ` <span class="coupon">${esc(order.couponCode)}</span>` : ""}</td><td class="num">&minus;${tk(discountAmount)}</td></tr>`
                        : ""
                    }
                    <tr><td>Delivery</td><td class="num">${tk(order.deliveryFee || 0)}</td></tr>
                    <tr class="grand"><td>Grand total</td><td class="num">${tk(order.orderTotal)}</td></tr>
                </tbody>
            </table>

            <div class="footer-section">
                <p>Thank you for shopping with ${esc(SITE_NAME)}. This invoice covers ${totalItems} item${totalItems === 1 ? "" : "s"}.</p>
                <p>Questions about this invoice? Call ${esc(SUPPORT_PHONE_DISPLAY)} or email ${esc(SUPPORT_EMAIL)}.</p>
            </div>
        </div>
    </body>
    </html>
    `;
}

export async function generatePdfBuffer(invoice) {
  const htmlContent = generateInvoiceHtml(invoice);

  const browser = await launchBrowser();

  // Always close Chrome, even when rendering fails, so processes don't leak.
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    // The invoice is fully self-contained; block any network request so
    // nothing in the content can make the server fetch a URL.
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().startsWith("data:") || request.url() === "about:blank") request.continue();
      else request.abort();
    });
    await page.setContent(htmlContent, { waitUntil: "load", timeout: 20000 });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "10mm", bottom: "10mm", left: "6mm", right: "6mm" },
    });
  } finally {
    await browser.close();
  }
}
