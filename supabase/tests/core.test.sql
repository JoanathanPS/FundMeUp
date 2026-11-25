-- Behavioural tests for the core migration. Each block raises on failure.
\set QUIET on

-- Link a few seeded profiles to auth users so we can act as them.
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'asha@fundmeup.org'),
  ('10000000-0000-4000-8000-000000000002', 'meera@example.com'),
  ('10000000-0000-4000-8000-000000000003', 'ananya.k@malabartech.ac.in'),
  ('10000000-0000-4000-8000-000000000004', 'new.student@kaveri-eng.ac.in');
-- The signup trigger made fresh profiles; drop them for 1–3 and link seeded ones instead.
delete from public.profiles where user_id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003');
update public.profiles set user_id = '10000000-0000-4000-8000-000000000001' where display_name = 'Dr. Asha Varghese';
update public.profiles set user_id = '10000000-0000-4000-8000-000000000002' where display_name = 'Meera Iyer';
update public.profiles set user_id = '10000000-0000-4000-8000-000000000003' where display_name = 'Ananya Krishnan';
update public.profiles set role = 'student', email = 'new.student@kaveri-eng.ac.in' where user_id = '10000000-0000-4000-8000-000000000004';

-- 1. Seed ledger balances overall and per transaction.
do $$ begin
  if (select sum(amount) from public.ledger_entries) <> 0 then raise exception 'ledger does not sum to zero'; end if;
  if exists (select txn_id from public.ledger_entries group by txn_id having sum(amount) <> 0) then
    raise exception 'unbalanced txn in seed';
  end if;
end $$;

-- 2. An unbalanced transaction is rejected at commit.
do $$ begin
  begin
    insert into public.ledger_entries (txn_id, account, amount, kind) values (gen_random_uuid(), 'external', 500, 'donation');
    set constraints all immediate;
    raise exception 'unbalanced insert was accepted';
  exception when raise_exception then
    if sqlerrm like '%does not balance%' then null; else raise; end if;
  end;
end $$;

-- 3. Ledger is append-only.
do $$ begin
  begin
    update public.ledger_entries set amount = amount where id = (select id from public.ledger_entries limit 1);
    raise exception 'update was accepted';
  exception when raise_exception then
    if sqlerrm like '%append-only%' then null; else raise; end if;
  end;
end $$;

-- 4. Anonymous clients can read, but can't write directly or see emails.
set role anon;
do $$ begin
  perform count(*) from public.campaigns;
  begin
    insert into public.donations (campaign_id, donor_name, amount) select id, 'x', 100 from public.campaigns limit 1;
    raise exception 'anon direct insert was accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform email from public.profiles limit 1;
    raise exception 'anon could read emails';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5. Guest gift to Lakshmi (STEM) gets matched 1:1 by the pool.
do $$
declare r jsonb; cid uuid := (select id from public.campaigns where slug like 'mechanical%');
begin
  if public.campaign_raised(cid) <> 3200000 then raise exception 'unexpected seed raised %', public.campaign_raised(cid); end if;
  r := public.donate(cid, 200000, 'go!', false, 'Test guest');
  if (r ->> 'matched')::bigint <> 200000 then raise exception 'expected ₹2,000 match, got %', r; end if;
  if public.campaign_raised(cid) <> 3600000 then raise exception 'raised not updated'; end if;
  -- cap is ₹25,000; ₹18,000 used → ₹7,000 left
  r := public.donate(cid, 1000000, '', true, null);
  if (r ->> 'matched')::bigint <> 700000 then raise exception 'cap not respected: %', r; end if;
end $$;
reset role;

-- 6. Student submits proof only when funded; verifier releases it.
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003'; -- Ananya
do $$
declare cid uuid := (select id from public.campaigns where slug like 'finishing-my-cs%');
begin
  begin
    perform public.submit_proof(cid, 'x.pdf', 'h', 50000, 'application/pdf', null, 4500000, '');
    raise exception 'proof accepted while one is pending / tranche unfunded';
  exception when raise_exception then
    if sqlerrm like 'proof accepted%' then raise; end if;
  end;
end $$;

set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002'; -- Meera (donor)
do $$ begin
  begin
    perform public.review_proof((select id from public.proofs where status = 'pending' limit 1), true, '');
    raise exception 'donor could review';
  exception when raise_exception then
    if sqlerrm = 'donor could review' then raise; end if;
  end;
end $$;

set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001'; -- Asha (verifier)
do $$
declare cid uuid := (select id from public.campaigns where slug like 'finishing-my-cs%'); before bigint; released bigint;
begin
  before := public.account_balance('escrow:' || cid);
  released := public.review_proof((select id from public.proofs where campaign_id = cid and status = 'pending'), true, 'ok');
  if released <> 4200000 then raise exception 'released %', released; end if;
  -- Meera's ₹2,000 milestone pledge fires right after the release and refills escrow.
  if before - public.account_balance('escrow:' || cid) <> 4000000 then raise exception 'escrow not debited / pledge not fired'; end if;
  if not exists (select 1 from public.donations where campaign_id = cid and message like 'Milestone pledge%' and amount = 200000) then
    raise exception 'pledge gift missing';
  end if;
  if public.account_balance('payout:' || cid) <> 8400000 then raise exception 'payout wrong'; end if;
end $$;

-- 7. Verifier closes Faiz's campaign: escrow refunds pro-rata, matches return to the pool.
do $$
declare
  cid uuid := (select id from public.campaigns where slug like 'becoming-the-first-doctor%');
  pid uuid := (select id from public.pools where name = 'First-Gen Medicine Fund');
  pool_before bigint := public.account_balance('pool:' || pid);
  matched bigint := (select sum(amount) from public.donations where campaign_id = cid and pool_id = pid);
  refunded bigint;
begin
  refunded := public.abandon_campaign(cid, 'test');
  if public.account_balance('escrow:' || cid) <> 0 then raise exception 'escrow not emptied'; end if;
  if public.account_balance('pool:' || pid) - pool_before <> matched then raise exception 'pool not refunded'; end if;
  if refunded <> 4350000 then raise exception 'refunded %', refunded; end if;
end $$;

-- 8. New student signs up with a college email → campaign is email-verified.
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$
declare v_slug text; c public.campaigns;
begin
  v_slug := public.create_campaign(jsonb_build_object(
    'title', 'Electrical engineering final year',
    'summary', 'Final-year fees, paid to the college.',
    'story', repeat('I am a final year student working hard. ', 8),
    'field', 'Engineering', 'program', 'B.E. EEE', 'yearOfStudy', 4,
    'institutionId', (select id from public.institutions where email_domain = 'kaveri-eng.ac.in'),
    'payoutTo', 'institution', 'pledgeForward', true,
    'tranches', jsonb_build_array(jsonb_build_object('title', 'Semester 7', 'purpose', 'fees', 'amount', 3000000, 'dueDate', '2027-01-15'))
  ));
  select * into c from public.campaigns where campaigns.slug = v_slug;
  if not c.email_verified then raise exception 'email verification not derived from domain'; end if;
end $$;
reset role;

do $$ begin
  if exists (select txn_id from public.ledger_entries group by txn_id having sum(amount) <> 0) then
    raise exception 'unbalanced txn after tests';
  end if;
end $$;

-- 9. Concerns: only contributors raise; only verifiers resolve.
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002'; -- Meera
do $$ begin
  begin
    perform public.raise_concern((select id from public.campaigns where slug like 'designing%'), null, 'I never gave here but want to complain anyway.');
    raise exception 'non-contributor raised a concern';
  exception when raise_exception then
    if sqlerrm = 'non-contributor raised a concern' then raise; end if;
  end;
  perform public.raise_concern((select id from public.campaigns where slug like 'finishing-my-cs%'), null, 'Could you post the semester 4 marksheet as well please?');
end $$;
set request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001'; -- Asha
do $$ begin
  perform public.resolve_concern((select id from public.concerns where body like 'Could you post%'), 'upheld', 'Asked Ananya to post it.');
  if (select status from public.concerns where body like 'Could you post%') <> 'upheld' then raise exception 'not resolved'; end if;
end $$;
reset role;
