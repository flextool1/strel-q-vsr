// Cloudflare Worker: lets the STREL-Q VSR page fetch Zoho Books invoices and send Zoho Mail.
// Secrets (set in Cloudflare, never in this file): ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN,
//   ZOHO_ORG_ID (Books organisation id), ZOHO_ACCOUNT_ID (Mail account id), ZOHO_FROM (sender address)
// Vars: ALLOW_ORIGIN = https://flextool1.github.io
const DC = "in"; // India data centre
let tok = null, exp = 0;
async function token(env) {
  if (tok && Date.now() < exp) return tok;
  const r = await fetch(`https://accounts.zoho.${DC}/oauth/v2/token`, { method: "POST",
    body: new URLSearchParams({ refresh_token: env.ZOHO_REFRESH_TOKEN, client_id: env.ZOHO_CLIENT_ID, client_secret: env.ZOHO_CLIENT_SECRET, grant_type: "refresh_token" }) });
  const j = await r.json(); if (!j.access_token) throw new Error("Zoho token refresh failed");
  tok = j.access_token; exp = Date.now() + (j.expires_in - 120) * 1000; return tok;
}
export default {
  async fetch(req, env) {
    const cors = { "Access-Control-Allow-Origin": env.ALLOW_ORIGIN, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST,OPTIONS", "Vary": "Origin" };
    const out = (o, c = 200) => new Response(JSON.stringify(o), { status: c, headers: { ...cors, "Content-Type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.headers.get("Origin") !== env.ALLOW_ORIGIN) return out({ error: "forbidden" }, 403);
    try {
      const { tool, input = {} } = await req.json(); const t = await token(env); const H = { Authorization: "Zoho-oauthtoken " + t };
      if (tool === "list_invoices" || tool === "get_invoice") {          // read-only Books lookups
        const base = `https://www.zohoapis.${DC}/books/v3/invoices`;
        const url = tool === "get_invoice" ? `${base}/${encodeURIComponent(input.invoice_id)}?organization_id=${env.ZOHO_ORG_ID}`
          : `${base}?organization_id=${env.ZOHO_ORG_ID}&` + new URLSearchParams({ invoice_number_contains: input.invoice_number || "", customer_name_contains: input.customer_name || "" });
        return out(await (await fetch(url, { headers: H })).json());
      }
      if (tool === "send_mail") {                                         // certificate to client
        const r = await fetch(`https://mail.zoho.${DC}/api/accounts/${env.ZOHO_ACCOUNT_ID}/messages`, { method: "POST", headers: { ...H, "Content-Type": "application/json" },
          body: JSON.stringify({ fromAddress: env.ZOHO_FROM, toAddress: input.to, subject: input.subject, content: input.content, mailFormat: "html" }) });
        return out(await r.json());
      }
      return out({ error: "unknown tool" }, 400);
    } catch (e) { return out({ error: String(e.message || e) }, 500); }
  }
};
