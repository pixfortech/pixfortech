-- Additive migration: GitHub repository connection (latest default branch)
-- and admin-shared older commit comparisons for the in-app site viewer.

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "github_repo" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "github_default_branch" text;

CREATE TABLE IF NOT EXISTS "project_commit_shares" (
  "id" text PRIMARY KEY NOT NULL,
  "project_id" text NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "commit_sha" text NOT NULL,
  "commit_message" text NOT NULL,
  "branch_name" text NOT NULL,
  "preview_url" text NOT NULL,
  "shared_by_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp (3) with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "project_commit_shares_project_idx"
  ON "project_commit_shares" ("project_id", "active", "created_at" DESC);
