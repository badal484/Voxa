CREATE TABLE "word_lookups" (
	"word" varchar(40) NOT NULL,
	"language" varchar(8) NOT NULL,
	"child_mode" boolean NOT NULL,
	"info" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "word_lookups_word_language_child_mode_pk" PRIMARY KEY("word","language","child_mode")
);
