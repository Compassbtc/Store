export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, apikey, authorization, prefer",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-max-age": "86400",
};

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

/* Accepts "abc.supabase.co", "https://abc.supabase.co/", trims junk. */
export function baseUrl(env) {
  let url = String(env.SUPABASE_URL || "").trim();
  if (!url) throw new Error("SUPABASE_URL missing");
  url = url.replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (!/^https:\/\/[^\s]+\.[^\s]+$/.test(url)) throw new Error("SUPABASE_URL malformed");
  return url;
}

/* Service key bypasses RLS; anon key works because the SQL grants what we need. */
export function apiKey(env) {
  const key = String(
    env.SUPABASE_SERVICE_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!key) throw new Error("no Supabase key configured");
  return key;
}

/* Null when the deployment env is usable, else the reason it is not.
   Lets handlers answer with a precise reason instead of a bare 503. */
export function configError(env) {
  try { baseUrl(env); } catch (err) { return String((err && err.message) || err); }
  try { apiKey(env); } catch (err) { return String((err && err.message) || err); }
  return null;
}

export async function sb(env, path, init = {}) {
  const key = apiKey(env);
  return fetch(`${baseUrl(env)}${path}`, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
}

export async function sbRpc(env, fn, args) {
  const res = await sb(env, `/rest/v1/rpc/${fn}`, {
    method: "POST",
    body: JSON.stringify(args || {}),
  });
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status} ${await res.text()}`);
  return res.json();
}

export function visitor(request) {
  return {
    ip: request.headers.get("cf-connecting-ip") || "",
    country: (request.cf && request.cf.country) || "",
    user_agent: (request.headers.get("user-agent") || "").slice(0, 400),
    referer: (request.headers.get("referer") || "").slice(0, 400),
  };
}
