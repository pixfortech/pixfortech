# Private Staging Previews & Automatic Client Changelogs

## Setup

1. Copy `.env.example` to `.env.local` and set:
   - `BETTER_AUTH_SECRET` (minimum 32 random bytes)
   - `STAGING_WEBHOOK_SECRET` (global HMAC-SHA256 fallback secret, or generate per-project secrets in Admin -> Project -> Settings)
   - `STAGING_PREVIEW_UPSTREAM_SECRET` (optional server-to-server header `x-pixelforge-preview-secret` verified by private staging hosts)
2. Run database migrations automatically on boot or via `npm run db:seed` (for local development only).
3. In **Admin -> Projects -> [Project] -> Settings -> Private staging preview & automatic changelogs**:
   - Enable the feature per project.
   - Set **Hosting / CI provider**, **Hosting project ID** / **Repository ID**, **Review environment** (`staging`), **Allowed branch rule**, and **Approved staging origin** (exact `https://...` origin).
   - For shared repositories / monorepos, set **Shared-repo folder** and **Shared dependency paths**.
   - Click **Generate secret** to issue a per-project HMAC-SHA256 signing secret.
4. Configure your client repository CI or hosting webhook (see `integrations/github-actions-staging-notify.yml`) to POST signed deployment events to `POST /api/integrations/deployments` with `x-pixelforge-signature: sha256=<hex>`.

## Security & Isolation Guarantees

- Every preview request to `/api/preview/[releaseId]/[[...path]]` re-validates the Better Auth session and project access on the server. A copied URL returns `401` when logged out and `404` for unauthorised users.
- Portal session cookies are stripped before forwarding upstream, and the embedded iframe runs in a restricted sandbox without `allow-same-origin`.
- Only URLs whose exact origin matches the project's configured `allowedOrigin` are proxied.
- When a host blocks framing (`X-Frame-Options: DENY` or `embedMode: "new_tab"`), clients are given a protected "Open in new tab" fallback that remains session- and permission-gated.

## Safe Rollback Procedure

### Feature-level rollback (zero downtime)
- Toggle **Enable client staging preview & automatic changelogs** off in **Admin -> Projects -> [Project] -> Settings**. The project immediately reverts to the original dashboard without touching existing projects, requests, approvals, files, or messages.
- Or roll back a single release in **Admin -> Projects -> [Project]** by clicking **Roll back to vX.Y** on any prior healthy release (preserving full release history).

### Application & database rollback
Because migration `drizzle/0001_previews_changelogs.sql` is strictly additive (4 new tables and nullable columns on `requests` and `approvals`), rolling back to the previous application revision (`76b339c`) works immediately with zero schema downgrade required:
1. Deploy the previous application revision.
2. Existing tables, sessions, projects, requests, approvals, files, and messages remain intact.
3. Only if you later wish to drop the unused additive tables, take a SQLite backup first and drop `release_notifications_sent`, `release_reads`, `project_releases`, and `project_staging_configs`.
