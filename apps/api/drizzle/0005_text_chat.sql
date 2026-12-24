CREATE TYPE "public"."conversation_mode" AS ENUM('voice', 'text');--> statement-breakpoint
ALTER TABLE "conversation_sessions" ADD COLUMN "mode" "conversation_mode" DEFAULT 'voice' NOT NULL;