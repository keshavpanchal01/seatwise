# How to put the new version live

Allow a quiet time: between steps 3 and 6 the site has no data.

## 1. Save your data first
Download `all.csv` and `1.csv` from GitHub to your computer. Keep two copies somewhere safe. **Do this before deleting anything.**

## 2. Make the repository private
GitHub > your repository > Settings > bottom of the page > Change visibility > Private. (You do not need a new repository.)

## 3. Change one Cloudflare setting, then replace the files
1. Cloudflare > Workers & Pages > your Seatwise project > Settings > Build. Set **Build command**: empty. **Build output directory**: `public`. Save.
2. In GitHub, delete **all** old files and folders.
3. Unzip the new package. In GitHub choose Add file > Upload files, drag in the **contents** of the unzipped folder (not the folder itself), and Commit.
4. Check that `public`, `functions` and `lib` appear at the top level. Files starting with a dot (`.gitignore`, `.env.example`) may be hidden on your computer; on a Mac press Cmd+Shift+. to show them.

## 4. Database
You need a Cloudflare **D1** database (free). If your project already has one bound as `DB`, **keep it**: existing customers keep their Premium.
If not: Storage & Databases > D1 > Create, name it `seatwise`. Then project > Settings > Bindings > Add > D1 > variable name `DB`.
Tables are created automatically.

## 5. Secrets
Project > Settings > **Variables and Secrets** > Add, type **Secret**. Enter them here only, never in GitHub.

| Name | What to enter |
|---|---|
| `RAZORPAY_KEY_ID` | Razorpay > Account & Settings > API Keys (start with **test** mode) |
| `RAZORPAY_KEY_SECRET` | shown when you generate that key |
| `OWNER_EMAIL` | your Google account email |
| `ADMIN_KEY` | a new long passphrase, 16+ characters |
| `RAZORPAY_WEBHOOK_SECRET` | another long random text (step 7) |

Then Deployments > latest > **Retry deployment**.

## 6. Upload your data
1. Google Cloud Console > APIs & Services > Credentials > your web client: your website address must be listed under "Authorised JavaScript origins".
2. Open `https://YOUR-SITE/admin`, sign in with Google, type your passphrase, press Open.
3. Upload `all.csv`, then `1.csv`.

## 7. Razorpay
1. Settings: turn **automatic payment capture** on.
2. Webhooks > Add: URL `https://YOUR-SITE/api/webhook`; secret: the same text as `RAZORPAY_WEBHOOK_SECRET`; events `payment.captured`, `order.paid`, `refund.processed`.

Test mode and live mode each need their own webhook.

## 8. Test the ₹499 purchase (free, in test mode)
1. In a private window, sign in with a Google account that is **not** the owner account.
2. Open Demand: you should see the lock.
3. Buy. Checkout must show ₹499. Use a test method from Razorpay's "test card / UPI details" help page.
4. Demand and Branch Analysis should open, and a receipt appears on the Premium page.
5. At `/admin` delete that test account, so it does not stay Premium.
6. Replace the two Razorpay values with **live** keys, add the live webhook, and Retry deployment.

## Updating the CSV files later
1. Open `/admin`, sign in, enter the passphrase.
2. Choose the new file and press its upload button. Same column names as today.
3. A wrong or damaged file is refused and the old data stays. A file less than half the old size asks you to confirm.
4. Mistake? Under Versions press **Roll back to this**. The last 5 of each file are kept.

No code changes and nothing to upload to GitHub.

## Backup and recovery
- Keep your original CSV files.
- Database: D1 has "Time Travel" point-in-time restore (see Cloudflare's D1 documentation). Monthly, also export with `npx wrangler d1 export seatwise --remote --output backup.sql`, and keep the file private: it contains customer emails.
- Bad deployment: Cloudflare > Deployments > an earlier one > Rollback. **Do not roll back to the old version**; it publishes your data again.
- Razorpay's dashboard is the independent record of every payment.

## Cloudflare settings worth turning on
- With your own domain: SSL "Full (strict)", Always Use HTTPS, DNSSEC, and a rate-limiting rule for `/api/*`. (These zone settings are not available on a `pages.dev` address.)
- Preview deployments: restrict access or disable them, and never give previews your live Razorpay keys.
- If visitors see error 1102 (CPU limit), upgrade to Workers Paid.
