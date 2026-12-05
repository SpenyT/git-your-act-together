# Deploying

Production is **https://gityouracttogether.com**:

- **Web:** a static site on Cloudflare Pages (project `gityouracttogether`). It never sleeps.
- **Backend:** Supabase (database, auth, realtime, and the `fetch-ics`, `google-calendar` and `delete-account` Edge Functions).
- **Email:** Resend sends the magic-link emails.

After setup, every push to `main` that passes CI deploys by itself, in this order:

1. new migrations (`supabase db push`)
2. Edge Functions
3. the site

See the `deploy` job in `.github/workflows/ci.yml`. It stays off until the repo variable `DEPLOY_ENABLED` is `true`.

`supabase/config.jsonc` is for **local** development only. Production auth settings live in the Supabase dashboard. Never run `supabase config push` against production: it would set the site URL to localhost.

## One-time setup

### 1. Supabase project
1. On supabase.com, create a **New project**. Choose region **Canada (Central)** and save the database password.
2. Note these from **Project Settings**:
   - the project **ref**: the `xxxx` in `https://xxxx.supabase.co`
   - the **URL**
   - the **publishable key**
3. Create a personal access token at **Account → Access Tokens**.
4. From the repo root, apply the schema and deploy the function:
   ```sh
   npx supabase link --project-ref <ref>
   npx supabase db push --remote   # without --remote, CLI 3 pushes to the local database
   npx supabase functions deploy   # all of them: fetch-ics, google-calendar, delete-account
   ```
5. Set up URLs under **Authentication → URL Configuration**:
   - Site URL: `https://gityouracttogether.com`
   - Redirect URLs: `https://gityouracttogether.com`, `https://www.gityouracttogether.com`, `https://*.gityouracttogether.pages.dev`, `http://localhost:5173`

### 2. Cloudflare Pages
1. Go to **Workers & Pages → Create → Pages → Upload assets**, name the project `gityouracttogether`, and upload any folder. The first CI deploy replaces it.
2. Open the project → **Custom domains**, and add `gityouracttogether.com` and `www.gityouracttogether.com`. The domain is already on Cloudflare, so DNS sets itself up.
3. Both `gityouracttogether.com` and `www.gityouracttogether.com` serve the site (some share previews only work with `www`), so no redirect between them. Each one must be listed wherever an origin is allowed: Google's JavaScript origins, Supabase's redirect URLs, and `ALLOWED_ORIGIN` in `supabase/functions/_shared/auth.ts`.
4. Create an API token under **My Profile → API Tokens → Create Token → Custom**. Give it the permission *Account → Cloudflare Pages → Edit*.
5. Note your **Account ID**. It's in the right sidebar of the domain's overview page.

### 3. Google sign-in
1. In Google Cloud Console, open **APIs & Services → Credentials → Create OAuth client ID** and choose **Web application**.
   - Authorized JavaScript origins: `https://gityouracttogether.com` and `https://www.gityouracttogether.com`
   - Authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`
2. Under **Google Auth Platform → Branding**, set the app name `Git your act together`, logo, support email, home page `https://gityouracttogether.com`, privacy `/privacy` and terms `/terms`, and add `gityouracttogether.com` as an authorized domain. **Publish app**, then verify the domain in Search Console and submit the branding for verification. It only asks for email and profile, so review is quick.
3. In Supabase, go to **Authentication → Sign In / Providers → Google**, turn it on, and paste the client ID and secret.
4. Set the GitHub variable `VITE_GOOGLE_CLIENT_ID` to the client ID. The sign-in page then shows Google's own button, whose popup names `gityouracttogether.com`. Without it, the page falls back to Supabase's redirect, whose consent screen names `<ref>.supabase.co`.

### 4. Email (magic links)
Supabase's built-in mail only reaches members of your Supabase team, so everyone else needs Resend.
1. On resend.com, choose **Domains → Add** and enter `gityouracttogether.com`.
2. Add the DNS records it shows in Cloudflare DNS: SPF, DKIM and MX for the `send` subdomain. Set them to **DNS only**, not proxied.
3. Create an API key with sending access.
4. In Supabase, go to **Authentication → Emails → SMTP Settings** and enable custom SMTP:
   - host `smtp.resend.com`, port `465`
   - user `resend`, password = the API key
   - sender `login@gityouracttogether.com`, name `Git your act together`
5. Optionally, raise the email rate limit under **Authentication → Rate Limits**. The default is low.

### 5. GitHub
Go to **Settings → Secrets and variables → Actions**.

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `SUPABASE_ACCESS_TOKEN` | personal access token (step 1.3) |
| Secret | `SUPABASE_PROJECT_REF` | project ref |
| Secret | `SUPABASE_DB_PASSWORD` | database password |
| Secret | `CLOUDFLARE_API_TOKEN` | Pages token (step 2.4) |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | account ID |
| Variable | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| Variable | `VITE_SUPABASE_ANON_KEY` | publishable key (public by design; RLS protects the data) |
| Variable | `VITE_GOOGLE_CLIENT_ID` | Google OAuth client ID (public by design) |
| Variable | `VITE_TURNSTILE_SITE_KEY` | Turnstile site key (public by design; step 7) |
| Variable | `DEPLOY_ENABLED` | `true` (turns on the deploy job) |

Then rerun CI on `main`, or push a commit.

### 7. Security
Do steps 1 and 2 **before** deploying the branch that adds them. Without the key, calendar subscriptions fail. Without the dashboard secret, the captcha token is ignored.

1. **Calendar link key.** Subscription addresses are stored sealed with this key (see `supabase/functions/_shared/seal.ts`). Google Calendar access is sealed with it too:
   ```sh
   npx supabase secrets set CALENDAR_KEY="$(openssl rand -base64 32)" --project-ref <ref>
   ```
   Keep a copy in a password manager. If the key is lost or changed, every subscription has to be added again.
2. **Turnstile captcha on sign-in.** In Cloudflare, go to **Turnstile → Add widget**, enter `gityouracttogether.com`, and choose mode **Managed**. Put the site key in the GitHub variable `VITE_TURNSTILE_SITE_KEY`. In Supabase, go to **Authentication → Attack Protection → Bot protection**, choose Turnstile, and paste the secret key.
3. **Cookieless analytics.** In Cloudflare, open **Workers & Pages → gityouracttogether → Metrics → Web Analytics** and enable it. The site's CSP already allows its script.
4. **Auth settings** in **Authentication → Sign In / Providers → Email**: keep **Secure email change** on. Under **Sessions**, optionally set an inactivity timeout, e.g. 30 days.
5. **Security log.** Account and calendar events are recorded in `private.audit_log`, which the API can't reach. Read it in the SQL editor with `select * from private.audit_log order by at desc;`. The `actor` column is an HMAC of the user id, so it's the same code for the same person but can't be turned back into an id or email. Rows expire after 90 days.
6. **Function logs** (**Edge Functions → Logs**) get one JSON line per failure, `{fn, status, reason, ms}`, with no user, IP or address. Supabase's own gateway logs still record request IPs; that's the platform, not this app.

Headers (HSTS, nosniff, referrer and permissions policies, `frame-ancestors`) are in `web/static/_headers`. The rest of the Content-Security-Policy is in `kit.csp` in `web/vite.config.ts`. A new third-party script or API has to be added there, or the browser blocks it.

### 8. Connect Google Calendar
The **Connect Google Calendar** button uses the same OAuth client as Google sign-in, and shows only when `VITE_GOOGLE_CLIENT_ID` is set. It asks for two permissions, neither of which shows event details:
- `calendar.freebusy`: when the person is busy
- `calendar.calendarlist.readonly`: the names of their calendars

1. In Google Cloud Console, go to **APIs & Services → Library**, and enable **Google Calendar API**.
2. Under **Google Auth Platform → Data Access → Add or remove scopes**, add `https://www.googleapis.com/auth/calendar.freebusy` and `https://www.googleapis.com/auth/calendar.calendarlist.readonly`. Save.
3. Give the functions the client's credentials. These are the same ID and secret as in Supabase's Google provider:
   ```sh
   npx supabase secrets set GOOGLE_CLIENT_ID=<client id> GOOGLE_CLIENT_SECRET=<client secret> --project-ref <ref>
   ```
4. **Check the Verification Center** under **Google Auth Platform**. Google lists both scopes as non-sensitive, so no scope review is needed: once the branding is verified (step 3 of Google sign-in), connecting shows no "unverified app" warning and has no user cap.

If Google ever reclassifies a scope as sensitive, the Verification Center asks for:
- why each scope is needed: "to subtract the user's busy time from the work hours we plan; we read free/busy only, never events"
- a short screen recording of connecting, from the button through the consent screen to busy time showing in the app
- the privacy policy's Limited Use statement, which `/privacy` already has

Until then, connecting would show a "Google hasn't verified this app" warning (*Advanced → Go to…* continues) and only the first 100 people could connect. Sign-in with Google isn't affected, and links pasted into "Or subscribe by address" work for everyone either way.

### 9. Optional end-to-end encryption
Nothing to set up: no secret, no setting. The migration `20261207000000_vault.sql` adds the `vault` table and deploys with the rest. Data is already protected (HTTPS, row-level security); this is an extra layer. Every user is asked once on their next sign-in whether to add a passphrase to their text; skipping changes nothing for them.

What to know when running it:
- **The server holds only wrapped keys.** `vault` stores the user's data key encrypted by their passphrase and by their recovery key. Neither can be reset from here. A user who loses both can only use **Reset encrypted data** on the unlock screen, which deletes their courses, items, calendars and change log.
- **Encrypted text starts with `e1.`.** In the table editor, an encrypted `items.title` reads `e1.…`. The length limits are looser only for values starting `e1.`, so plain text keeps its old limits.
- **The passphrase is stretched with Argon2id in the WASM engine** (`engine/src/kdf.rs`, 19 MiB, 2 passes). The cost is stored per vault, so it can be raised later without locking anyone out.
- **Calendar links and Google access are not end-to-end.** They stay sealed with `CALENDAR_KEY`, because the functions must read them. The privacy page says so.

### 10. AI assistants (MCP)
Users can connect Claude (or any MCP client) to their account. The `mcp` Edge Function is the endpoint, `https://<ref>.supabase.co/functions/v1/mcp`; Supabase Auth is the OAuth server, and `/oauth/consent` on the site is where users approve.
1. In Supabase, go to **Authentication → OAuth Server** and turn it on. Set **Authorization Path** to `/oauth/consent`, and turn on **Allow Dynamic OAuth Apps** (assistants register themselves). The Site URL from step 1 is where users land.
2. OAuth access tokens are signed with the project's JWT signing keys: under **Project Settings → JWT Keys**, make sure an asymmetric key (ES256 or RS256) is the current one.
3. Set the secret that seals an assistant's copy of an encrypted user's key (only used by people who turn on end-to-end encryption and choose to share their key): `npx supabase secrets set MCP_KEY=$(openssl rand -base64 32)`. Keep it separate from `CALENDAR_KEY` so either can be rotated alone. Without it, those users can still connect, but the assistant can't read their text. Changing it later makes every stored copy unreadable (assistants then ask the user to reconnect); nothing else is lost.
4. Set the gate. An assistant's access token is the user's own session, so on its own it could call the database API directly; a restrictive policy on every table blocks that unless the request carries a secret only the `mcp` function knows. Pick the secret once, give it to the function, and give its hash to the database (SQL editor):
   ```
   G=$(openssl rand -hex 32); echo $G
   npx supabase secrets set MCP_GATE=$G
   ```
   ```sql
   insert into private.mcp_gate values (encode(sha256(convert_to('<the same value>', 'utf8')), 'hex'));
   ```
   To rotate: set a new `MCP_GATE`, then `delete from private.mcp_gate;` and insert the new hash. Until both exist, assistants get 401 and nothing else is affected. New tables must be gated too: end their migration with `select private.gate('table_name');` (a test fails if it is missing).
5. The functions reuse `SUPABASE_URL` and `SUPABASE_ANON_KEY`. CI copies the planner and the engine into `mcp` before deploy (`npm run vendor:mcp`), and deploys `mcp-grant` (the one that seals the key) with the others.
6. Production connector address: `https://gityouracttogether.com/mcp`. `functions/mcp/[[path]].js` (a Cloudflare Pages Function, deployed with the site) passes it through to the Edge Function, and only answers on the production domain. Tell the Edge Function its public address and where sign-in lives:
   ```
   npx supabase secrets set MCP_PUBLIC_URL=https://gityouracttogether.com/mcp MCP_AUTH_URL=https://<ref>.supabase.co/auth/v1
   ```
   Set these before anyone connects: assistants remember the address, and changing it later makes them reconnect. Dev keeps the `supabase.co` address.
7. Check it: `curl https://<ref>.supabase.co/functions/v1/mcp/.well-known/oauth-protected-resource` returns JSON, and a POST without a token returns 401 with a `WWW-Authenticate` header. Then add the URL as a custom connector in Claude.

### 6. Mail to privacy@
The privacy policy and terms give `privacy@gityouracttogether.com` as the contact.
1. In Cloudflare, open **Email → Email Routing**, enable it, and add your own inbox under **Destination addresses**. Then click the link in the verification email it sends.
2. Under **Routing rules → Create address**, forward `privacy` to that inbox. Leave the catch-all off.
3. In DNS, add a TXT record `_dmarc` with the value `v=DMARC1; p=none;`. Gmail and Yahoo expect a DMARC record.

## Dev site (only you can open it)

A private copy for trying features, and migrations, before the public sees them. Pushing the `dev` branch deploys it; `main` is the only branch that reaches production.

- **Site:** `https://dev.gityouracttogether.pages.dev`, the `dev` branch of the same Pages project, locked by Cloudflare Access.
- **Data:** its own Supabase project, so a new migration is tried there first and production data is never touched.
- **Edge Functions:** `ALLOWED_ORIGIN` already accepts `*.gityouracttogether.pages.dev`, and the CSP reads the Supabase address from the build, so neither needs a change.

### One-time setup
1. **Supabase.** Create a second project (name it `gityouracttogether-dev`, same region) and note its ref, URL, publishable key and database password. Under **Authentication → URL Configuration**, set the Site URL to `https://dev.gityouracttogether.pages.dev` and the Redirect URLs to that and `http://localhost:5173`. Sign in with a magic link: Supabase's built-in mail reaches you as a member of the team. The captcha stays off on dev. Google sign-in and Calendar use a separate OAuth client, `gityouracttogether - development` (step 3 below).
2. **Cloudflare Access.** Open **Workers & Pages → gityouracttogether → Settings → General → Access policy → Enable**. Add a rule that allows only your email. This locks the preview deployments (the `dev` one included) and leaves production public.
3. **GitHub.** Under **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `DEV_SUPABASE_PROJECT_REF` | the dev project ref |
| Secret | `DEV_SUPABASE_DB_PASSWORD` | the dev database password |
| Variable | `DEV_VITE_SUPABASE_URL` | `https://<dev ref>.supabase.co` |
| Variable | `DEV_VITE_SUPABASE_ANON_KEY` | the dev publishable key |
| Variable | `DEV_DEPLOY_ENABLED` | `true` |

   `SUPABASE_ACCESS_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are reused. If the dev project is in a different Supabase account or organization than production, linking fails with "does not have the necessary privileges": create an access token for the account that owns it and add it as the secret `DEV_SUPABASE_ACCESS_TOKEN`.

   For Google on dev, also add the variable `DEV_VITE_GOOGLE_CLIENT_ID` (the development client's ID; public by design).
4. **Google (development client).** In the same Google Cloud project as production, create a second OAuth client named `gityouracttogether - development`, with the JavaScript origin `https://dev.gityouracttogether.pages.dev` and the redirect URI `https://<dev ref>.supabase.co/auth/v1/callback`. Paste its ID and secret into the dev project's Google provider. To try Calendar on dev, also run `npx supabase secrets set GOOGLE_CLIENT_ID=<dev id> GOOGLE_CLIENT_SECRET=<dev secret> --project-ref <dev ref>`.
5. **Calendar key** (only to try calendar subscriptions on dev): `npx supabase secrets set CALENDAR_KEY="$(openssl rand -base64 32)" --project-ref <dev ref>`.

### Using it
```sh
git push origin <branch>:dev --force
```
CI runs the checks and the end-to-end tests, applies the migrations to the dev project, deploys the Edge Functions, and publishes the site. When it looks right, merge into `main`.

## Docs site and releases

`docs/` is a Starlight (Astro) site, English and French, at `https://docs.gityouracttogether.com`. It is a second Cloudflare Pages project, `gityouracttogether-docs`, and has no Supabase of its own.

**Releases.** Every push to `main` that deployed (the `deploy` job) is followed by the `release` job: `scripts/changelog.mjs next` finds the last `v*` tag, picks the next version from the commit titles since (before 1.0: `feat` or a `!` breaking change bumps minor, anything else patch), and `gh release create` makes the tag and the GitHub release with notes grouped as Added (`feat`), Fixed (`fix`), Improved (`perf`) and Breaking changes. `ci`, `chore`, `test`, `refactor`, `style` and `docs` commits stay out of the notes. The first release is `v0.1.0`. The tag is the only record: CI never commits to `main`.

That is why the PR title must be a Conventional Commit (`feat(board): ...`): the squash into `dev` takes it as the commit title, and the `checks` job fails a PR into `dev` whose title is not one.

**The changelog page** (`/changelog/`, `/fr/changelog/`) is generated from the tags by `scripts/changelog.mjs page` when the docs build (`prebuild`), so it is not in git. The `deploy-docs` job rebuilds the site after each release.

### One-time setup
1. Create the Pages project: `npx wrangler pages project create gityouracttogether-docs --production-branch main`.
2. In Cloudflare → Workers & Pages → `gityouracttogether-docs` → Custom domains, add `docs.gityouracttogether.com` (the DNS record is added for you, the zone is already on Cloudflare).
3. Set the repo variable `DOCS_DEPLOY_ENABLED` to `true` (Settings → Secrets and variables → Actions → Variables). It reuses the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets; the token needs Pages edit on this project, which it already has for the main site.
4. In GitHub → Settings → Rules, make sure no tag ruleset blocks `v*` tags created by Actions. The `release` job has `contents: write` for that.

### Shared theme and sign-in hint
The docs and the app are different origins. Two cookies on `.gityouracttogether.com` link them (`web/src/lib/account-cookie.ts`): `theme` (dark or light) and `gyat_account` (the signed-in email, display only, so the docs say "Open dashboard" instead of "Sign in"). Neither is a credential and the session never leaves the app. On localhost and `*.pages.dev` previews they stay on their own host, so there the docs always show "Sign in".

### Working on the docs
`npm --prefix docs ci`, then `npm --prefix docs run dev` (or `build`). The theme animation is `web/src/lib/theme-bubble.ts`, imported by the docs. French copy follows the house rules, with non-breaking spaces written as `&nbsp;` (never raw).

## Gotchas
- **Use the GitHub website for secrets, not `gh secret set`.** If the hidden prompt gets an empty paste, it saves a blank secret without warning. The deploy log shows a blank secret as `NAME: ` with no `***`.
- **CLI 3 runs `supabase db push` against the local database by default.** Add `--remote` to target production. The CI job already does.
- **After `supabase link`, local `supabase start` may fail to pull `postgrest:v17.1`.** The link saved the hosted project's PostgREST version, which has no image. Delete `supabase/.temp/rest-version`; it's gitignored and recreated on the next link.
- **Edge Functions must check the caller themselves**, using `callerId()` in `supabase/functions/_shared/auth.ts`. The gateway's `verify_jwt` lets the public `sb_publishable_` key through.
- **To run fetch-ics locally, give it a key.** Put `CALENDAR_KEY=<openssl rand -base64 32>` in `supabase/functions/.env`, which is gitignored. The e2e tests stub the function, so CI doesn't need one.
- **`DEPRECATION NOTICE: GOTRUE_JWT_ADMIN_GROUP_NAME` / `GOTRUE_JWT_DEFAULT_GROUP_NAME`** in the `supabase start` output come from the CLI's own local auth container, not from this repo's config. They're harmless and go away when the CLI updates.
- **Supabase only reads `NAME=value` lines from `supabase/.env`.** Any other line stops the CLI from reading it, and production secrets don't belong there anyway.

## Keeping it awake
A free Supabase project pauses after 7 days with no activity. To prevent that, `.github/workflows/keepalive.yml` calls the database's `ping()` function once a day. Run it once by hand from the **Actions** tab to check that it returns `1`. Delete the workflow if the project moves to a paid plan.

## Checking a deploy
On https://gityouracttogether.com:
- Sign in with Google.
- Request a magic link to an address outside the Supabase team.
- Add an item.
- Reload while on `/calendar`, to check that deep links work.
- Subscribe to an .ics address, which runs the Edge Function. In the SQL editor, its `calendars` row should have `url` null and `url_sealed` starting with `v1.`.
- Open DevTools → Console on a few pages. There should be no `Content-Security-Policy` errors.
- Start a focus timer on one device and watch it appear on another.
- Open `/.well-known/security.txt`: it should load as plain text. Its `Expires` date needs renewing yearly (a unit test fails 30 days before it lapses).
