-- Add optional publicly deployed production URL (separate from private in-app preview URL).
-- When null, clients get a full-screen native in-app preview without an external "Open tab" link.
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "public_live_url" text;
