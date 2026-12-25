# Deploy, in this order (keep all.csv in GitHub until step 3)

1. Cloudflare > your Pages project > Settings > Variables and Secrets: add OWNER_EMAIL (your Google email) and ADMIN_KEY (a long passphrase, 16+ characters), both as Secret.
2. GitHub > Add file > Upload files: drag in everything from the unzipped folder, keeping the folders. Commit. Wait 3 minutes.
3. Open your website and check that the college list appears. This copies the list into the private database. Then delete all.csv in GitHub (open the file > trash icon > Commit).
4. GitHub > Settings > Pages: make sure GitHub Pages is OFF.
5. Test: sign in, pay, check the green tick. To test cheaply, set the price to 1 on /admin, pay, then set it back to 499 straight away.
6. Cloudflare > Deployments: delete every OLD deployment (... > Delete). Old ones still serve all.csv and the old price.
7. Razorpay > Webhooks: URL https://seatwise-u4d.pages.dev/api/webhook, events payment.captured, order.paid, refund.processed. Put the same secret text in Cloudflare as RAZORPAY_WEBHOOK_SECRET, then retry the deployment.
8. GitHub > Settings > Code security: turn on Secret scanning and Push protection.

## Daily use
Open https://seatwise-u4d.pages.dev/admin to change the price or upload a new all.csv. Do NOT put all.csv in GitHub again.

## Replace exposed keys (they were shared in chat)
Razorpay live key (then update Cloudflare), Google client secret, Supabase secret key.

## If the payment or Google window is blank after this update
Delete the Content-Security-Policy line in _headers on GitHub, commit, and report the error.

## Optional: remove all.csv from Git history (needs git and git-filter-repo)
    git clone --mirror https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
    cd YOUR-REPOSITORY.git
    git filter-repo --path all.csv --invert-paths
    git push --force https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git --all
Copies already cloned or forked stay with whoever has them. GitHub Support can clear cached views.
