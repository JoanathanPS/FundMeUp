-- FundMeUp read model. The chain is the source of truth; `chain_events` is an
-- append-only copy of every contract log, and the other tables are projections
-- rebuilt from it (see indexer/project.ts). Amounts are wei in numeric(78,0).

create table if not exists indexer_state (
  id          int primary key default 1 check (id = 1),
  chain_id    int not null,
  last_block  bigint not null,
  updated_at  timestamptz not null default now()
);

create table if not exists chain_events (
  block_number  bigint not null,
  log_index     int not null,
  tx_hash       text not null,
  block_time    timestamptz not null,
  contract      text not null,
  name          text not null,
  scholarship_id bigint,
  actor         text,
  amount        numeric(78,0),
  args          jsonb not null,
  primary key (block_number, log_index)
);
create index if not exists chain_events_scholarship on chain_events (scholarship_id, block_number desc);
create index if not exists chain_events_recent on chain_events (block_number desc, log_index desc);
create index if not exists chain_events_actor on chain_events (actor);

create table if not exists scholarships (
  id                bigint primary key,
  student           text not null,
  goal              numeric(78,0) not null,
  raised            numeric(78,0) not null default 0,
  withdrawn         numeric(78,0) not null default 0,
  refunded          numeric(78,0) not null default 0,
  deadline          timestamptz not null,
  status            text not null default 'active',
  current_milestone int not null default 0,
  approved_bps      int not null default 0,
  donor_count       int not null default 0,
  metadata_uri      text not null,
  metadata          jsonb,
  created_at        timestamptz not null,
  created_tx        text not null
);
create index if not exists scholarships_student on scholarships (student);

create table if not exists milestones (
  scholarship_id bigint not null references scholarships(id),
  idx            int not null,
  bps            int not null,
  state          text not null default 'pending',
  risk_score     int,
  proof_uri      text,
  submitted_at   timestamptz,
  decided_at     timestamptz,
  reject_reason  text,
  primary key (scholarship_id, idx)
);

create table if not exists contributions (
  scholarship_id bigint not null references scholarships(id),
  donor          text not null,
  amount         numeric(78,0) not null default 0,
  refunded       boolean not null default false,
  first_at       timestamptz not null,
  primary key (scholarship_id, donor)
);
create index if not exists contributions_donor on contributions (donor);

create table if not exists students (
  address      text primary key,
  token_id     bigint not null,
  institution  text not null,
  ai_score     int not null,
  active       boolean not null default true,
  verified_at  timestamptz not null
);

-- Off-chain: content-addressed file store. `cid` is a real IPFS CIDv1 (raw, sha2-256)
-- computed locally, so URIs are IPFS-compatible whether or not they get pinned.
create table if not exists blobs (
  cid         text primary key,
  mime        text not null,
  size        int not null,
  bytes       bytea not null,
  uploader    text,
  pinned      boolean not null default false,
  created_at  timestamptz not null default now()
);

-- AI proof pipeline output. The same file can be (mis)used for several milestones,
-- so a review belongs to (file, scholarship, milestone).
create table if not exists proof_reviews (
  cid            text not null,
  scholarship_id bigint not null,
  milestone      int not null,
  risk_score     int not null,
  recommendation text not null,
  flags          jsonb not null,
  extraction     jsonb not null,
  extractor      text not null,
  created_at     timestamptz not null default now(),
  primary key (cid, scholarship_id, milestone)
);
alter table proof_reviews add column if not exists checks jsonb not null default '[]'::jsonb;

-- Enrolment applications: a student uploads proof of enrolment, the AI checks it,
-- a verifier mints the soulbound credential on-chain.
create table if not exists applications (
  id           bigserial primary key,
  address      text not null,
  institution  text not null,
  program      text not null,
  doc_cid      text not null references blobs(cid),
  review       jsonb not null,
  ai_score     int not null,
  status       text not null default 'pending',
  created_at   timestamptz not null default now()
);
create unique index if not exists applications_open on applications (address) where status = 'pending';

create table if not exists siwe_nonces (
  nonce       text primary key,
  expires_at  timestamptz not null
);

create table if not exists demo_actions (
  id         bigserial primary key,
  ip_hash    text not null,
  action     text not null,
  tx_hash    text,
  created_at timestamptz not null default now()
);
create index if not exists demo_actions_recent on demo_actions (ip_hash, created_at desc);
