import { CORS, json, baseUrl, apiKey, sb } from "../_lib/supabase.js";
import { sendTelegram, telegramReady } from "../_lib/telegram.js";

export const onRequestOptions = () => new Response("ok", { headers: CORS });

export const onRequestGet = async ({ request, env }) => {
  const out = {
    url_set: false,
    url_valid: false,
    key_set: false,
    db_reachable: false,
    telegram_bot_set: Boolean(env.TELEGRAM_BOT_TOKEN),
    telegram_chat_set: Boolean(env.TELEGRAM_CHAT_ID),
    telegram_ready: telegramReady(env),
  };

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

  /* ?tg=1 sends one real message, so you can confirm the bot, chat id and
     topic id actually line up. One Telegram call per invocation. */
  if (new URL(request.url).searchParams.get("tg") === "1" && out.telegram_ready) {
    out.telegram_sent = await sendTelegram(
      env,
      `<b>Health check</b>\n<i>${new Date().toISOString()}</i>`,
    );
  }

  return json(out, 200);
};
