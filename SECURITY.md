# Seatwise security report (25 December 2026)

## Found and fixed
| # | Severity | Problem | Fix |
|---|---|---|---|
| 1 | Critical | all.csv downloadable by anyone from the website | List moved to the private D1 database; public path blocked |
| 2 | Critical | Premium lock was only a blur; all rows were in the browser | Server sends filler for locked rows; search, filter and sort run on the server |
| 3 | High | Session token in browser storage, readable by scripts | HttpOnly, Secure, SameSite=Strict cookie; only its hash is stored |
| 4 | High | Sign-out did not invalidate the session | Session is deleted on the server |
| 5 | High | A refunded buyer kept Premium, and could re-send the old payment | Full-refund webhook removes it; a payment is applied only once |
| 6 | Medium | No Content-Security-Policy | Added; page script moved to app.js so inline scripts are blocked |
| 7 | Medium | Rate limits existed only in one server's memory | Sign-in, username, order, verify and owner limits are in the database |
| 8 | Medium | POSTs without an Origin header or with any content type were accepted | Both are now required |
| 9 | Medium | Request size was checked after reading the whole body | Checked while reading |
| 10 | Low | Unused browser-only sign-in path that trusted an unverified token | Removed |
| 11 | Low | Internal files (tests, server code, notes) downloadable from the site | Blocked |

New: price held in the database, changeable only on /admin, with a log of every change.
No secret keys were found in the project files supplied. Git history could not be checked (no repository access).

## How it works
- Browser: shows pages only. It holds no secret, no full list and no say over price or membership.
- Server (functions/, lib/): checks Google tokens, serves rows, creates and verifies payments.
- D1 database: users, sessions, orders, payments, price, college list.
- Owner access needs all three: the OWNER_EMAIL Google account, sign-in within 30 minutes, and ADMIN_KEY.

## Settings (Cloudflare > Variables and Secrets)
| Name | Type | Needed |
|---|---|---|
| RAZORPAY_KEY_ID | Text | yes |
| RAZORPAY_KEY_SECRET | Secret | yes |
| OWNER_EMAIL | Secret | for /admin |
| ADMIN_KEY | Secret, 16+ characters | for /admin |
| RAZORPAY_WEBHOOK_SECRET | Secret | for refunds and missed payments |
Binding: D1 database named DB. GitHub secrets: none needed. New tables create themselves. No site dependencies.

## Tests run
- tests/backend.test.mjs: 75 passed (Google, Razorpay and D1 simulated).
- Chromium, desktop, tablet and phone sizes, with the security headers on: 66 passed (Google and Razorpay replaced by stand-ins).
- Cloudflare local runtime (Wrangler): routing, first-time list import, blocked files.
- NOT tested: live Google, live Razorpay, your live Cloudflare account.

## Risks that remain
- The list has been public in GitHub and in older deployments. Copies may already exist.
- Any member can copy what they can see. The site's code can always be copied.
- Visitors can infer some locked values by combining filters and sorting. Rate limits slow this down.
- The security policy has not been tried against the live Google and Razorpay windows.
- Cloudflare's free plan allows about 10 ms of processing per request. Loading the list took about 10 to 20 ms here. If the list sometimes fails to load (Cloudflare error 1102), the paid Workers plan raises the limit.
- Sign-in does not use a one-time nonce. Read limits are per server, not global. No bot challenge; Cloudflare rate-limit rules need your own domain.
- This is not an independent penetration test.
