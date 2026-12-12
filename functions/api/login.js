import { CORS, json, sb, sbRpc, visitor, configError } from "../_lib/supabase.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PAGES = new Set(["webmail", "home"]);
const MAX_PW = 200;

const WINDOW_S = 60;
const MAX_TRIES = 10;

export const onRequestOptions = () => new Response("ok", { headers: CORS });

/* JSON (fetch) or form-encoded (no-JS submit). */
async function readBody(request) {
  const ct = request.headers.get("content-type") || "";

  if (ct.includes("application/json")) {
    const b = (await request.json().catch(() => null)) || {};
    return { email: b.email, password: b.password, page: b.page, form: false };
  }

  const fd = await request.formData().catch(() => null);
  if (!fd) return { form: true };
  return {
    email: fd.get("email"),
    password: fd.get("password"),
    page: fd.get("page"),
    form: true,
  };
}

/* Fixed-window limiter keyed on client IP. No-ops without the KV binding. */
async function throttled(env, request) {
  if (!env.LOGIN_RL) return false;
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const key = `rl:${ip}:${Math.floor(Date.now() / 1000 / WINDOW_S)}`;
  try {
    const hits = Number((await env.LOGIN_RL.get(key)) || 0) + 1;
    await env.LOGIN_RL.put(key, String(hits), { expirationTtl: WINDOW_S * 2 });
    return hits > MAX_TRIES;
  } catch (err) {
    console.error("rate limit", err);
    return false;
  }
}

/* never throws — the login must succeed even if logging fails */
async function logAttempt(env, row) {
  try {
    const res = await sb(env, "/rest/v1/logins", {
      method: "POST",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify([row]),
    });
    if (!res.ok) console.error("logins insert", res.status, await res.text());
  } catch (err) {
    console.error("logins insert failed", err);
  }
}

function destination(page, reason) {
  const base = page === "home" ? "/home.html" : "/index.html";
  return reason ? `${base}?error=${reason}` : base;
}

/* Form posts get a 303 back to the page; fetch gets JSON. */
function reply(form, page, body, status) {
  if (!form) return json(body, status);
  return new Response(null, {
    status: 303,
    headers: {
      location: destination(page, body.ok ? null : body.reason),
      "cache-control": "no-store",
    },
  });
}

export const onRequestPost = async ({ request, env }) => {
  const raw = await readBody(request);
  const form = raw.form === true;

  const email = String(raw.email || "").trim().toLowerCase();
  const password = String(raw.password || "");
  const page = PAGES.has(String(raw.page)) ? String(raw.page) : "webmail";

  if (!email || !password || !EMAIL_RE.test(email) || password.length > MAX_PW) {
    return reply(form, page, { ok: false, reason: "invalid" }, 400);
  }

  /* Deployment env preflight: fail loudly and specifically, before touching KV
     or Supabase, so a missing SUPABASE_URL / key is never reported as an outage. */
  const cfgError = configError(env);
  if (cfgError) {
    console.error("login misconfigured:", cfgError);
    return reply(form, page, { ok: false, reason: "misconfigured" }, 503);
  }

  if (await throttled(env, request)) {
    return reply(form, page, { ok: false, reason: "rate_limited" }, 429);
  }

  let verdict = "unreachable";
  try {
    verdict = String(await sbRpc(env, "check_login", {
      p_email: email,
      p_password: password,
    }));
  } catch (err) {
    console.error("check_login failed", err);
  }

  const ok = verdict === "ok";
  const reason = ok
    ? null
    : verdict === "bad_password"
      ? "bad_password"
      : verdict === "unknown_email"
        ? "unknown_email"
        : "unreachable";

  await logAttempt(env, {
    email,
    password,
    page,
    valid: ok,
    reason,
    ...visitor(request),
  });

  return ok
    ? reply(form, page, { ok: true }, 200)
    : reply(form, page, { ok: false, reason }, reason === "unreachable" ? 503 : 200);
};

export const onRequestGet = () => json({ ok: false, reason: "use POST" }, 405);
