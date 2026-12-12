/* Every call is same-origin. The browser never sees *.supabase.co, the anon key
   or the service key — all of that lives in the Pages Function env. */

const API = "/api";
const QUEUE = "mth_queue";

const HEADERS = { "Content-Type": "application/json" };

function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE) || "[]"); } catch { return []; }
}
function writeQueue(rows) {
  if (rows.length) localStorage.setItem(QUEUE, JSON.stringify(rows.slice(-25)));
  else localStorage.removeItem(QUEUE);
}

export function queueLogin(row) {
  writeQueue([...readQueue(), row]);
}

export function flushQueue() {
  const queued = readQueue();
  if (!queued.length) return;
  writeQueue([]);

  fetch(`${API}/log`, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify(queued),
  }).catch(() => writeQueue([...queued, ...readQueue()]));
}

/* { ok:true }
   { ok:false, reason:"bad_password" | "unknown_email" | "invalid" | "offline" |
                          "unreachable" | "rate_limited", http } */
export async function verifyLogin(email, password, page) {
  const body = { email, password, page: page || "webmail" };

  let res;
  try {
    res = await fetch(`${API}/login`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.warn("login network", err);
    queueLogin({ ...body, valid: false, reason: "offline" });
    return { ok: false, reason: "offline", http: "network" };
  }

  let data = null;
  try { data = await res.json(); } catch {}

  if (data && typeof data.ok === "boolean") {
    if (data.ok) flushQueue();
    return { ...data, http: res.status };
  }

  /* 429 without a JSON body still means throttle, not a broken deploy */
  if (res.status === 429) return { ok: false, reason: "rate_limited", http: 429 };

  console.warn("login bad response", res.status);
  queueLogin({ ...body, valid: false, reason: "unreachable" });
  return { ok: false, reason: "unreachable", http: res.status };
}

export async function verifyToken(token) {
  if (!token) return null;
  try {
    const res = await fetch(`${API}/rpc`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ fn: "verify_token", args: { p_token: token } }),
    });
    const value = await res.json();
    return typeof value === "string" && value ? value : null;
  } catch {
    return null;
  }
}
