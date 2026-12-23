-- Client reviews and Pixel Ratings (1-5 pixels instead of stars) for staff/project managers
CREATE TABLE IF NOT EXISTS "staff_reviews" (
  "id" text PRIMARY KEY NOT NULL,
  "staff_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "author_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "author_name" text NOT NULL,
  "project_id" text REFERENCES "projects"("id") ON DELETE SET NULL,
  "project_title" text,
  "pixel_rating" integer NOT NULL CHECK ("pixel_rating" >= 1 AND "pixel_rating" <= 5),
  "comment" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "staff_reviews_staff_idx" ON "staff_reviews" ("staff_user_id", "created_at" DESC);
