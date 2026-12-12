# MTH Cleaning — webmail replica

- `index.html` — cPanel-style webmail login
- `home.html` — storefront, reached after a verified login
- `functions/api/*` — Cloudflare Pages Functions. Supabase URL + key live only here.
- `supabase/` — schema, RLS, RPCs (`check_login`, `verify_token`), seed

## Deploy (Cloudflare Pages)

1. Apply the Supabase schema and put your real mailboxes in `webmail_accounts`.
   Both `check_login` and `verify_token` must exist before step 6 passes.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → this repo.
3. Framework preset **None**, build command **empty**, build output directory **`/`**.
4. Settings → Environment variables. Add **both** for Production **and** Preview:

   - `SUPABASE_URL` = `https://<ref>.supabase.co` (no trailing slash)
   - `SUPABASE_ANON_KEY` = anon/publishable key
   - optional `SUPABASE_SERVICE_KEY` = service_role key (bypasses RLS)

5. Save, then **redeploy**. Env vars only apply to builds made after they are saved.
6. Custom domains → Set up a custom domain → `cdtechcontact.store`.
7. SSL/TLS → Full (strict).
8. `curl -s https://cdtechcontact.store/api/health` — every flag must be `true`.

Wrong password → _Incorrect password._ Correct password → `home.html`.

Never put the URL or key in `js/`.

## Request budget

`_routes.json` limits Function invocation to `/api/*`, so page views, CSS, JS and images
cost zero of the 100,000/day Workers free quota. Only login, log-flush, rpc and health
calls count. Do not widen `include` — it will burn the quota on static assets.

## Optional: login rate limiting

```sh
wrangler kv namespace create LOGIN_RL
