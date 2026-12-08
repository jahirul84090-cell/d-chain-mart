import { existsSync } from "fs";
import puppeteer from "puppeteer-core";
import { escapeHtml, formatBdt } from "@/lib/format";

/**
 * Invoice PDF rendering.
 *
 * Invoices are financial documents that get emailed to customers, so this path
 * has to be deterministic and it has to fail loudly rather than produce a
 * damaged document.
 */

// ─── Rendering limits ─────────────────────────────────────────────────────────

const LAUNCH_TIMEOUT_MS = 30_000;
const RENDER_TIMEOUT_MS = 20_000;

// ─── Chromium resolution ──────────────────────────────────────────────────────

/**
 * Common locations for a system-installed Chrome or Chromium.
 *
 * Checked last, so a project-local browser always wins, but they cover the
 * ordinary Linux VM and Docker image where Chrome came from the package manager.
 */
const SYSTEM_CHROME_PATHS = [
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser",
  "/usr/bin/chromium",
  "/snap/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];

/**
 * Finds a Chromium this host can actually execute.
 *
 * The previous implementation went straight to `@sparticuz/chromium`, which
 * ships a single Amazon-Linux build (see its bin/ — al2023.tar.br). That binary
 * cannot run on Windows or on a normal Linux VM, so invoice generation only
 * worked on a Lambda-shaped host: everywhere else it failed inside Puppeteer
 * with a launch error that said nothing about the cause. The project also
 * depends on full `puppeteer` and runs `puppeteer browsers install chrome` in
 * postinstall, so a working browser is usually already present — it was simply
 * never used.
 *
 * Candidates are tried in order of specificity and each is confirmed to exist
 * on disk before being handed to Puppeteer.
 *
 * @returns {Promise<{executablePath: string, args: string[], source: string}>}
 */
async function resolveBrowser() {
  const attempted = [];

  // 1. Explicit operator override always wins.
  const override = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (override) {
    if (existsSync(override)) {
      return {
        executablePath: override,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
        source: "PUPPETEER_EXECUTABLE_PATH",
      };
    }
    attempted.push(`PUPPETEER_EXECUTABLE_PATH=${override} (not found)`);
  }

  // 2. The browser `puppeteer browsers install chrome` puts in the local cache.
  try {
    const { default: fullPuppeteer } = await import("puppeteer");
    const localPath = fullPuppeteer.executablePath();

    if (localPath && existsSync(localPath)) {
      return {
        executablePath: localPath,
        // Required in containers, harmless on a desktop.
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
        source: "puppeteer cache",
      };
    }
    attempted.push(`puppeteer cache (${localPath || "unresolved"})`);
  } catch (error) {
    attempted.push(`puppeteer cache (${error.message})`);
  }

  // 3. The serverless bundle. Correct on Amazon Linux / Lambda, wrong anywhere
  //    else, which is why it is no longer the first choice.
  try {
    const { default: chromium } = await import("@sparticuz/chromium");
    const serverlessPath = await chromium.executablePath();

    if (serverlessPath && existsSync(serverlessPath)) {
      return {
        executablePath: serverlessPath,
        args: chromium.args,
        source: "@sparticuz/chromium",
      };
    }
    attempted.push(`@sparticuz/chromium (${serverlessPath || "unresolved"})`);
  } catch (error) {
    attempted.push(`@sparticuz/chromium (${error.message})`);
  }

  // 4. A system install.
  for (const candidate of SYSTEM_CHROME_PATHS) {
    if (existsSync(candidate)) {
      return {
        executablePath: candidate,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
        source: "system chrome",
      };
    }
  }
  attempted.push("system chrome paths");

  // Naming what was tried turns a support ticket into a one-line fix.
  throw new Error(
    "No Chromium build is available to render the invoice. Run " +
      "`npx puppeteer browsers install chrome`, or set " +
      "PUPPETEER_EXECUTABLE_PATH to an existing Chrome binary. Tried: " +
      attempted.join("; ")
  );
}

// ─── Render serialisation ─────────────────────────────────────────────────────

/**
 * Renders run one at a time.
 *
 * Every call launches its own Chromium, which costs on the order of 100–300 MB
 * of resident memory. The app serves from a single long-lived Node process
 * (server.js), so two admins pressing "Generate invoice" together used to bring
 * up two browsers at once, and a burst could exhaust the box. Queueing keeps
 * peak memory at one browser regardless of how many requests arrive.
 *
 * The browser is still created and destroyed per render rather than pooled: a
 * crashed or wedged instance cannot then poison later requests, and invoice
 * generation is a low-frequency staff action where the launch cost does not
 * matter.
 */
let renderQueue = Promise.resolve();

function enqueue(task) {
  const result = renderQueue.then(task, task);

  // The chain must not stay rejected, or every later render inherits the
  // failure. Errors still reach the caller through `result`.
  renderQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

// ─── HTML ─────────────────────────────────────────────────────────────────────

function formatInvoiceDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  // Pinned locale. `toLocaleDateString()` with no argument follows the server's
  // locale, so the same invoice could read 3/9/2026 or 09/03/2026 depending on
  // the host — ambiguous on a document a customer may rely on.
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function generateInvoiceHtml(invoice) {
  const order = invoice.order ?? {};
  const items = Array.isArray(order.items) ? order.items : [];

  const orderTotal = Number(order.orderTotal) || 0;
  const deliveryFee = Number(order.deliveryFee) || 0;
  const subtotal = orderTotal - deliveryFee;
  const totalItems = items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0
  );

  const address = order.shippingAddress ?? null;
  // Joined after filtering, so a missing state or postcode does not leave
  // "Dhaka, , " printed on the document.
  const addressLine = address
    ? [address.city, address.state, address.zipCode].filter(Boolean).join(", ")
    : "";

  const primaryColor = "#0056b3";

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
        <style>
            /*
             * No webfont link. This document used to pull Roboto from
             * fonts.googleapis.com, which put an outbound HTTPS request in the
             * render path: on a host without egress the request stalled, and
             * because the page is committed at domcontentloaded the font
             * almost never arrived in time anyway — so the typography silently
             * varied between renders.
             *
             * The stack below is local-only and therefore deterministic. Note
             * that totals carry the Bengali taka sign (U+09F3) via formatBdt,
             * which needs a font that covers it: on a slim container install
             * fonts-noto-core / fonts-noto-bengali, or the symbol renders as a
             * blank box.
             */
            body {
                font-family: "Noto Sans Bengali", "Noto Sans", "DejaVu Sans",
                    "Liberation Sans", Arial, Helvetica, sans-serif;
                margin: 0;
                padding: 40px;
                color: #333;
                line-height: 1.5;
                font-size: 14px;
            }
            .container { max-width: 850px; margin: 0 auto; padding: 40px; border: 1px solid #e0e0e0; border-radius: 6px; }

            /* Header */
            .header-section {
                display: flex;
                justify-content: space-between;
                align-items: flex-end;
                margin-bottom: 50px;
                border-bottom: 3px solid ${primaryColor};
                padding-bottom: 20px;
            }
            .company-info h1 { margin: 0; font-size: 32px; color: ${primaryColor}; font-weight: 700; letter-spacing: 1px; }
            .company-info p { margin: 3px 0; font-size: 13px; color: #666; }
            .invoice-info { text-align: right; }
            .invoice-info h2 { margin: 0; color: #555; font-size: 20px; font-weight: 500; text-transform: uppercase; }
            .invoice-info p { margin: 4px 0; font-size: 14px; }

            /* Detail boxes */
            .details { display: flex; justify-content: space-between; margin-bottom: 40px; }
            .details-box {
                background-color: #f8f8f8;
                padding: 20px;
                border-radius: 4px;
                flex: 1;
                margin: 0 10px;
                border-left: 4px solid ${primaryColor};
            }
            .details-box:first-child { margin-left: 0; }
            .details-box:last-child { margin-right: 0; }
            .details-box h3 { margin: 0 0 10px; font-size: 15px; color: ${primaryColor}; font-weight: 700; }
            .details-box p { margin: 4px 0; font-size: 13px; }

            /* Items table */
            .table-container { width: 100%; border-collapse: collapse; margin-top: 30px; }
            .table-container th, .table-container td { text-align: left; padding: 15px 12px; border-bottom: 1px solid #f0f0f0; }
            .table-container th {
                background-color: ${primaryColor};
                color: #fff;
                font-weight: 500;
                text-transform: uppercase;
                font-size: 13px;
            }
            .table-container tr:nth-child(even) { background-color: #fafafa; }
            .numeric { text-align: right; }

            /* Totals */
            .total-section { width: 35%; margin-top: 20px; float: right; border: 1px solid #e0e0e0; border-radius: 4px; }
            .total-section td { padding: 12px; font-size: 14px; }
            .total-row { border-top: 1px solid #e0e0e0; }
            .total-row td:first-child { font-weight: 700; color: ${primaryColor}; }
            .total-row td:last-child { font-weight: 700; color: ${primaryColor}; font-size: 16px; background-color: #f0f8ff; }

            /* Footer */
            .footer-section {
                clear: both;
                text-align: center;
                margin-top: 80px;
                font-size: 12px;
                color: #777;
                border-top: 1px solid #e0e0e0;
                padding-top: 25px;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header-section">
                <div class="company-info">
                    <h1>BD STORE</h1>
                    <p>Dhaka, Bangladesh</p>
                </div>
                <div class="invoice-info">
                    <h2>Invoice</h2>
                    <p><strong>Invoice No:</strong> ${escapeHtml(invoice.invoiceNumber)}</p>
                    <p><strong>Order ID:</strong> ${escapeHtml(order.id)}</p>
                    <p><strong>Date:</strong> ${escapeHtml(formatInvoiceDate(order.createdAt))}</p>
                </div>
            </div>

            <div class="details">
                <div class="details-box">
                    <h3>Bill To</h3>
                    <p><strong>Name:</strong> ${escapeHtml(order.user?.name || "N/A")}</p>
                    <p><strong>Email:</strong> ${escapeHtml(order.user?.email || "N/A")}</p>
                </div>
                <div class="details-box">
                    <h3>Ship To</h3>
                    ${
                      address
                        ? `<p>${escapeHtml(address.street || "")}</p>
                           <p>${escapeHtml(addressLine)}</p>
                           ${address.country ? `<p>${escapeHtml(address.country)}</p>` : ""}`
                        : `<p>No shipping address on record.</p>`
                    }
                </div>
            </div>

            <table class="table-container">
                <thead>
                    <tr>
                        <th style="width: 50%;">Item Description</th>
                        <th style="width: 15%;" class="numeric">Qty</th>
                        <th style="width: 15%;" class="numeric">Unit Price</th>
                        <th style="width: 20%;" class="numeric">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${items
                      .map((item) => {
                        const quantity = Number(item.quantity) || 0;
                        const unitPrice = Number(item.pricePaid) || 0;

                        // The snapshot taken at checkout, not the live product
                        // row. Reading `item.product.name` meant a later rename
                        // in the catalogue rewrote the description on an invoice
                        // that had already been issued and emailed — the reason
                        // OrderItem.productSnapshot exists.
                        const description =
                          item.productSnapshot?.name ||
                          item.product?.name ||
                          "Item no longer available";

                        return `
                        <tr>
                            <td>${escapeHtml(description)}</td>
                            <td class="numeric">${quantity}</td>
                            <td class="numeric">${escapeHtml(formatBdt(unitPrice))}</td>
                            <td class="numeric">${escapeHtml(formatBdt(unitPrice * quantity))}</td>
                        </tr>`;
                      })
                      .join("")}
                </tbody>
            </table>

            <table class="total-section">
                <tbody>
                    <tr>
                        <td>Subtotal:</td>
                        <td class="numeric">${escapeHtml(formatBdt(subtotal))}</td>
                    </tr>
                    ${
                      deliveryFee > 0
                        ? `<tr>
                            <td>Delivery Fee:</td>
                            <td class="numeric">${escapeHtml(formatBdt(deliveryFee))}</td>
                           </tr>`
                        : ""
                    }
                    <tr class="total-row">
                        <td>Grand Total:</td>
                        <td class="numeric">${escapeHtml(formatBdt(orderTotal))}</td>
                    </tr>
                </tbody>
            </table>

            <div class="footer-section">
                <p>Thank you for your business. This invoice covers ${totalItems} item${totalItems === 1 ? "" : "s"} in total.</p>
                ${
                  process.env.SUPPORT_EMAIL || process.env.EMAIL_FROM
                    ? `<p>For any enquiries, please contact us at ${escapeHtml(
                        process.env.SUPPORT_EMAIL || process.env.EMAIL_FROM
                      )}.</p>`
                    : ""
                }
            </div>
        </div>
    </body>
    </html>
    `;
}

// ─── Entry point ──────────────────────────────────────────────────────────────

/**
 * Renders an invoice to a PDF buffer.
 *
 * @param {object} invoice Invoice row with its `order`, the order's `items`
 *                         (each carrying `productSnapshot`), `user` and
 *                         `shippingAddress`.
 * @returns {Promise<Buffer>}
 */
export async function generatePdfBuffer(invoice) {
  if (!invoice?.order) {
    throw new Error("Cannot render an invoice without its order.");
  }

  const htmlContent = generateInvoiceHtml(invoice);

  return enqueue(async () => {
    const { executablePath, args, source } = await resolveBrowser();

    // Every step is bounded. Without a timeout a wedged Chromium holds the
    // request open indefinitely — there is no ambient request deadline in the
    // custom server (server.js), so the socket simply hangs.
    const browser = await puppeteer.launch({
      args,
      executablePath,
      headless: true,
      timeout: LAUNCH_TIMEOUT_MS,
      acceptInsecureCerts: true,
    });

    // `finally`, not a trailing close: this runs inside a long-lived Node
    // process, so a render that throws would otherwise leak a Chromium process
    // on every failure until the box runs out of memory.
    try {
      const page = await browser.newPage();

      // domcontentloaded, because the document loads no external resource and
      // waiting for `load` would only add latency.
      await page.setContent(htmlContent, {
        waitUntil: "domcontentloaded",
        timeout: RENDER_TIMEOUT_MS,
      });

      return await page.pdf({
        format: "A4",
        printBackground: true,
        timeout: RENDER_TIMEOUT_MS,
      });
    } catch (error) {
      // Which browser was used is the first thing worth knowing when a render
      // fails on one host and not another.
      console.error(`Invoice render failed (browser from ${source}):`, error);
      throw error;
    } finally {
      await browser.close().catch((closeError) => {
        console.error("Failed to close the PDF browser instance:", closeError);
      });
    }
  });
}
