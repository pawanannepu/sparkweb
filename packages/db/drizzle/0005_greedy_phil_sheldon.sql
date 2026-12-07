CREATE TABLE "template_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"category" text NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"starter_prompt" text NOT NULL,
	"preview_artifact_key" text,
	"preview_status" text DEFAULT 'pending' NOT NULL,
	"remix_count" integer DEFAULT 0 NOT NULL,
	"featured_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT true NOT NULL,
	"source_checksum" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "template_profiles_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
ALTER TABLE "template_profiles" ADD CONSTRAINT "template_profiles_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "template_profiles_published_featured_idx" ON "template_profiles" USING btree ("is_published","featured_order");--> statement-breakpoint
CREATE INDEX "template_profiles_category_idx" ON "template_profiles" USING btree ("category");