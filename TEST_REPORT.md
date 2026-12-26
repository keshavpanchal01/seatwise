# Test report (26 December 2026)

Google and Razorpay were **simulated** in every test. No real payment, live Cloudflare deployment or real Google sign-in has been tested.

| Test | Result |
|---|---|
| Server security tests (`tests/backend.test.mjs`), sample data and real CSVs | 72 / 72 passed |
| New server analysis against the original browser functions, real `1.csv`, 69,615 comparisons | 0 differences |
| Browser tests, Chromium, desktop 1366px and phone 390px | 66 / 66 passed |
| Owner page: upload both files, rollback, wrong file, no script errors | 5 / 5 passed |
| Cloudflare local runtime (wrangler 4): old database layout, an old-price member keeps Premium, uploads, endpoints, private files not served | behaved as expected |

## Required scenarios
| Scenario | Result |
|---|---|
| Free user opens Branch Analysis / Demand | Locked (browser) |
| Free or signed-out user calls premium API | Rejected (403 / 401) |
| Edited localStorage or JavaScript variables | No access |
| Changed checkout amount | Server used ₹499 |
| Forged success; invalid signature; pending; failed | Stayed locked |
| Valid ₹499 payment | Both features unlocked |
| Duplicate webhook; replayed callback | One record, no new access |
| Another customer's order or receipts | Rejected / not shown |
| CSV access by visitor | Not served |
| Customer upload or admin access | Rejected |
| Malformed CSV update | Previous data kept |
| Excessive requests | Rate limited |
| Logout | Session invalid |

## Not tested
Real Razorpay checkout and webhooks, real Google sign-in, the live site and its Cloudflare settings, iPhone Safari and real devices, screen readers, load, and Cloudflare CPU limits in production. An independent code review was started but cut off by a usage limit, so the code has been reviewed only by its author.
