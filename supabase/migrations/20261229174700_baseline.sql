-- Baseline: the live FundMeUp schema on 2026-12-29, before keepalive_ping.
-- Recorded as applied on the live project. Do not run it there.


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

COMMENT ON SCHEMA "public" IS 'standard public schema';

CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";

CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";

CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";

CREATE OR REPLACE FUNCTION "public"."get_scholarship_progress"("sch_id" "uuid") RETURNS numeric
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  funded NUMERIC;
  total NUMERIC;
BEGIN
  SELECT funded_amount, amount INTO funded, total
  FROM scholarships
  WHERE id = sch_id;
  
  IF total = 0 THEN
    RETURN 0;
  END IF;
  
  RETURN (funded / total) * 100;
END;
$$;

ALTER FUNCTION "public"."get_scholarship_progress"("sch_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_donor_impact"("donor_wallet" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  UPDATE donor_impacts
  SET 
    total_donated = (
      SELECT COALESCE(SUM(amount), 0)
      FROM transactions
      WHERE donor_wallet = donor_impacts.donor_wallet
    ),
    scholarships_funded = (
      SELECT COUNT(DISTINCT scholarship_id)
      FROM transactions
      WHERE donor_wallet = donor_impacts.donor_wallet
    ),
    students_helped = (
      SELECT COUNT(DISTINCT s.student_wallet)
      FROM transactions t
      JOIN scholarships s ON t.scholarship_id = s.id
      WHERE t.donor_wallet = donor_impacts.donor_wallet
    ),
    impact_score = (
      SELECT 
        (COALESCE(SUM(amount), 0) / 100) + 
        (COUNT(DISTINCT scholarship_id) * 10) +
        (COUNT(DISTINCT s.student_wallet) * 20)
      FROM transactions t
      JOIN scholarships s ON t.scholarship_id = s.id
      WHERE t.donor_wallet = donor_impacts.donor_wallet
    ),
    last_donation_at = (
      SELECT MAX(confirmed_at)
      FROM transactions
      WHERE donor_wallet = donor_impacts.donor_wallet AND status = 'confirmed'
    ),
    updated_at = NOW()
  WHERE donor_wallet = donor_impacts.donor_wallet;
END;
$$;

ALTER FUNCTION "public"."update_donor_impact"("donor_wallet" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";

CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "table_name" "text" NOT NULL,
    "record_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "old_data" "jsonb",
    "new_data" "jsonb",
    "changed_by" "text",
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."audit_logs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."donations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "scholarship_id" "text",
    "donor_wallet" "text",
    "amount" numeric,
    "tx_hash" "text",
    "network" "text",
    "is_demo" boolean DEFAULT false,
    "created_at" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."donations" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."encouragements" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "student_wallet" "text",
    "donor_wallet" "text",
    "message" "text",
    "scholarship_id" "uuid",
    "created_at" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."encouragements" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."keepalive" (
    "id" integer NOT NULL
);

ALTER TABLE "public"."keepalive" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."match_results" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "student_wallet" "text" NOT NULL,
    "scholarship_id" "uuid",
    "match_score" numeric(5,2),
    "reasoning" "text",
    "criteria_met" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."match_results" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "recipient_wallet" "text" NOT NULL,
    "notification_type" "text" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "data" "jsonb",
    "read" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."notifications" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."proofs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "student_wallet" "text",
    "scholarship_id" "uuid",
    "proof_text" "text",
    "status" "text" DEFAULT 'pending'::"text",
    "created_at" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."proofs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."scholarships" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "amount" numeric NOT NULL,
    "funded_amount" numeric DEFAULT 0,
    "student_wallet" "text",
    "status" "text" DEFAULT 'active'::"text",
    "created_at" timestamp without time zone DEFAULT "now"(),
    "updated_at" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."scholarships" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."students" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "wallet_address" "text" NOT NULL,
    "name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "institution" "text",
    "course" "text",
    "year_of_study" integer,
    "gpa" numeric(3,2),
    "bio" "text",
    "dream" "text",
    "field" "text",
    "country" "text",
    "created_at" timestamp without time zone DEFAULT "now"(),
    "updated_at" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."students" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "scholarship_id" "uuid",
    "donor_wallet" "text",
    "amount" numeric,
    "tx_hash" "text",
    "status" "text" DEFAULT 'pending'::"text",
    "created_at" timestamp without time zone DEFAULT "now"()
);

ALTER TABLE "public"."transactions" OWNER TO "postgres";

ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."donations"
    ADD CONSTRAINT "donations_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."encouragements"
    ADD CONSTRAINT "encouragements_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."keepalive"
    ADD CONSTRAINT "keepalive_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."match_results"
    ADD CONSTRAINT "match_results_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."proofs"
    ADD CONSTRAINT "proofs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."scholarships"
    ADD CONSTRAINT "scholarships_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."students"
    ADD CONSTRAINT "students_email_key" UNIQUE ("email");

ALTER TABLE ONLY "public"."students"
    ADD CONSTRAINT "students_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."students"
    ADD CONSTRAINT "students_wallet_address_key" UNIQUE ("wallet_address");

ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");

CREATE INDEX "idx_audit_created" ON "public"."audit_logs" USING "btree" ("created_at");

CREATE INDEX "idx_audit_record" ON "public"."audit_logs" USING "btree" ("record_id");

CREATE INDEX "idx_audit_table" ON "public"."audit_logs" USING "btree" ("table_name");

CREATE INDEX "idx_notifications_read" ON "public"."notifications" USING "btree" ("read");

CREATE INDEX "idx_notifications_recipient" ON "public"."notifications" USING "btree" ("recipient_wallet");

ALTER TABLE ONLY "public"."encouragements"
    ADD CONSTRAINT "encouragements_scholarship_id_fkey" FOREIGN KEY ("scholarship_id") REFERENCES "public"."scholarships"("id");

ALTER TABLE ONLY "public"."proofs"
    ADD CONSTRAINT "proofs_scholarship_id_fkey" FOREIGN KEY ("scholarship_id") REFERENCES "public"."scholarships"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_scholarship_id_fkey" FOREIGN KEY ("scholarship_id") REFERENCES "public"."scholarships"("id");

CREATE POLICY "Enable insert for authenticated users only" ON "public"."match_results" FOR INSERT WITH CHECK (true);

CREATE POLICY "Enable read access for all users" ON "public"."match_results" FOR SELECT USING (true);

ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."donations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."encouragements" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."keepalive" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."match_results" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."proofs" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public read scholarships" ON "public"."scholarships" FOR SELECT TO "authenticated", "anon" USING (true);

CREATE POLICY "read keepalive" ON "public"."keepalive" FOR SELECT USING (true);

ALTER TABLE "public"."scholarships" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."students" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;

ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";

GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";

-- Clear Supabase's default grants, so only the live grants below remain
revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;
do $baseline$
declare f regprocedure;
begin
  -- functions that belong to an extension are left alone
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on routine %s from anon, authenticated, service_role', f);
  end loop;
end $baseline$;

GRANT ALL ON FUNCTION "public"."get_scholarship_progress"("sch_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_scholarship_progress"("sch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_scholarship_progress"("sch_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."update_donor_impact"("donor_wallet" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."update_donor_impact"("donor_wallet" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_donor_impact"("donor_wallet" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";

GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";

GRANT ALL ON TABLE "public"."donations" TO "anon";
GRANT ALL ON TABLE "public"."donations" TO "authenticated";
GRANT ALL ON TABLE "public"."donations" TO "service_role";

GRANT ALL ON TABLE "public"."encouragements" TO "anon";
GRANT ALL ON TABLE "public"."encouragements" TO "authenticated";
GRANT ALL ON TABLE "public"."encouragements" TO "service_role";

GRANT ALL ON TABLE "public"."keepalive" TO "anon";
GRANT ALL ON TABLE "public"."keepalive" TO "authenticated";
GRANT ALL ON TABLE "public"."keepalive" TO "service_role";

GRANT ALL ON TABLE "public"."match_results" TO "anon";
GRANT ALL ON TABLE "public"."match_results" TO "authenticated";
GRANT ALL ON TABLE "public"."match_results" TO "service_role";

GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";

GRANT ALL ON TABLE "public"."proofs" TO "anon";
GRANT ALL ON TABLE "public"."proofs" TO "authenticated";
GRANT ALL ON TABLE "public"."proofs" TO "service_role";

GRANT ALL ON TABLE "public"."scholarships" TO "anon";
GRANT ALL ON TABLE "public"."scholarships" TO "authenticated";
GRANT ALL ON TABLE "public"."scholarships" TO "service_role";

GRANT ALL ON TABLE "public"."students" TO "anon";
GRANT ALL ON TABLE "public"."students" TO "authenticated";
GRANT ALL ON TABLE "public"."students" TO "service_role";

GRANT ALL ON TABLE "public"."transactions" TO "anon";
GRANT ALL ON TABLE "public"."transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."transactions" TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";


reset all;
