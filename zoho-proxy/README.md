# Zoho proxy (optional, Cloudflare Worker)
1. Zoho API Console (api-console.zoho.in) → Self Client → generate a code with scopes
   `ZohoBooks.invoices.READ,ZohoMail.messages.CREATE,ZohoMail.accounts.READ` → exchange for a refresh token.
2. Cloudflare → Workers → create worker, paste `worker.js`.
3. Add the secrets listed at the top of `worker.js`; set var `ALLOW_ORIGIN` = `https://flextool1.github.io`.
4. Put the worker URL in `drive-shim.js` as `ZOHO_PROXY`, commit, push.
