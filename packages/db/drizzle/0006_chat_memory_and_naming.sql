CREATE TABLE "user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"utility_model" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "name_source" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "prompt_threads" ADD COLUMN "memory" jsonb;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "projects" SET "name_source" = 'auto'
WHERE "is_template" = false
  AND (
    "name" IN ('Untitled Project', 'New Workspace')
    OR (
      "description" IS NOT NULL
      AND (
        left("description", length("name")) = "name"
        OR (right("name", 3) = '...' AND left("description", length("name") - 3) = left("name", length("name") - 3))
      )
    )
  );
