import { verifyLogin } from "./supabase.js";
import { t } from "./i18n.js";

const GATE = true;                  // home.html requires a verified session
const STRICT_EMAIL = false;         // false = any non-empty field is accepted
const SAVED = "mth_saved";
const USER = "mth_user";
const DEFAULT_NEXT = "home.html";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const MISCONFIGURED =
  "Login service isn't configured yet — SUPABASE_URL / SUPABASE_ANON_KEY are missing.";

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

/* t() with a fallback: survives a missing dictionary key. */
const tx = (key, fallback, vars) => {
  const value = t(key, vars);
  return !value || value === key ? fallback : value;
};

/* ---------- saved login store ---------- */
function setSaved(email, password) {
  localStorage.setItem(SAVED, JSON.stringify({ email, password }));
}
function clearSaved() {
  localStorage.removeItem(SAVED);
}

/* ---------- one login routine, used by every entry point ---------- */
async function attemptLogin({ email, password, page, remember, msg, btn, next }) {
  const target = next || DEFAULT_NEXT;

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
  if (STRICT_EMAIL && !EMAIL_RE.test(email)) {
    setMsg(t("msg.badEmail"), "err");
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

  if (!result) {
    unlock();
    setMsg(t("msg.offline"), "err");
    return false;
  }

  if (result.ok !== true) {
    unlock();
    clearSaved();

    const text =
      result.reason === "bad_password"  ? t("msg.badPassword") :
      result.reason === "invalid"       ? t("msg.badEmail") :
      result.reason === "unknown_email" ? t("msg.unknown") :
      result.reason === "offline"       ? t("msg.offline") :
      result.reason === "rate_limited"  ? t("msg.rateLimited") :
      result.reason === "misconfigured" ? tx("msg.misconfigured", MISCONFIGURED) :
      result.http === "network"         ? t("msg.offline") :
                                          t("msg.http", { code: result.http });

    setMsg(text, "err");
    return false;
  }

  // verified — only now do we mark the session and store anything
  localStorage.setItem(USER, email);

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
  setTimeout(() => location.assign(target), 400);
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
      next: nextOverride || form.dataset.next || DEFAULT_NEXT,
    }).finally(() => { form.dataset.busy = ""; });
  };

  form.addEventListener("submit", e => { e.preventDefault(); submit(); });
}

/* ---------- gate ---------- */
if (GATE && document.body.dataset.page === "home" && !localStorage.getItem(USER)) {
  location.replace("index.html");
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
  clearSaved();
  const msgEl = document.querySelector("#loginForm .msg");
  const text = {
    bad_password: t("msg.badPassword"),
    unknown_email: t("msg.unknown"),
    invalid: t("msg.badEmail"),
    unreachable: t("msg.offline"),
    rate_limited: t("msg.rateLimited"),
    misconfigured: tx("msg.misconfigured", MISCONFIGURED),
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
if (localStorage.getItem("mth_cookies")) document.getElementById("cookie")?.remove();

document.getElementById("accept")?.addEventListener("click", () => {
  document.getElementById("cookie")?.remove();
  localStorage.setItem("mth_cookies", "1");
});

document.getElementById("up")?.addEventListener("click", () => {
  scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("burger")?.addEventListener("click", () => {
  document.getElementById("nav")?.classList.toggle("open");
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
