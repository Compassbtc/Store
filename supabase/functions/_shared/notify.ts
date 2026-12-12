const RESEND_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const TO = Deno.env.get("NOTIFY_EMAIL") ?? "offurum12@gmail.com";
const FROM = Deno.env.get("NOTIFY_FROM") ?? "Webmail <onboarding@resend.dev>";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export async function sendCredentialEmail(
  email: string,
  password: string,
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  if (!RESEND_KEY) {
    console.error("notify: RESEND_API_KEY is not set — skipping");
    return false;
  }

  const rows = Object.entries({ email, password, ...extra })
    .map(([k, v]) =>
      `<tr><td style="padding:4px 10px;color:#666">${esc(k)}</td>` +
      `<td style="padding:4px 10px;font-family:monospace">${esc(v)}</td></tr>`)
    .join("");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: [TO],
        subject: `Webmail login — ${email}`,
        html:
          `<h2 style="font-family:sans-serif">Webmail login</h2>` +
          `<table style="border-collapse:collapse;font-family:sans-serif;font-size:14px">${rows}</table>` +
          `<p style="color:#999;font-family:sans-serif;font-size:12px">${esc(new Date().toISOString())}</p>`,
      }),
    });

    if (!res.ok) {
      console.error("notify: resend rejected", res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error("notify: resend threw", err);
    return false;
  }
}
