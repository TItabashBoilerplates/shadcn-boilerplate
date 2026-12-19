CREATE TABLE "account_flags" (
	"account_id" uuid NOT NULL,
	"flag" text NOT NULL,
	"reason" text NOT NULL,
	"set_by" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_flags_account_id_flag_pk" PRIMARY KEY("account_id","flag"),
	CONSTRAINT "account_flags_flag_check" CHECK ("account_flags"."flag" in ('verification')),
	CONSTRAINT "account_flags_reason_check" CHECK (btrim("account_flags"."reason") <> ''),
	CONSTRAINT "account_flags_set_by_check" CHECK (btrim("account_flags"."set_by") <> '')
);
--> statement-breakpoint
ALTER TABLE "account_flags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account_flags" ADD CONSTRAINT "account_flags_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;