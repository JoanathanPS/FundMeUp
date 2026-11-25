-- Milestone pledges (recurring giving triggered by progress, not the calendar)
-- and concerns (donors flag something; a verifier must answer publicly).

create table public.pledges (
  id                   uuid primary key default gen_random_uuid(),
  campaign_id          uuid not null references public.campaigns (id) on delete cascade,
  donor_id             uuid not null references public.profiles (id),
  amount_per_milestone bigint not null check (amount_per_milestone >= 10000),
  active               boolean not null default true,
  created_at           timestamptz not null default now()
);
create unique index pledges_one_active on public.pledges (campaign_id, donor_id) where active;

create table public.concerns (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  tranche_id  uuid references public.tranches (id),
  raised_by   uuid not null references public.profiles (id),
  body        text not null,
  status      text not null default 'open' check (status in ('open', 'dismissed', 'upheld')),
  resolution  text not null default '',
  resolved_by uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index concerns_one_open on public.concerns (campaign_id, raised_by) where status = 'open';

alter table public.pledges  enable row level security;
alter table public.concerns enable row level security;
create policy "public read" on public.pledges  for select using (true);
create policy "public read" on public.concerns for select using (true);

-- donate() becomes a thin wrapper over _give(), which can also act on behalf
-- of a pledging donor when a milestone is released.
create or replace function public._give(
  p_donor uuid, p_campaign uuid, p_amount bigint, p_message text default '', p_anonymous boolean default false, p_guest_name text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me        public.profiles;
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
  if p_donor is not null then select * into me from public.profiles where id = p_donor; end if;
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


drop function public.donate(uuid, bigint, text, boolean, text);
create function public.donate(
  p_campaign uuid, p_amount bigint, p_message text default '', p_anonymous boolean default false, p_guest_name text default null
) returns jsonb
language sql security definer set search_path = public as $$
  select public._give((public.current_profile()).id, p_campaign, p_amount, p_message, p_anonymous, p_guest_name)
$$;

create or replace function public.review_proof(p_proof uuid, p_approve boolean, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me  public.profiles := public.current_profile();
  pr  public.proofs;
  c   public.campaigns;
  t   public.tranches;
  txn uuid := gen_random_uuid();
  pl  public.pledges;
  remaining bigint;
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
    return t.amount;
  end if;

  -- Fire milestone pledges (oldest first), each capped at what's still needed.
  for pl in select * from public.pledges where campaign_id = c.id and active order by created_at loop
    select coalesce(sum(amount), 0) - public.campaign_raised(c.id) into remaining from public.tranches where campaign_id = c.id;
    exit when remaining < 1000;
    perform public._give(pl.donor_id, c.id, least(pl.amount_per_milestone, remaining),
      'Milestone pledge — given automatically on unlock', false, null);
  end loop;
  return t.amount;
end $$;


create function public.create_pledge(p_campaign uuid, p_amount bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me  public.profiles := public.current_profile();
  c   public.campaigns;
  pid uuid;
begin
  if me.id is null or me.role <> 'donor' then raise exception 'Sign in as a donor to pledge'; end if;
  select * into c from public.campaigns where id = p_campaign;
  if c.status is distinct from 'active' then raise exception 'Campaign is not active'; end if;
  if p_amount < 10000 then raise exception 'Pledges start at ₹100 per milestone'; end if;
  update public.pledges set active = false where campaign_id = c.id and donor_id = me.id and active;
  insert into public.pledges (campaign_id, donor_id, amount_per_milestone) values (c.id, me.id, p_amount) returning id into pid;
  return pid;
end $$;

create function public.cancel_pledge(p_pledge uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.pledges set active = false where id = p_pledge and donor_id = (public.current_profile()).id;
  if not found then raise exception 'Pledge not found'; end if;
end $$;

create function public.raise_concern(p_campaign uuid, p_tranche uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me  public.profiles := public.current_profile();
  cid uuid;
begin
  if me.id is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.donations where campaign_id = p_campaign and donor_id = me.id and pool_id is null) then
    raise exception 'Only people who gave to this campaign can raise a concern';
  end if;
  if length(trim(p_body)) < 20 then raise exception 'Describe the concern in a sentence or two'; end if;
  insert into public.concerns (campaign_id, tranche_id, raised_by, body)
  values (p_campaign, p_tranche, me.id, left(trim(p_body), 1000)) returning id into cid;
  return cid;
exception when unique_violation then
  raise exception 'You already have an open concern on this campaign';
end $$;

create function public.resolve_concern(p_concern uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.profiles := public.current_profile();
begin
  if me.role is distinct from 'verifier' then raise exception 'Only verifiers can resolve concerns'; end if;
  if p_outcome not in ('dismissed', 'upheld') then raise exception 'Invalid outcome'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Explain the decision publicly'; end if;
  update public.concerns set status = p_outcome, resolution = trim(p_note), resolved_by = me.id, resolved_at = now()
  where id = p_concern and status = 'open';
  if not found then raise exception 'Concern not found or already resolved'; end if;
end $$;

-- New functions are executable by PUBLIC by default; lock them down.
revoke execute on function
  public._give(uuid, uuid, bigint, text, boolean, text),
  public.donate(uuid, bigint, text, boolean, text),
  public.review_proof(uuid, boolean, text),
  public.create_pledge(uuid, bigint),
  public.cancel_pledge(uuid),
  public.raise_concern(uuid, uuid, text),
  public.resolve_concern(uuid, text, text)
from public;
grant execute on function public.donate(uuid, bigint, text, boolean, text) to anon, authenticated;
grant execute on function
  public.review_proof(uuid, boolean, text),
  public.create_pledge(uuid, bigint),
  public.cancel_pledge(uuid),
  public.raise_concern(uuid, uuid, text),
  public.resolve_concern(uuid, text, text)
to authenticated;
