CREATE TYPE "public"."assessment_kind" AS ENUM('placement', 'checkin');--> statement-breakpoint
CREATE TYPE "public"."assessment_status" AS ENUM('active', 'completed', 'abandoned');--> statement-breakpoint
CREATE TYPE "public"."memory_kind" AS ENUM('personal', 'work', 'goal', 'event', 'preference');--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"kind" "assessment_kind" NOT NULL,
	"status" "assessment_status" DEFAULT 'active' NOT NULL,
	"self_rating" smallint,
	"theta" real NOT NULL,
	"variance" real NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"current_item_id" varchar(64),
	"repeats" smallint DEFAULT 0 NOT NULL,
	"score" integer,
	"cefr_level" varchar(4),
	"range_low" integer,
	"range_high" integer,
	"sub_scores" jsonb,
	"beginner" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_memories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"text" varchar(200) NOT NULL,
	"kind" "memory_kind" NOT NULL,
	"fingerprint" varchar(200) NOT NULL,
	"source_session_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learner_skills" (
	"user_id" uuid NOT NULL,
	"skill_id" varchar(64) NOT NULL,
	"state" jsonb NOT NULL,
	"mastery" real NOT NULL,
	"mastered_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_skills_user_id_skill_id_pk" PRIMARY KEY("user_id","skill_id")
);
--> statement-breakpoint
CREATE TABLE "notebook_cards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"correction_id" uuid,
	"skill_id" varchar(64),
	"category" varchar(24) NOT NULL,
	"original" varchar(600) NOT NULL,
	"corrected" varchar(600) NOT NULL,
	"fingerprint" varchar(600) NOT NULL,
	"explanation" varchar(600) NOT NULL,
	"explanation_native" varchar(800),
	"review" jsonb NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"beaten_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "skill_evidence" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid,
	"skill_id" varchar(64) NOT NULL,
	"kind" varchar(24) NOT NULL,
	"quote" varchar(400),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversation_sessions" ADD COLUMN "confidence_rating" smallint;--> statement-breakpoint
ALTER TABLE "conversation_sessions" ADD COLUMN "hints_used" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "corrections" ADD COLUMN "skill_id" varchar(64);--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_session_id_conversation_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."conversation_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_memories" ADD CONSTRAINT "coach_memories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_memories" ADD CONSTRAINT "coach_memories_source_session_id_conversation_sessions_id_fk" FOREIGN KEY ("source_session_id") REFERENCES "public"."conversation_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_skills" ADD CONSTRAINT "learner_skills_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notebook_cards" ADD CONSTRAINT "notebook_cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notebook_cards" ADD CONSTRAINT "notebook_cards_correction_id_corrections_id_fk" FOREIGN KEY ("correction_id") REFERENCES "public"."corrections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_evidence" ADD CONSTRAINT "skill_evidence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_evidence" ADD CONSTRAINT "skill_evidence_session_id_conversation_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."conversation_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessments_session_key" ON "assessments" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "assessments_user_completed_idx" ON "assessments" USING btree ("user_id","completed_at");--> statement-breakpoint
CREATE INDEX "assessments_status_idx" ON "assessments" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "coach_memories_user_created_idx" ON "coach_memories" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "coach_memories_user_fingerprint_key" ON "coach_memories" USING btree ("user_id","fingerprint");--> statement-breakpoint
CREATE INDEX "notebook_cards_user_due_idx" ON "notebook_cards" USING btree ("user_id","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notebook_cards_user_fingerprint_key" ON "notebook_cards" USING btree ("user_id","fingerprint");--> statement-breakpoint
CREATE INDEX "skill_evidence_user_created_idx" ON "skill_evidence" USING btree ("user_id","created_at");