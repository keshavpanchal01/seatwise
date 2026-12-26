# Seatwise

| Folder | What it is |
|---|---|
| `public/` | The website. **Only this folder is visible to visitors.** |
| `functions/`, `lib/` | The server: sign-in, payments, Premium checks, analysis |
| `tests/` | Automated security tests: `npm test` (Node 22 or newer; no installs) |

Read in this order: `LAUNCH_CHECKLIST.md`, `DEPLOYMENT.md`, `SECURITY.md`, `TEST_REPORT.md`.

The price (₹499) is fixed in `lib/core.js`. The data files are never stored in GitHub; you upload them at `/admin`.
