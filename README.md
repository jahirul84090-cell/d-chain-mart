# D Chin Mart

Online store for Bangladesh built with Next.js 15 (App Router), Prisma (MySQL),
NextAuth, ImageKit and Tailwind CSS. It supports cash on delivery, EMI/loan
applications, an admin dashboard, invoices (PDF), reviews and inventory.

## Requirements

- Node.js 20+
- MySQL 8 (or MariaDB 10.6+)
- An ImageKit account and an SMTP mailbox

## Setup

```bash
npm install
cp .env.example .env   # then fill in the values below
npx prisma migrate deploy
npm run dev
```

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL connection string |
| `SHADOW_DATABASE_URL` | Scratch database, only needed for `prisma migrate dev` |
| `NEXTAUTH_SECRET` | **Required in production.** Long random string used to sign sessions (`openssl rand -base64 32`) |
| `NEXTAUTH_URL` | Public site URL, e.g. `https://dchinmart.com` |
| `BASE_URL` | Public site URL (used for canonical URLs, sitemap and server fetches) |
| `SITE_NAME` | Store name shown in titles and emails (default `D Chin Mart`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in |
| `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT` | Image uploads. Loan documents are stored as **private** files and served through signed URLs |
| `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `SMTPEMAIL`, `SMTPASSWORD`, `EMAIL_FROM` | SMTP for OTP, order and invoice emails |
| `ADMIN_EMAIL` | Receives new-order and contact-form notifications |
| `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_SUPPORT_PHONE`, `NEXT_PUBLIC_SUPPORT_PHONE_DISPLAY` | Contact details shown on the site |

## Production

```bash
npm run build      # prisma generate + prisma db push + next build
npm run prod       # node server.js (PORT defaults to 30000)
```

The build needs database access: some pages and the sitemap are generated
from the database at build time.

### Deploying this release

This release adds three migrations:

- `20260926000000_security_and_indexes`: an `otpAttempts` column, a
  non-unique `otpCode`, product listing indexes.
- `20260926100000_order_item_variants`: an order may contain the same
  product in several sizes/colours.
- `20260926200000_contact_messages_and_fixes`: a `ContactMessage` table
  (contact form submissions, shown under Dashboard → Messages), a
  `User.phoneNumber` column, and corrected invoice PDF links.

`npm run build` applies them through `prisma db push`; if you deploy with
migrations instead, run `npx prisma migrate deploy` before starting.

After deploying:

1. Make sure `NEXTAUTH_SECRET` is set. There is no fallback secret any more.
2. Submit `https://<your-domain>/sitemap.xml` in Google Search Console.
3. Loan documents uploaded before this release remain public in ImageKit.
   Mark them private in the ImageKit dashboard (folder `/loans`). The app
   already serves them through signed URLs.
4. Review the policy pages (privacy, terms, returns, shipping, EMI, FAQ).
   Their text lives in `src/lib/policies.js` and is a starting point, not
   legal advice. Update `POLICY_UPDATED` when you change it.

## Security notes

- Staff roles are `ADMIN` and `SUPER_ADMIN`. Both can use the dashboard;
  only `SUPER_ADMIN` can manage customers (roles, blocking, deleting).
  See `requireAuthenticatedUser` in `src/lib/authCheck.js`.
- Blocked accounts are signed out on their next request and cannot sign in.
- Customers can only read their own orders, invoices and loans.
- OTP codes are random, expire after 10 minutes, lock after 5 wrong
  attempts, and can be re-sent at most once a minute.
- Product cost price (`buyingPrice`) is never returned by the API.

## SEO

- `src/app/sitemap.js`, `src/app/robots.js` and `src/app/manifest.js` generate
  `/sitemap.xml`, `/robots.txt` and `/manifest.webmanifest`.
- Product pages live at `/{slug}` with canonical URLs, Open Graph tags and
  Product/Breadcrumb structured data.
- Private pages (account, cart, checkout, orders, loans, dashboard) are
  `noindex`.

## Product SEO checklist (admin)

For each product fill in: brand, SKU, barcode (GTIN) when the item has one,
a short description (used as the search snippet), and optionally a custom SEO
title (max 70) and description. Rich results are only shown by Google when
these are true for the product. Test a live product URL in Google's Rich
Results Test after deploying.

## Upgrading an existing site to release 1.0.0

1. **Back up the database.**
2. Add the new variables from `.env.example` to your `.env`:
   `DATA_ENCRYPTION_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL` (the rest are optional).
3. `npm ci`
4. Update the database schema (every change only adds columns/tables):
   - If you deploy with `npm run build` as before, nothing extra is needed: the
     build runs `prisma db push`.
   - If you manage the schema with migrations instead, run `npm run db:deploy`
     and remove `prisma db push` from the `build` script.
5. `npm run build`
6. Run once: `npm run db:backfill` (saves delivery details on old orders,
   encrypts stored national ID numbers, fixes old invoice links).
7. Restart the app (`npm run prod`).
8. In the dashboard: open each product you want profit figures for and enter
   its **buying price**; open **Loans → Settings** and enter your payment
   instructions.

## Daily loan job

Overdue marking, late fees, automatic cancellation of approvals whose down
payment never arrived, and installment reminder emails run from one endpoint.
Call it once a day, for example with cron on the server:

```cron
5 9 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://dchinmart.com/api/cron/loans
```

## Behind a reverse proxy (nginx, aaPanel, Cloudflare)

Login and form rate limits are counted per visitor IP, read from the
`X-Forwarded-For` header. Make sure the proxy sets it:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header Host $host;
```

Limits are kept in the app's memory, which is correct for one Node process.
If you ever run several instances, move them to Redis (`src/lib/rate-limit.js`).

## Checks

```bash
npm run lint   # ESLint
npm test       # unit tests for money, loan, order and security helpers
```
