CREATE TYPE "public"."conversation_status" AS ENUM('created', 'active', 'completed', 'failed', 'abandoned');--> statement-breakpoint
CREATE TYPE "public"."correction_category" AS ENUM('grammar', 'vocabulary', 'naturalness', 'pronunciation', 'fluency');--> statement-breakpoint
CREATE TYPE "public"."feedback_status" AS ENUM('pending', 'processing', 'ready', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE "conversation_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"scenario_id" varchar(64) NOT NULL,
	"status" "conversation_status" DEFAULT 'created' NOT NULL,
	"room_name" varchar(80) NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"duration_seconds" integer,
	"ended_reason" varchar(32),
	"transcript" jsonb,
	"stats" jsonb,
	"feedback_status" "feedback_status" DEFAULT 'pending' NOT NULL,
	"praise" varchar(600),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "corrections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"category" "correction_category" NOT NULL,
	"original" varchar(600) NOT NULL,
	"corrected" varchar(600) NOT NULL,
	"explanation" varchar(600) NOT NULL,
	"explanation_native" varchar(800),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_session_id_conversation_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."conversation_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_sessions_user_created_idx" ON "conversation_sessions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "conversation_sessions_status_idx" ON "conversation_sessions" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "corrections_session_position_key" ON "corrections" USING btree ("session_id","position");--> statement-breakpoint
CREATE INDEX "corrections_user_created_idx" ON "corrections" USING btree ("user_id","created_at");