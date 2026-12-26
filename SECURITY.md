# Security notes

## What is protected, and how
- **Price:** fixed at 49900 paise in `lib/core.js`. Browser-sent amounts are ignored.
- **Premium:** granted only after the server checks Razorpay (signature, owner of the order, exact amount, INR, captured, not refunded). Checked on the server for every Demand and Branch Analysis request.
- **Data:** CSVs are not in the website. The college list and a summary of the rank file sit in the D1 database.
- **Sessions:** HttpOnly, Secure, SameSite=Strict cookie, 14 days, removed on logout.
- **Owner area:** your Google account, a sign-in under 30 minutes old, and the passphrase. Actions are logged. Use 2-Step Verification on the Google account; that is your second factor.

## Limits you should know
- **Demand can be worked out by hand from the free pages.** Demand is allotments ÷ closing rank × 100, and the free Cutoff and Ladder pages show both numbers. If that matters, decide whether to stop showing counts to free users.
- Free pages give rank results piece by piece; a determined person can collect them slowly. Rate limits are per server location and are not a full barrier.
- College list filters run over all records, so hidden values can be guessed by repeated filtering. Locked rows themselves are never sent.
- A Premium member can copy what they see.
- Website code in `public/` is visible to anyone.
- No independent penetration test has been done. No system is completely secure.

## Dependencies
The site has no third-party packages to patch. Turn on GitHub secret scanning and push protection if your plan offers it.

## If something leaks
Change the Razorpay keys, webhook secret and `ADMIN_KEY` in Cloudflare, then retry the deployment. To sign everyone out, run `DELETE FROM sessions;` in the D1 console.
