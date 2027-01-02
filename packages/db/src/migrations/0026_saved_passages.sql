CREATE TABLE "saved_passages" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"source_url" text NOT NULL,
	"source_title" text NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"duration_ms" integer,
	"covered_ms" integer,
	"line_count" integer NOT NULL,
	"lines" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_passages_kind_check" CHECK ("saved_passages"."kind" in ('line', 'dialogue', 'whole')),
	CONSTRAINT "saved_passages_time_check" CHECK ("saved_passages"."end_ms" >= "saved_passages"."start_ms")
);
--> statement-breakpoint
ALTER TABLE "saved_passages" ADD CONSTRAINT "saved_passages_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_passages_whole_unique" ON "saved_passages" USING btree ("user_id","source_url") WHERE "saved_passages"."kind" = 'whole';--> statement-breakpoint
CREATE UNIQUE INDEX "saved_passages_range_unique" ON "saved_passages" USING btree ("user_id","source_url","kind","start_ms","end_ms") WHERE "saved_passages"."kind" <> 'whole';--> statement-breakpoint
CREATE INDEX "saved_passages_user_kind_created_idx" ON "saved_passages" USING btree ("user_id","kind","created_at");