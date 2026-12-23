-- Additive migration: detailed project fields (category hierarchy, requirements,
-- repo URL, in-app preview URL, logo, update-log-only share token) and
-- AES-256-GCM encrypted project changelogs.

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "category_path" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "requirements" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "repo_url" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "preview_url" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "logo_data_url" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "changelog_share_token" text;

CREATE UNIQUE INDEX IF NOT EXISTS "project_changelog_token_idx"
  ON "projects" ("changelog_share_token")
  WHERE "changelog_share_token" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "project_changelogs" (
  "id" text PRIMARY KEY NOT NULL,
  "project_id" text NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "version" text NOT NULL,
  "encrypted_payload" text NOT NULL,
  "timezone" text NOT NULL DEFAULT 'Asia/Kolkata',
  "published_by_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "published_at" timestamp (3) with time zone NOT NULL DEFAULT now(),
  "created_at" timestamp (3) with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "project_changelogs_project_idx"
  ON "project_changelogs" ("project_id", "published_at" DESC);
