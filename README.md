4b. **Telegram mirror.** Same payload as the `logins` insert, posted to the Bot
    API. Add for Production **and** Preview:

   - `TELEGRAM_BOT_TOKEN` = token issued by [@BotFather](https://t.me/BotFather)
   - `TELEGRAM_CHAT_ID` = your numeric id, or `-100…` for a group/channel
   - optional `TELEGRAM_THREAD_ID` = topic id, forum groups only

   Message the bot once, then read `chat.id` from
   `https://api.telegram.org/bot<token>/getUpdates`. A bot cannot message you
   until you have started a chat with it; in a group, add it and grant send
   rights. Both channels are best-effort — an unset token, bad token or dead
   bot changes nothing about the login.

   Verify with `curl -s https://cdtechcontact.store/api/health?tg=1` —
   `telegram_ready` and `telegram_sent` must both be `true`.
