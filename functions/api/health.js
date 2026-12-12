import { CORS, json, baseUrl, apiKey, sb } from "../_lib/supabase.js";

export const onRequestOptions = () => new Response("ok", { headers: CORS });

export const onRequestGet = async ({ env }) => {
  const out = { url_set: false, url_valid: false, key_set: false, db_reachable: false };

  try { baseUrl(env); out.url_set = true; out.url_valid = true; }
  catch { out.url_set = Boolean(env.SUPABASE_URL); }

  try { apiKey(env); out.key_set = true; } catch {}

  if (out.url_valid && out.key_set) {
    try {
      const res = await sb(env, "/rest/v1/webmail_accounts?select=id&limit=1");
      out.db_reachable = res.ok;
      out.db_status = res.status;
    } catch (err) {
      out.db_error = String(err.message || err).slice(0, 120);
    }
  }

  return json(out, 200);
};
