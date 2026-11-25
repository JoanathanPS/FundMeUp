-- FundMeUp core schema: proof-of-progress crowdfunding.
--
-- Design notes
--   * Money is bigint paise. Never numeric/float for stored amounts.
--   * Balances are never stored. They are sums over ledger_entries, a
--     double-entry, append-only journal. A deferred constraint trigger
--     rejects any transaction whose legs don't sum to zero at COMMIT.
--   * Tables are world-readable (transparency is the product) but not
--     writable. Every write goes through a SECURITY DEFINER function that
--     checks who the caller is. The rules mirror src/domain/operations.ts.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ tables

create table public.profiles (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid unique references auth.users (id) on delete set null,
  display_name text not null,
  role         text not null check (role in ('student', 'donor', 'verifier')),
  email        text,
  bio          text not null default '',
  city         text not null default '',
  state        text not null default '',
  interests    jsonb not null default '{"fields": [], "states": []}',
  created_at   timestamptz not null default now()
);

create table public.institutions (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  city         text not null,
  state        text not null,
  email_domain text not null unique,
  kind         text not null check (kind in ('university', 'college', 'school'))
);

create table public.campaigns (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique,
  student_id         uuid not null references public.profiles (id),
  institution_id     uuid not null references public.institutions (id),
  title              text not null,
  summary            text not null,
  story              text not null,
  field              text not null,
  program            text not null default '',
  year_of_study      int  not null default 1,
  city               text not null,
  state              text not null,
  status             text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  payout_to          text not null default 'institution' check (payout_to in ('institution', 'student')),
  email_verified     boolean not null default false,
  enrolment_verified boolean not null default false,
  pledge_forward     boolean not null default false,
  created_at         timestamptz not null default now()
);
-- one active campaign per student
create unique index campaigns_one_active on public.campaigns (student_id) where status = 'active';

create table public.tranches (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  seq         int  not null,
  title       text not null,
  purpose     text not null default '',
  amount      bigint not null check (amount >= 100000),
  due_date    date not null,
  status      text not null default 'pending' check (status in ('pending', 'released', 'refunded')),
  released_at timestamptz,
  unique (campaign_id, seq)
);

create table public.proofs (
  id             uuid primary key default gen_random_uuid(),
  tranche_id     uuid not null references public.tranches (id),
  campaign_id    uuid not null references public.campaigns (id),
  submitted_by   uuid not null references public.profiles (id),
  file_name      text not null,
  file_hash      text not null,
  file_size      int  not null,
  mime_type      text not null,
  file_ref       text,
  claimed_amount bigint not null,
  note           text not null default '',
  flags          text[] not null default '{}',
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_id    uuid references public.profiles (id),
  review_note    text not null default '',
  created_at     timestamptz not null default now(),
  reviewed_at    timestamptz
);
create index proofs_hash on public.proofs (file_hash);
create unique index proofs_one_pending on public.proofs (tranche_id) where status = 'pending';

create table public.pools (
  id               uuid primary key default gen_random_uuid(),
  sponsor_id       uuid not null references public.profiles (id),
  name             text not null,
  description      text not null default '',
  budget           bigint not null check (budget > 0),
  ratio            numeric(4, 2) not null check (ratio > 0 and ratio <= 3),
  cap_per_campaign bigint not null check (cap_per_campaign > 0),
  fields           text[] not null default '{}',
  states           text[] not null default '{}',
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);

create table public.donations (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id),
  donor_id    uuid references public.profiles (id),
  donor_name  text not null,
  amount      bigint not null check (amount > 0),
  message     text not null default '',
  anonymous   boolean not null default false,
  pool_id     uuid references public.pools (id),
  match_of    uuid references public.donations (id),
  created_at  timestamptz not null default now()
);
create index donations_campaign on public.donations (campaign_id);

create table public.ledger_entries (
  id          uuid primary key default gen_random_uuid(),
  txn_id      uuid not null,
  account     text not null,
  amount      bigint not null check (amount <> 0),
  kind        text not null check (kind in ('donation', 'match', 'pool_funding', 'release', 'refund')),
  campaign_id uuid references public.campaigns (id),
  tranche_id  uuid references public.tranches (id),
  donation_id uuid references public.donations (id),
  pool_id     uuid references public.pools (id),
  memo        text not null default '',
  created_at  timestamptz not null default now()
);
create index ledger_account on public.ledger_entries (account);
create index ledger_campaign on public.ledger_entries (campaign_id);
create index ledger_txn on public.ledger_entries (txn_id);

create table public.updates (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  author_id   uuid not null references public.profiles (id),
  tranche_id  uuid references public.tranches (id),
  body        text not null,
  created_at  timestamptz not null default now()
);

-- --------------------------------------------------------- ledger integrity

create function public.ledger_txn_balances() returns trigger
language plpgsql as $$
declare total bigint;
begin
  select coalesce(sum(amount), 0) into total from public.ledger_entries where txn_id = new.txn_id;
  if total <> 0 then
    raise exception 'ledger transaction % does not balance (off by %)', new.txn_id, total;
  end if;
  return null;
end $$;

-- Deferred: legs are inserted one by one; the check runs once at COMMIT.
create constraint trigger ledger_balanced
  after insert on public.ledger_entries
  deferrable initially deferred
  for each row execute function public.ledger_txn_balances();

create function public.ledger_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'ledger_entries is append-only; post a reversing transaction instead';
end $$;

create trigger ledger_no_update before update or delete on public.ledger_entries
  for each row execute function public.ledger_append_only();

-- ------------------------------------------------------------------ helpers

create function public.account_balance(p_account text) returns bigint
language sql stable as $$
  select coalesce(sum(amount), 0)::bigint from public.ledger_entries where account = p_account
$$;

create function public.campaign_raised(p_campaign uuid) returns bigint
language sql stable as $$
  select coalesce(sum(amount), 0)::bigint from public.ledger_entries
  where account = 'escrow:' || p_campaign and kind in ('donation', 'match')
$$;

create function public.post_leg(
  p_txn uuid, p_account text, p_amount bigint, p_kind text, p_memo text,
  p_campaign uuid default null, p_tranche uuid default null, p_donation uuid default null, p_pool uuid default null
) returns void
language sql as $$
  insert into public.ledger_entries (txn_id, account, amount, kind, memo, campaign_id, tranche_id, donation_id, pool_id)
  values (p_txn, p_account, p_amount, p_kind, p_memo, p_campaign, p_tranche, p_donation, p_pool)
$$;

create function public.current_profile() returns public.profiles
language sql stable security definer set search_path = public as $$
  select * from public.profiles where user_id = auth.uid()
$$;

-- The tranche a student may prove right now: the first non-final tranche,
-- if raised money covers it and every tranche before it.
create function public.submittable_tranche(p_campaign uuid) returns public.tranches
language plpgsql stable as $$
declare
  t public.tranches;
  remaining bigint := public.campaign_raised(p_campaign);
begin
  for t in select * from public.tranches where campaign_id = p_campaign order by seq loop
    if t.status = 'pending' then
      if remaining >= t.amount then return t; end if;
      return null;
    end if;
    remaining := remaining - t.amount;
  end loop;
  return null;
end $$;

-- ------------------------------------------------------------- operations

-- PAYMENT RAIL: in this build the browser calls donate() directly ("test
-- mode"). In production, call it from the payment provider's webhook with
-- the service role after the charge is captured, and revoke it from anon.
create function public.donate(
  p_campaign uuid, p_amount bigint, p_message text default '', p_anonymous boolean default false, p_guest_name text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me        public.profiles := public.current_profile();
  c         public.campaigns;
  goal      bigint;
  remaining bigint;
  room      bigint;
  gift_id   uuid;
  match_id  uuid;
  best_pool public.pools;
  best_amt  bigint := 0;
  p         public.pools;
  amt       bigint;
  donor_nm  text;
begin
  -- Row lock serialises concurrent gifts to one campaign, so "remaining"
  -- and pool caps can't be raced past.
  select * into c from public.campaigns where id = p_campaign for update;
  if not found then raise exception 'Campaign not found'; end if;
  if c.status <> 'active' then raise exception 'This campaign is no longer accepting gifts'; end if;
  if p_amount < 1000 then raise exception 'The minimum gift is ₹10'; end if;
  if me.id is not null and me.id = c.student_id then raise exception 'You can’t donate to your own campaign'; end if;

  select coalesce(sum(amount), 0) into goal from public.tranches where campaign_id = c.id;
  remaining := greatest(0, goal - public.campaign_raised(c.id));
  if p_amount > remaining then raise exception 'This campaign only needs % more rupees', remaining / 100.0; end if;

  -- Best matching pool (most generous; ties → oldest).
  room := remaining - p_amount;
  if room > 0 then
    for p in
      select * from public.pools
      where active
        and (cardinality(fields) = 0 or c.field = any (fields))
        and (cardinality(states) = 0 or c.state = any (states))
      order by created_at
      for update
    loop
      amt := floor(least(
        p_amount * p.ratio,
        p.cap_per_campaign - coalesce((select sum(amount) from public.donations where pool_id = p.id and campaign_id = c.id), 0),
        public.account_balance('pool:' || p.id),
        room
      ));
      if amt > best_amt then best_amt := amt; best_pool := p; end if;
    end loop;
  end if;

  donor_nm := coalesce(me.display_name, nullif(trim(p_guest_name), ''), 'Guest');
  insert into public.donations (campaign_id, donor_id, donor_name, amount, message, anonymous)
  values (c.id, me.id, donor_nm, p_amount, left(trim(coalesce(p_message, '')), 280), coalesce(p_anonymous, false))
  returning id into gift_id;

  declare txn uuid := gen_random_uuid(); begin
    perform public.post_leg(txn, 'external', -p_amount, 'donation',
      'Gift from ' || case when p_anonymous then 'anonymous' else donor_nm end, c.id, null, gift_id);
    perform public.post_leg(txn, 'escrow:' || c.id, p_amount, 'donation',
      'Gift from ' || case when p_anonymous then 'anonymous' else donor_nm end, c.id, null, gift_id);
  end;

  if best_amt > 0 then
    insert into public.donations (campaign_id, donor_id, donor_name, amount, pool_id, match_of)
    values (c.id, best_pool.sponsor_id, best_pool.name, best_amt, best_pool.id, gift_id)
    returning id into match_id;
    declare txn uuid := gen_random_uuid(); begin
      perform public.post_leg(txn, 'pool:' || best_pool.id, -best_amt, 'match', 'Matched by ' || best_pool.name, c.id, null, match_id, best_pool.id);
      perform public.post_leg(txn, 'escrow:' || c.id, best_amt, 'match', 'Matched by ' || best_pool.name, c.id, null, match_id, best_pool.id);
    end;
  end if;

  return jsonb_build_object('gift_id', gift_id, 'match_id', match_id, 'matched', best_amt, 'pool', best_pool.name);
end $$;

create function public.create_campaign(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  me   public.profiles := public.current_profile();
  inst public.institutions;
  cid  uuid := gen_random_uuid();
  slug text;
  t    jsonb;
  i    int := 0;
begin
  if me.id is null or me.role <> 'student' then raise exception 'Only student accounts can start a campaign'; end if;
  if exists (select 1 from public.campaigns where student_id = me.id and status = 'active') then
    raise exception 'You already have an active campaign';
  end if;
  select * into inst from public.institutions where id = (p ->> 'institutionId')::uuid;
  if not found then raise exception 'Institution not found'; end if;
  if length(trim(p ->> 'title')) < 8 then raise exception 'Title is too short'; end if;
  if length(trim(p ->> 'story')) < 200 then raise exception 'Story must be at least 200 characters'; end if;
  if jsonb_array_length(p -> 'tranches') not between 1 and 8 then raise exception 'Use 1–8 milestones'; end if;

  slug := left(trim(both '-' from regexp_replace(lower(p ->> 'title'), '[^a-z0-9]+', '-', 'g')), 48) || '-' || left(cid::text, 6);

  insert into public.campaigns (id, slug, student_id, institution_id, title, summary, story, field, program,
    year_of_study, city, state, payout_to, email_verified, pledge_forward)
  values (cid, slug, me.id, inst.id, trim(p ->> 'title'), trim(p ->> 'summary'), trim(p ->> 'story'), p ->> 'field',
    coalesce(trim(p ->> 'program'), ''), coalesce((p ->> 'yearOfStudy')::int, 1), inst.city, inst.state,
    coalesce(p ->> 'payoutTo', 'institution'),
    coalesce(lower(me.email) like '%@' || inst.email_domain, false),
    coalesce((p ->> 'pledgeForward')::boolean, false));

  for t in select * from jsonb_array_elements(p -> 'tranches') loop
    i := i + 1;
    insert into public.tranches (campaign_id, seq, title, purpose, amount, due_date)
    values (cid, i, trim(t ->> 'title'), coalesce(trim(t ->> 'purpose'), ''), (t ->> 'amount')::bigint, (t ->> 'dueDate')::date);
  end loop;
  return slug;
end $$;

create function public.submit_proof(
  p_campaign uuid, p_file_name text, p_file_hash text, p_file_size int, p_mime text,
  p_file_ref text, p_claimed bigint, p_note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me    public.profiles := public.current_profile();
  c     public.campaigns;
  t     public.tranches;
  flags text[] := '{}';
  pid   uuid;
begin
  select * into c from public.campaigns where id = p_campaign for update;
  if me.id is null or me.id <> c.student_id then raise exception 'Only the student can submit proof'; end if;
  if c.status <> 'active' then raise exception 'Campaign is not active'; end if;
  t := public.submittable_tranche(c.id);
  if t.id is null then raise exception 'No milestone is ready for proof yet — it must be fully funded first'; end if;
  if exists (select 1 from public.proofs where tranche_id = t.id and status = 'pending') then
    raise exception 'A proof for this milestone is already waiting for review';
  end if;

  -- Same automated checks as src/domain/trust.ts#checkProof
  if exists (select 1 from public.proofs where file_hash = p_file_hash) then flags := flags || 'duplicate_file'; end if;
  if abs(p_claimed - t.amount) > t.amount * 0.1 then flags := flags || 'amount_mismatch'; end if;
  if p_mime not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp') then flags := flags || 'unsupported_type'; end if;
  if p_file_size < 10240 then flags := flags || 'tiny_file'; end if;

  insert into public.proofs (tranche_id, campaign_id, submitted_by, file_name, file_hash, file_size, mime_type,
    file_ref, claimed_amount, note, flags)
  values (t.id, c.id, me.id, p_file_name, p_file_hash, p_file_size, p_mime, p_file_ref, p_claimed, left(trim(p_note), 1000), flags)
  returning id into pid;
  return pid;
end $$;

create function public.review_proof(p_proof uuid, p_approve boolean, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me  public.profiles := public.current_profile();
  pr  public.proofs;
  c   public.campaigns;
  t   public.tranches;
  txn uuid := gen_random_uuid();
begin
  if me.id is null or me.role <> 'verifier' then raise exception 'Only verifiers can review proofs'; end if;
  select * into pr from public.proofs where id = p_proof for update;
  if not found then raise exception 'Proof not found'; end if;
  if pr.status <> 'pending' then raise exception 'This proof was already reviewed'; end if;
  select * into c from public.campaigns where id = pr.campaign_id for update;
  if c.status <> 'active' then raise exception 'Campaign is not active'; end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Tell the student why it was rejected'; end if;

  update public.proofs set status = case when p_approve then 'approved' else 'rejected' end,
    reviewer_id = me.id, review_note = trim(coalesce(p_note, '')), reviewed_at = now()
  where id = pr.id;
  if not p_approve then return 0; end if;

  select * into t from public.tranches where id = pr.tranche_id for update;
  if public.account_balance('escrow:' || c.id) < t.amount then raise exception 'Escrow does not cover this milestone'; end if;

  update public.tranches set status = 'released', released_at = now() where id = t.id;
  perform public.post_leg(txn, 'escrow:' || c.id, -t.amount, 'release', 'Released “' || t.title || '”', c.id, t.id);
  perform public.post_leg(txn, 'payout:' || c.id, t.amount, 'release', 'Released “' || t.title || '”', c.id, t.id);

  if not exists (select 1 from public.tranches where campaign_id = c.id and status <> 'released') then
    update public.campaigns set status = 'completed' where id = c.id;
  end if;
  return t.amount;
end $$;

create function public.verify_enrolment(p_campaign uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (public.current_profile()).role is distinct from 'verifier' then raise exception 'Only verifiers can do this'; end if;
  update public.campaigns set enrolment_verified = true where id = p_campaign;
end $$;

-- Pro-rata refund of whatever is still in escrow. Matched money goes back to
-- its pool; people's money goes back out through the payment rail.
create function public.abandon_campaign(p_campaign uuid, p_reason text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me        public.profiles := public.current_profile();
  c         public.campaigns;
  escrow    bigint;
  raised    bigint;
  remainder bigint;
  d         record;
  share     bigint;
  first     boolean := true;
  txn       uuid;
begin
  select * into c from public.campaigns where id = p_campaign for update;
  if not found then raise exception 'Campaign not found'; end if;
  if me.id is null or (me.id <> c.student_id and me.role <> 'verifier') then raise exception 'Not allowed'; end if;
  if c.status <> 'active' then raise exception 'Campaign is not active'; end if;

  update public.campaigns set status = 'abandoned' where id = c.id;
  update public.tranches set status = 'refunded' where campaign_id = c.id and status = 'pending';
  update public.proofs set status = 'rejected', review_note = 'Campaign closed', reviewed_at = now()
    where campaign_id = c.id and status = 'pending';

  escrow := public.account_balance('escrow:' || c.id);
  select coalesce(sum(amount), 0) into raised from public.donations where campaign_id = c.id;
  if escrow <= 0 or raised <= 0 then return 0; end if;

  select escrow - coalesce(sum(floor(escrow::numeric * amount / raised)), 0) into remainder
  from public.donations where campaign_id = c.id;

  -- Largest contribution first so it absorbs the rounding remainder.
  for d in
    select * from public.donations where campaign_id = c.id
    order by amount desc, created_at, (pool_id is not null), id
  loop
    share := floor(escrow::numeric * d.amount / raised);
    if first then share := share + remainder; first := false; end if;
    if share > 0 then
      txn := gen_random_uuid();
      perform public.post_leg(txn, 'escrow:' || c.id, -share, 'refund',
        'Refund (' || coalesce(nullif(trim(p_reason), ''), 'campaign closed') || ')', c.id, null, d.id, d.pool_id);
      perform public.post_leg(txn, case when d.pool_id is null then 'external' else 'pool:' || d.pool_id end, share, 'refund',
        'Refund (' || coalesce(nullif(trim(p_reason), ''), 'campaign closed') || ')', c.id, null, d.id, d.pool_id);
    end if;
  end loop;
  return escrow;
end $$;

create function public.create_pool(
  p_name text, p_description text, p_budget bigint, p_ratio numeric, p_cap bigint, p_fields text[], p_states text[]
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me  public.profiles := public.current_profile();
  pid uuid;
  txn uuid := gen_random_uuid();
begin
  if me.id is null or me.role <> 'donor' then raise exception 'Sign in as a donor to sponsor a pool'; end if;
  if p_budget < 100000 then raise exception 'Pools start at ₹1,000'; end if;
  if p_cap <= 0 or p_cap > p_budget then raise exception 'Per-campaign cap must be within the budget'; end if;
  insert into public.pools (sponsor_id, name, description, budget, ratio, cap_per_campaign, fields, states)
  values (me.id, trim(p_name), trim(coalesce(p_description, '')), p_budget, p_ratio, p_cap, coalesce(p_fields, '{}'), coalesce(p_states, '{}'))
  returning id into pid;
  perform public.post_leg(txn, 'external', -p_budget, 'pool_funding', me.display_name || ' funded “' || trim(p_name) || '”', null, null, null, pid);
  perform public.post_leg(txn, 'pool:' || pid, p_budget, 'pool_funding', me.display_name || ' funded “' || trim(p_name) || '”', null, null, null, pid);
  return pid;
end $$;

create function public.post_update(p_campaign uuid, p_body text, p_tranche uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me  public.profiles := public.current_profile();
  uid uuid;
begin
  if me.id is null or me.id <> (select student_id from public.campaigns where id = p_campaign) then
    raise exception 'Only the student can post updates';
  end if;
  if length(trim(p_body)) < 10 then raise exception 'Write at least a sentence'; end if;
  insert into public.updates (campaign_id, author_id, tranche_id, body)
  values (p_campaign, me.id, p_tranche, left(trim(p_body), 2000)) returning id into uid;
  return uid;
end $$;

create function public.update_profile(p_display_name text, p_bio text, p_interests jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update public.profiles
     set display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
         bio = coalesce(p_bio, bio),
         interests = coalesce(p_interests, interests)
   where user_id = auth.uid();
end $$;

-- New auth user → profile. Self-signup can be student or donor; verifiers
-- are promoted by an admin (update profiles set role = 'verifier').
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, display_name, role, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
    case when new.raw_user_meta_data ->> 'role' = 'student' then 'student' else 'donor' end,
    lower(new.email)
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------- access control

alter table public.profiles       enable row level security;
alter table public.institutions   enable row level security;
alter table public.campaigns      enable row level security;
alter table public.tranches       enable row level security;
alter table public.proofs         enable row level security;
alter table public.pools          enable row level security;
alter table public.donations      enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.updates        enable row level security;

create policy "public read" on public.profiles       for select using (true);
create policy "public read" on public.institutions   for select using (true);
create policy "public read" on public.campaigns      for select using (true);
create policy "public read" on public.tranches       for select using (true);
create policy "public read" on public.proofs         for select using (true);
create policy "public read" on public.pools          for select using (true);
create policy "public read" on public.donations      for select using (true);
create policy "public read" on public.ledger_entries for select using (true);
create policy "public read" on public.updates        for select using (true);

-- No insert/update/delete policies: direct writes are denied; use the functions.
-- Column-level hiding of private fields.
revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, role, bio, city, state, interests, created_at) on public.profiles to anon, authenticated;
revoke select on public.proofs from anon, authenticated;
grant select (id, tranche_id, campaign_id, submitted_by, file_name, file_hash, file_size, mime_type, claimed_amount,
  note, flags, status, reviewer_id, review_note, created_at, reviewed_at) on public.proofs to anon, authenticated;

-- Private fields for the caller's own profile.
create function public.my_profile() returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(p) from public.profiles p where user_id = auth.uid()
$$;

revoke execute on all functions in schema public from public;
grant execute on function
  public.donate(uuid, bigint, text, boolean, text),
  public.my_profile(),
  public.account_balance(text),
  public.campaign_raised(uuid)
to anon, authenticated;
grant execute on function
  public.create_campaign(jsonb),
  public.submit_proof(uuid, text, text, int, text, text, bigint, text),
  public.review_proof(uuid, boolean, text),
  public.verify_enrolment(uuid),
  public.abandon_campaign(uuid, text),
  public.create_pool(text, text, bigint, numeric, bigint, text[], text[]),
  public.post_update(uuid, text, uuid),
  public.update_profile(text, text, jsonb)
to authenticated;
