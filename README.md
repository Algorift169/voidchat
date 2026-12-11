# VoidChat

VoidChat is a pseudonymous global chat application built for a DBMS course. It uses Supabase Auth, PostgreSQL, Row Level Security, Realtime, and Presence.

## Stack

- Vite, HTML, CSS, vanilla JavaScript ES modules
- Supabase Auth and Edge Functions
- PostgreSQL and Supabase Realtime
- Lucide-style CSS-free interface controls

## Setup

1. Ensure Node.js 20+ and npm are installed.
2. Keep `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Run `npm install`.
4. Run SQL files from `database/` in the documented order in the Supabase SQL Editor.
5. Deploy Edge Functions:
   - `supabase functions deploy username-signup --no-verify-jwt`
   - `supabase functions deploy username-login --no-verify-jwt`
6. Run `npm run dev`.

## Supabase dashboard configuration

- Confirm email signups can use the synthetic email domain used internally by the Edge Functions (`voidchat.local`). If your project's auth configuration rejects this format, use the compatible synthetic domain approved by that project and update both functions consistently.
- Disable public email/password signup in the dashboard if Edge Functions are the only registration path.
- Enable Realtime for the `messages` table, or run `database/07_realtime.sql`.
- Enable Presence; this feature does not require permanent presence records.
- Keep `SUPABASE_SERVICE_ROLE_KEY` only in Edge Function server secrets. Never add it to Vite environment variables.
- Set moderator/admin roles only with SQL or the Supabase dashboard. The frontend has no role-management control.
- Set an Edge Function secret named `VOIDCHAT_ALLOWED_ORIGINS` containing comma-separated frontend origins, such as `https://algorift169.github.io,https://yourdomain.com`. The functions already allow the GitHub Pages and local development origins.

## Edge Function deployment

From the project root:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase functions deploy username-signup --no-verify-jwt
npx supabase functions deploy username-login --no-verify-jwt
npm run dev
```

Supabase-managed `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are available to deployed Edge Functions.

## GitHub Pages deployment

1. In GitHub, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Open **Settings > Secrets and variables > Actions > Variables**.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository variables.
4. Push to `main`; the workflow deploys `dist` to `https://algorift169.github.io/voidchat/`.

The Vite base is relative, so the production build also works at repository subpaths and custom root domains.

## Vercel deployment

1. Import the GitHub repository in Vercel.
2. Use the detected Vite framework; the build command is `npm run build` and output directory is `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the Vercel environment variables.
4. Redeploy after changing environment variables.

`vercel.json` forwards application routes to `index.html`. A custom domain can be attached in the Vercel project settings.

## SQL documentation

See [database/README.md](database/README.md) for execution order, RLS, views, indexes, realtime, and controlled academic demonstrations.

## Security and limitations

- Passwords are submitted over HTTPS to Supabase Auth for verification and hashing. Public tables never store passwords or password hashes. Supabase Auth stores only credential hashes in its protected Auth schema.
- Authentication forms disable browser autocomplete hints and reset their fields when the auth page mounts. Passwords may still be retained by an individual browser or password manager based on user settings outside the application.
- Usernames are normalized to lowercase and enforced as unique in both the public profile schema and the synthetic Supabase Auth identity.
- Messages are readable in PostgreSQL. The system does not provide end-to-end encryption.
- HTTPS and Supabase-managed encryption-at-rest protect transport and storage at their respective layers.
- RLS protects exposed public tables; Edge Functions use the service role only for account administration and profile creation.
- No password recovery flow exists because no real email address is collected.
- The moderator panel is intentionally not exposed; moderation remains database-policy controlled. A trusted moderator role can be granted directly in SQL for an existing account.

## Communication sections

- **Universal Chat:** public persistent messages, profile popup, realtime, presence, and server-side three-day retention.
- **Private Chat:** messages persist in PostgreSQL and synchronize to a local IndexedDB cache, with Realtime updates and read receipts. Messages are not end-to-end encrypted.
- **Rooms:** room metadata, Room IDs, membership, and messages persist in PostgreSQL; room members receive Realtime updates, with IndexedDB used as a local cache. Unique cryptographic Room IDs, membership RLS, create/join modals, and room information/copy controls remain in Supabase.
- Reactions are stored in PostgreSQL and scoped by message type. Apply `database/migrations/22_persistent_message_reactions.sql` before deploying a client build that uses them.
- Message attachments are not yet supported; the existing storage buckets are only for profile and room avatars.

## Manual test checklist

1. Sign up two accounts and attempt a duplicate username.
2. Sign in, refresh, send, then log out.
3. Open two browser sessions and verify realtime delivery.
4. Submit a report and verify duplicate reports are blocked.
5. Attempt message insertion as another `sender_id`; RLS should reject it.
