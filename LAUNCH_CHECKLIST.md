# Launch checklist

## Blockers: do not take real money until these are done
1. **Business details.** In `public/config.js` fill in `BUSINESS` (legal name, address, city, phone, grievance officer name and title, GSTIN if registered). E-commerce rules require these to be shown.
2. **The struck-through ₹999.** The old code in your repository charges ₹10, not ₹999. A "was" price that was never really charged can be a misleading advertisement. Amendments to the E-Commerce Rules taking effect on **1 January 2027** define "prior price" as the lowest price in the previous 30 days. Unless you really sold at ₹999 and a lawyer confirms you may show it, set `SHOW_REFERENCE_PRICE: false`.
3. **Other 2027 amendment duties.** Ask your CA or lawyer about them, including the dark-patterns self-audit declaration and National Consumer Helpline participation. These are not implemented.
4. **Legal form of the business.** Rule 4(1) of the E-Commerce Rules appears to require an e-commerce entity to be an incorporated company (or certain foreign entities). Ask whether this applies to you.
5. **Rotate keys** that were shared in a chat (noted in your earlier deployment file): Razorpay live key, Google client secret, Supabase secret key. Seatwise no longer uses Supabase or the Google client secret; delete or reset them.
6. **Data that was public.** `all.csv` and `1.csv` have been downloadable from a public repository. Making it private or deleting files does not remove copies already taken.
7. **Confirm the promises the policies make for you**, in `public/legal.js`: refund decision in 7 working days; refund started in 3 working days; 7-day "bought by mistake" requests; acknowledgement with ticket number in 48 hours (you must send this yourself); resolution in one month; accounts 18+; Premium lasts as long as the service is offered.
8. **Have a lawyer review the five policies.** They are drafts matched to what the code does, not legal advice or a certificate of compliance.

## Before announcing
- [ ] Cloudflare settings and variables done (DEPLOYMENT.md)
- [ ] Both CSV files uploaded at `/admin`
- [ ] Test-mode purchase works; both analysis pages unlock
- [ ] Razorpay automatic capture ON; live webhook added
- [ ] One real ₹499 purchase, then refunded, and Premium disappears
- [ ] 2-Step Verification on Google, GitHub, Cloudflare, Razorpay
- [ ] Repository private

## Ongoing
- Answer complaints within 48 hours and give a ticket number.
- If you suspect a breach: CERT-In expects reporting within 6 hours (incident@cert-in.org.in). CERT-In also has log-retention duties (180 days) that this project does not set up.
- DPDP Act duties mostly start around 13 May 2027. Review the Privacy Policy before then.
