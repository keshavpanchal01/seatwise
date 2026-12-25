# Seatwise – what you need to do (about 15 minutes)

Everything else is already built and connected. The website is `https://seatwise-u4d.pages.dev`.
Do these in order. Never paste your Razorpay Key Secret anywhere except the Cloudflare box in Step 4.

## Step 1 – New Razorpay keys (your old secret was shared in chat)
Razorpay Dashboard → Account & Settings → API Keys → **Regenerate Live Key**. Keep the new **Key ID** (starts `rzp_live_`) and **Key Secret** in a notepad.

## Step 2 – Upload to GitHub
Unzip this ZIP. In your GitHub repository click **Add file → Upload files**, drag in everything from the unzipped folder (keep the `functions` and `lib` folders), then **Commit changes**.
(If it asks to replace files, yes. It must include `config.js`, which contains `API_BASE: '/api'`.)

## Step 3 – Create the database
Cloudflare dashboard → **Storage & Databases → D1 SQL Database → Create database** → name it `seatwise-db` → Create.
Then: **Workers & Pages → your Pages project → Settings → Bindings → Add → D1 database** → Variable name: `DB` (capital letters) → choose `seatwise-db` → Save.
(The tables create themselves. Nothing to paste.)

## Step 4 – Paste your Razorpay credentials
Same project → **Settings → Variables and Secrets → Add**:
| Name | Type | Paste |
|---|---|---|
| `RAZORPAY_KEY_ID` | Text | your new Key ID (`rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | **Secret** | your new Key Secret |

## Step 5 – Start it
**Deployments → latest deployment → Retry deployment.** When it finishes, open `https://seatwise-u4d.pages.dev/api/` – it must say `"configured":true`. If it lists something under `missing`, repeat Step 3 or 4.

## Step 6 – Google (only if sign-in shows an error)
Google Cloud Console → APIs & Services → Credentials → your OAuth client → **Authorized JavaScript origins** → add `https://seatwise-u4d.pages.dev` → Save. (Consent screen: set to **In production**.) Can take up to a few hours to apply.

## Step 7 – Razorpay website approval
Live payments need your website approved in Razorpay: Account & Settings → Website and App Settings → add `https://seatwise-u4d.pages.dev`. Your Razorpay account must be fully activated.

## Step 8 – One real test
Open the site → click a locked row → Google sign-in → username → pay ₹10 → green ✓ appears. Sign out and in again: ✓ stays, no new payment. (Refund yourself in Razorpay if you wish.)

## Optional – extra safety net (recommended)
Razorpay → Account & Settings → **Webhooks → Add**: URL `https://seatwise-u4d.pages.dev/api/webhook`, events **payment.captured** and **order.paid**, a secret text of your choice. Then in Cloudflare add a **Secret** named `RAZORPAY_WEBHOOK_SECRET` with the same text and retry the deployment. Without it everything still works; it only helps if a buyer closes the browser right after paying.

## If something is wrong
- Red message on the Premium page → it names what's missing.
- "Payment checkout requires the Cloudflare Worker backend" → `config.js` on GitHub has an empty `API_BASE`; upload `config.js` from this ZIP.
- Daily data update: just replace `all.csv` in GitHub, as before.

## Commands (only if you prefer a terminal to GitHub's web upload)
Run inside a folder that holds this unzipped project (Node.js 22 or newer for the test).
```
node tests/backend.test.mjs
git clone https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git site
cp -r config.js lib functions tests DEPLOYMENT.md TESTING_REPORT.md site/
cd site
git add config.js lib functions tests DEPLOYMENT.md TESTING_REPORT.md
git commit -m "Fix Premium checkout"
git push
```
Replace YOUR-USERNAME/YOUR-REPOSITORY with your own repository.

## Testing a failed payment (no money is charged)
Open checkout, then close the window, or decline / let the UPI request expire. The Premium page must say it has not been activated, and no tick appears. Press Buy Premium to retry.

## After refunding a payment
A refund does not remove Premium by itself. In the D1 Console run (with the buyer's email):
```
UPDATE users SET premium=0, premium_at=NULL WHERE email='buyer@example.com';
```
