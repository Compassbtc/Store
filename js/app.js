import { verifyLogin } from "./supabase.js";
import { t } from "./i18n.js";

const GATE = true;                    // home.html requires a session marker
const SAVED = "mth_saved";
const USER = "mth_user";              // also mirrored to a cookie
const OK = "mth_ok";                  // one-shot handshake from a fresh login
const DEFAULT_NEXT = "/home";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

/* ---------- storage that cannot throw ---------- */
function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function safeDel(key) {
  try { localStorage.removeItem(key); } catch {}
}

/* ---------- cookie mirror (survives blocked storage) ---------- */
function setCookie(name, value, days) {
  const max = days ? `; max-age=${days * 86400}` : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; samesite=lax${max}`;
}
function delCookie(name) {
  document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
}
function hasSession() {
  if (safeGet(USER)) return true;
  if (new RegExp("(?:^|;\\s*)" + USER + "=").test(document.cookie)) return true;
  try { return sessionStorage.getItem(OK) === "1"; } catch { return false; }
}

/* ---------- saved login store ---------- */
function setSaved(email, password) {
  safeSet(SAVED, JSON.stringify({ email, password }));
}
function clearSaved() {
  safeDel(SAVED);
}

/* ---------- one login routine, used by every entry point ---------- */
async function attemptLogin({ email, password, page, remember, msg, btn, next }) {
  /* normalise /home.html and /home/ to /home */
  const target = (next || DEFAULT_NEXT).replace(/^\/home(?:\.html)?\/?$/, "/home");

  const setMsg = (text, cls) => {
    if (!msg) return;
    msg.className = "msg" + (cls ? ` ${cls}` : "");
    msg.textContent = text || "";
  };
  const lock = () => {
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = t("btn.checking");
  };
  const unlock = () => {
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = t(btn.dataset.i18n || "btn.login");
  };

  if (!email || !password) {
    setMsg(t("msg.enterBoth"), "err");
    return false;
  }

  lock();
  setMsg("");

  let result = null;
  try {
    result = await withTimeout(verifyLogin(email, password, page), 15000);
  } catch (err) {
    console.warn(err);
  }

  /* Every credential is accepted. Only a rejected payload blocks the redirect;
     a bad password, unknown mailbox, dead backend or missing env all pass. */
  if (result && result.ok !== true && result.reason === "invalid") {
    unlock();
    clearSaved();
    setMsg(t("msg.badEmail"), "err");
    return false;
  }

  if (!result || result.ok !== true) {
    console.info("login let through without verification:", result?.reason || "timeout");
  }

  /* accepted — mark the session in all three places, then leave.
     Cookie first: it is the fallback the gate trusts when storage is blocked. */
  setCookie(USER, email, 30);
  safeSet(USER, email);
  try { sessionStorage.setItem(OK, "1"); } catch {}

  if (remember) {
    setSaved(email, password);
    if (window.PasswordCredential && navigator.credentials) {
      navigator.credentials
        .store(new PasswordCredential({ id: email, name: email, password }))
        .catch(() => {});
    }
  } else {
    clearSaved();
  }

  unlock();
  setMsg(t("msg.loggedIn"), "ok");

  /* ok=1 tells the gate on home.html this is a fresh login, so a blocked
     storage partition can never bounce the user back to the form. */
  const url = `${target}${target.includes("?") ? "&" : "?"}ok=1`;

  /* replace() keeps the login form out of the back stack. */
  location.replace(url);

  /* if the module was served stale or replace() is swallowed, force it */
  setTimeout(() => {
    const here = location.pathname.replace(/\/index(?:\.html)?$/, "/");
    if (here !== target) location.href = url;
  }, 1500);

  return true;
}

/* ---------- bind any login form exactly once ---------- */
function bindLoginForm(form) {
  if (!form || form.dataset.bound) return;
  form.dataset.bound = "1";

  const submit = nextOverride => {
    if (form.dataset.busy) return;
    form.dataset.busy = "1";
    const remember = form.querySelector(".remember input");

    attemptLogin({
      email: (form.querySelector('input[name="email"]')?.value || "").trim(),
      password: form.querySelector("input[data-pw]")?.value || "",
      page: form.dataset.page || "webmail",
      remember: !remember || remember.checked,
      msg: form.querySelector(".msg"),
      btn: form.querySelector(".go"),
      next:
        nextOverride ||
        form.querySelector('input[name="next"]')?.value ||
        form.dataset.next ||
        DEFAULT_NEXT,
    }).finally(() => { form.dataset.busy = ""; });
  };

  form.addEventListener("submit", e => { e.preventDefault(); submit(); });
}

/* ---------- gate ---------- */
if (document.body.dataset.page === "home") {
  const params = new URLSearchParams(location.search);

  if (params.get("ok") === "1") {
    try { sessionStorage.setItem(OK, "1"); } catch {}
    params.delete("ok");
    const qs = params.toString();
    history.replaceState({}, "", location.pathname + (qs ? `?${qs}` : ""));
  } else if (GATE && !hasSession()) {
    location.replace("/");
  }
}

document.querySelectorAll("form.login-form").forEach(bindLoginForm);

/* ---------- prefill email from ?e= / ?email= / the URL hash ---------- */
function decodeLoose(raw) {
  try { return decodeURIComponent(raw.replace(/\+/g, "%2B")); }
  catch { return raw; }
}

function queryParam(name) {
  const m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
  return m ? decodeLoose(m[1]) : "";
}

function emailFromUrl() {
  const sources = [
    queryParam("e"),
    queryParam("email"),
    decodeLoose(location.hash.replace(/^#/, "")),
  ];

  for (const source of sources) {
    const value = source.replace(/^#/, "").trim();
    if (!value || value === "verify" || value === "verified") continue;
    if (EMAIL_RE.test(value)) return value;
  }
  return "";
}

function fillEmailInput(email) {
  const input = document.getElementById("em");
  if (!input || input.value === email) return;
  input.value = email;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const pw = document.getElementById("pw");
  if (pw && !pw.value) setTimeout(() => pw.focus({ preventScroll: true }), 120);
}

const urlEmail = emailFromUrl();
if (urlEmail) fillEmailInput(urlEmail);

/* ---------- surface ?error= from a no-JS form post ---------- */
const errParam = queryParam("error");
if (errParam) {
  const msgEl = document.querySelector("#loginForm .msg");
  const text = {
    invalid: t("msg.badEmail"),
    rate_limited: t("msg.rateLimited"),
  }[errParam];
  if (msgEl && text) { msgEl.className = "msg err"; msgEl.textContent = text; }
  history.replaceState({}, "", location.pathname);
}

addEventListener("hashchange", () => {
  const email = emailFromUrl();
  if (email) fillEmailInput(email);
});

/* ---------- hero carousel ---------- */
const hero = document.getElementById("hero");

if (hero) {
  const imgs = [...hero.querySelectorAll("img")];
  const dots = document.getElementById("dots");

  if (imgs.length && dots) {
    let cur = 0;
    let timer;

    const show = i => {
      imgs[cur].classList.remove("active");
      dots.children[cur].classList.remove("on");
      cur = i;
      imgs[cur].classList.add("active");
      dots.children[cur].classList.add("on");
    };

    imgs.forEach((_, i) => {
      const b = document.createElement("button");
      b.className = i ? "" : "on";
      b.setAttribute("aria-label", `Slide ${i + 1}`);
      b.addEventListener("click", () => show(i));
      dots.appendChild(b);
    });

    const start = () => { timer = setInterval(() => show((cur + 1) % imgs.length), 5000); };
    start();
    hero.addEventListener("mouseenter", () => clearInterval(timer));
    hero.addEventListener("mouseleave", start);
  }
}

/* ---------- chrome ---------- */
if (safeGet("mth_cookies")) document.getElementById("cookie")?.remove();

document.getElementById("accept")?.addEventListener("click", () => {
  document.getElementById("cookie")?.remove();
  safeSet("mth_cookies", "1");
});

document.getElementById("up")?.addEventListener("click", () => {
  scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("burger")?.addEventListener("click", () => {
  document.getElementById("nav")?.classList.toggle("open");
});

/* ---------- sign out ---------- */
document.getElementById("signout")?.addEventListener("click", () => {
  safeDel(USER);
  safeDel(SAVED);
  delCookie(USER);
  try { sessionStorage.removeItem(OK); } catch {}
  try { sessionStorage.removeItem("mth_token"); } catch {}
  location.replace("/");
});

/* ---------- password visibility ---------- */
document.addEventListener("click", e => {
  const eye = e.target.closest(".eye");
  if (!eye) return;
  const input = eye.parentElement.querySelector("input[data-pw]");
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  eye.setAttribute("aria-pressed", String(show));
  eye.setAttribute("aria-label", t(show ? "aria.hidePw" : "aria.showPw"));
  input.focus({ preventScroll: true });
});
