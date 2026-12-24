CREATE TABLE "cancel_feedback" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"plan" varchar(16) NOT NULL,
	"store" varchar(16),
	"reason" varchar(24) NOT NULL,
	"note" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cancel_feedback" ADD CONSTRAINT "cancel_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cancel_feedback_created_idx" ON "cancel_feedback" USING btree ("created_at");