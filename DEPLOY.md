# Deploying

Production is **https://gityouracttogether.com**:

- **Web:** a static site on Cloudflare Pages (project `gityouracttogether`). It never sleeps.
- **Backend:** Supabase (database, auth, realtime, and the `fetch-ics` and `delete-account` Edge Functions).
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
   npx supabase functions deploy   # all of them: fetch-ics, delete-account
   ```
5. Set up URLs under **Authentication → URL Configuration**:
   - Site URL: `https://gityouracttogether.com`
   - Redirect URLs: `https://gityouracttogether.com`, `https://*.gityouracttogether.pages.dev`, `http://localhost:5173`

### 2. Cloudflare Pages
1. Go to **Workers & Pages → Create → Pages → Upload assets**, name the project `gityouracttogether`, and upload any folder. The first CI deploy replaces it.
2. Open the project → **Custom domains**, and add `gityouracttogether.com` and `www.gityouracttogether.com`. The domain is already on Cloudflare, so DNS sets itself up.
3. Redirect `www` to the apex: **Rules → Redirect Rules**. Match `www.gityouracttogether.com`, send to `https://gityouracttogether.com` with a 301, and keep the path.
4. Create an API token under **My Profile → API Tokens → Create Token → Custom**. Give it the permission *Account → Cloudflare Pages → Edit*.
5. Note your **Account ID**. It's in the right sidebar of the domain's overview page.

### 3. Google sign-in
1. In Google Cloud Console, open **APIs & Services → Credentials → Create OAuth client ID** and choose **Web application**.
   - Authorized JavaScript origin: `https://gityouracttogether.com`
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
| Variable | `DEPLOY_ENABLED` | `true` (turns on the deploy job) |

Then rerun CI on `main`, or push a commit.

### 6. Mail to privacy@
The privacy policy and terms give `privacy@gityouracttogether.com` as the contact.
1. In Cloudflare, open **Email → Email Routing**, enable it, and add your own inbox under **Destination addresses**. Then click the link in the verification email it sends.
2. Under **Routing rules → Create address**, forward `privacy` to that inbox. Leave the catch-all off.
3. In DNS, add a TXT record `_dmarc` with the value `v=DMARC1; p=none;`. Gmail and Yahoo expect a DMARC record.

## Gotchas
- **Use the GitHub website for secrets, not `gh secret set`.** If the hidden prompt gets an empty paste, it saves a blank secret without warning. The deploy log shows a blank secret as `NAME: ` with no `***`.
- **CLI 3 runs `supabase db push` against the local database by default.** Add `--remote` to target production. The CI job already does.
- **After `supabase link`, local `supabase start` may fail to pull `postgrest:v17.1`.** The link saved the hosted project's PostgREST version, which has no image. Delete `supabase/.temp/rest-version`; it's gitignored and recreated on the next link.
- **Edge Functions must check the caller themselves**, using `callerId()` in `supabase/functions/_shared/auth.ts`. The gateway's `verify_jwt` lets the public `sb_publishable_` key through.
- **Supabase only reads `NAME=value` lines from `supabase/.env`.** Any other line stops the CLI from reading it, and production secrets don't belong there anyway.

## Keeping it awake
A free Supabase project pauses after 7 days with no activity. To prevent that, `.github/workflows/keepalive.yml` calls the database's `ping()` function once a day. Run it once by hand from the **Actions** tab to check that it returns `1`. Delete the workflow if the project moves to a paid plan.

## Checking a deploy
On https://gityouracttogether.com:
- Sign in with Google.
- Request a magic link to an address outside the Supabase team.
- Add an item.
- Reload while on `/calendar`, to check that deep links work.
- Subscribe to an .ics address, which runs the Edge Function.
- Start a study timer on one device and watch it appear on another.
