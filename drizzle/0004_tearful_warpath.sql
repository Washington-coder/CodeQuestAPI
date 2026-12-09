CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_hash" text NOT NULL,
	"statement" text NOT NULL,
	"options" text[] NOT NULL,
	"correct_index" integer NOT NULL,
	"explanation" text NOT NULL,
	"difficulty" text NOT NULL,
	"topic" text NOT NULL,
	"language" text NOT NULL,
	CONSTRAINT "questions_content_hash_unique" UNIQUE("content_hash")
);
