import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

// @sparticuz/chromium ships a Linux build for serverless hosts and has no
// browser to unpack anywhere else, so asking it for a path on Windows or macOS
// returns one that does not exist and the launch fails with ENOENT. Use it only
// where it belongs, and fall back to a Chrome the machine already has.
const SERVERLESS =
  !!process.env.AWS_LAMBDA_FUNCTION_VERSION ||
  !!process.env.AWS_EXECUTION_ENV ||
  !!process.env.VERCEL;

// Where Chrome or Edge normally lives, per platform. PUPPETEER_EXECUTABLE_PATH
// overrides all of it when a server keeps the browser somewhere else.
const LOCAL_BROWSERS = {
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    `${process.env.LOCALAPPDATA || ""}\\Google\\Chrome\\Application\\chrome.exe`,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: [
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/snap/bin/chromium",
  ],
};

export async function launchBrowser() {
  if (SERVERLESS) {
    return puppeteer.launch({
      args: chromium.args,
      defaultViewport: chromium.defaultViewport,
      executablePath: await chromium.executablePath(),
      headless: chromium.headless,
    });
  }

  const { existsSync } = await import("node:fs");
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    ...(LOCAL_BROWSERS[process.platform] || []),
  ].filter(Boolean);
  const executablePath = candidates.find((path) => existsSync(path));

  if (!executablePath) {
    throw new Error(
      "No Chrome found for making the PDF. Install Google Chrome, or set PUPPETEER_EXECUTABLE_PATH to the browser's path."
    );
  }

  return puppeteer.launch({
    executablePath,
    headless: true,
    // --no-sandbox is needed when the server runs as root, which is normal
    // inside a container.
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1200, height: 1600 },
  });
}

/**
 * Render self-contained HTML to a PDF buffer.
 *
 * The page is sealed off: no JavaScript, and every network request is blocked,
 * so nothing inside the content can make the server fetch a URL.
 */
export async function htmlToPdf(html, { landscape = false } = {}) {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().startsWith("data:") || request.url() === "about:blank") request.continue();
      else request.abort();
    });
    await page.setContent(html, { waitUntil: "load", timeout: 20000 });
    return await page.pdf({
      format: "A4",
      landscape,
      printBackground: true,
      margin: { top: "14mm", right: "12mm", bottom: "16mm", left: "12mm" },
    });
  } finally {
    await browser.close();
  }
}
