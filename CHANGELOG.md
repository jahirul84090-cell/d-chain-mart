# Changelog

## 1.2.0 — storefront design

### Theme
- Body text now really uses the Jost font. (The project runs on Tailwind v4,
  which never read `tailwind.config.js`, so body text was falling back to the
  system font. The dead config file and the unused Roboto Slab download are
  removed.)
- Brand blue changed from `#2ea7f2` to `#0b72c4` so white text on it and blue
  text on white are readable (contrast 2.6:1 → 4.9:1). It is one variable,
  `--primary` in `src/app/globals.css`. A lighter `brand-light` is used on
  dark surfaces (footer, dark banners).
- 63 hard-coded colour values replaced with theme tokens; one neutral grey
  scale instead of two; dead dark-mode classes removed; the smallest text
  sizes raised; one keyboard focus style; "reduce motion" respected.
- Header shadows that used an invalid colour function now render.

### Product card (one card everywhere)
- "Add to Cart" adds to the cart. Products with colour/size open the quick
  view ("Choose Options"). Already added shows "In Cart".
- Wishlist button always visible (it was hover-only, so unreachable on
  phones). Square image, discount and "Sold out" badges, "Only N left".
- Two cards per row on phones. Category pages use the same card.

### Homepage
- New banner: text beside the whole product photo (was a cropped photo
  90% of the screen tall). Categories are one swipeable row under it.
- One heading style with "View all" links. Empty sections are hidden.
- Deals: the two small deals are now links (they were not clickable).
- Loading placeholders match the real layout.

### Other
- Footer is shorter on phones; room left for the bottom navigation so it no
  longer covers the end of the page.
- Cart: currency sign on line totals, colour name shown, summary no longer
  slides under the header, labelled buttons.
- Removed unused packages: framer-motion, tailwindcss-animate.

## 1.1.0 — guest cart, EMI orders, product page

### Cart
- Visitors can add to cart and use Buy Now without an account. The guest cart
  is kept in the browser, re-priced by the server, and merged into the account
  cart at sign-in. Checkout still requires an account.

### Shop listing
- Every page of All Products is rendered on the server (`/allproducts?page=N`)
  with its own canonical, prev/next links and item list data. Filtered and
  sorted views are `noindex`; a page past the last one is a 404.

### EMI
- When the down payment is recorded the loan gets a normal order, so EMI sales
  appear in the order list, the invoice and the customer's order history.
- Dashboard revenue = paid orders + money actually collected on loans
  (refunds subtracted). EMI orders cannot be cancelled or marked paid by hand.
- Existing active loans: `npm run db:backfill -- --emi-orders`.

### Product page
- Design: real brand and SKU, rating hidden until there is a review (click
  goes to reviews), "Only N left" instead of the exact stock count, saving
  shown in taka, full short description, specification table, phone buy bar
  above the bottom navigation, review photos open in their own lightbox,
  return days taken from site settings.
- SEO: description fallback with price, breadcrumb markup identical to the
  visible breadcrumb, sale price tags for Facebook/WhatsApp, brand tag,
  colour/size only stated when there is exactly one, wrong `mpn` removed,
  headings for the details, specification and review sections.

## 1.0.0 — production hardening

### Security
- Google sign-in can no longer take over, or be pre-empted by, an unverified
  password sign-up for the same email; unverified Google emails are refused.
- Rate limits on sign-in, sign-up, OTP, password reset, contact form, order
  placement, reviews, loan applications, loan uploads and invoice PDFs.
- Sign-in, sign-up, OTP and password-reset answers no longer reveal which
  emails are registered. OTP codes are stored hashed and attempts are counted
  atomically. Changing or resetting a password signs out every device.
- Security headers on every response: Content-Security-Policy, HSTS,
  X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy.
- Product descriptions are sanitised when saved and again when shown.
- Hidden products are no longer returned by the public product endpoints, and
  a GET no longer changes the view counter.
- Uploads are validated by file content instead of the browser's MIME type;
  file names are generated on the server.
- National ID numbers are stored encrypted (AES-256-GCM) and masked for the
  customer; cost price and profit figures are never sent to customers.
- Inventory endpoints require a staff role. Email templates and invoices
  escape customer-supplied text. Open-redirect and regex-crash fixes.
- Next.js updated to 15.5.29 (fixes the critical advisories); unused
  packages removed.

### Orders and checkout
- Orders keep their own copy of the delivery address, recipient and payment
  method, so editing an address never changes an old order or invoice.
- Double submits cannot create two orders (idempotency key); a changed price
  or delivery fee is shown to the customer before the order is placed.
- "Buy Now" orders only that item and leaves the rest of the cart alone.
- Customers can cancel a pending, unpaid order; stock is returned.
- A customer can hold at most 5 unconfirmed orders at a time.
- Order note, courier name and tracking number. Status changes follow fixed
  rules and email the customer.
- Cost, revenue and profit are saved on every order line; every stock change
  is written to the stock ledger.
- Manual (counter) orders validate input, take stock and produce a real invoice.
- Order emails and invoice PDF rebuilt with the store's real name, address,
  contact details and BDT amounts.
- Customer orders are placed at `POST /api/orders` (the old path still works).

### EMI / loans
- Approving a loan reserves the product; rejecting, cancelling or an expired
  approval returns it.
- Payments are recorded with the loan row locked, so the same money cannot be
  applied twice. Installments cannot be paid before the down payment.
- Installments add up exactly to the amount owed (the last one takes the
  rounding remainder).
- Overdue uses the grace period, applies the late fee once, and "due today"
  is not overdue. A daily job (`/api/cron/loans`) handles overdue marking,
  reminders and lapsed approvals.
- Waive/reset/adjust re-check the loan status; resets are recorded as refunds;
  every staff action is written to an audit log shown on the loan.
- Plans, rates, fees, grace period, down payment window and payment
  instructions are editable in the dashboard.
- Customers choose size/colour, see how to pay, and can cancel before the
  first payment. Limits on open applications per customer.
- Profit figures are saved on approval. Admin screen bugs fixed (late fee
  field, approve dialog total, schedule preview).

### Storefront and admin
- Product cards link their image, show the main image and no longer run a
  carousel per card. Correct "Showing X–Y" count; rating filter and review
  ratings only use approved reviews; approving a review refreshes the page.
- Fixed broken links and redirects, currency sign in the cart, stray text in
  the mini cart and quick view, footer social links and address.
- Product form: buying price, brand, SKU, barcode, SEO title/description;
  Cancel buttons no longer submit. Category dialogs fixed; deleting a
  category or payment method that is in use gives a clear message.
- Dashboard totals are calculated by the database and use one revenue rule
  (paid, not cancelled). Payment methods that are switched off stay visible
  to staff. Media library, manual invoice and inventory report fixes.

### SEO
- Renamed product/category URLs redirect permanently to the new address.
- Missing or empty-past-the-end category pages return a real 404; empty
  categories are not indexed; category descriptions are unique.
- Product structured data: brand, GTIN, SKU, return fees, valid review dates.
- Homepage: visible H1, FAQ text identical to the FAQ page (FAQ structured
  data only on /faq). Reviews stay in the page HTML.
- One source for the store's name, URL, phone, email and address
  (`src/lib/site.js`) used by pages, structured data, emails and invoices.
- Search Console / Bing verification and Google Analytics via environment
  variables.

### Maintenance
- Prisma migration `20261113000000_production_hardening` and a one-off
  `npm run db:backfill`.
- Unit tests (`npm test`), lint runs during the build, dead files removed.
