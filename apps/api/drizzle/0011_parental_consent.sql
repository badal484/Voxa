CREATE TABLE "parental_consents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"parent_email" varchar(320) NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"status" varchar(16) NOT NULL,
	"sent_count" integer DEFAULT 1 NOT NULL,
	"last_sent_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"closed_by_parent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parental_consents" ADD CONSTRAINT "parental_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "parental_consents_user_key" ON "parental_consents" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "parental_consents_token_key" ON "parental_consents" USING btree ("token_hash");