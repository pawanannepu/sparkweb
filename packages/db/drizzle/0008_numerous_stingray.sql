CREATE TABLE "project_connections" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"encrypted_config" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"hint" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "provider" text DEFAULT 'sparkweb' NOT NULL;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "provider_project_id" text;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "provider_deployment_id" text;--> statement-breakpoint
ALTER TABLE "project_connections" ADD CONSTRAINT "project_connections_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;