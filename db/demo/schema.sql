-- Prototype storage for the demo. All records live in one flexible table; a production build would use proper tables.
create table if not exists erp_users (
  id uuid primary key default gen_random_uuid(),
  user_id text not null unique,
  name text not null,
  password_hash text not null,
  is_admin boolean not null default false,
  active boolean not null default true,
  access jsonb not null default '[]',
  companies jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table if not exists erp_records (
  id uuid primary key default gen_random_uuid(),
  collection text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists erp_records_collection_idx on erp_records (collection, created_at);

create table if not exists erp_counters (
  name text primary key,
  value integer not null default 0
);

-- Only the server (direct connection) may touch these: the public Supabase keys get nothing.
alter table erp_users add column if not exists employee_id uuid;
-- One copy of a repeating task per rule and day
create unique index if not exists erp_task_repeat_once on erp_records ((data->>'repeatId'), (data->>'date')) where collection = 'tasks' and data ? 'repeatId';

alter table erp_users enable row level security;
alter table erp_records enable row level security;
alter table erp_counters enable row level security;
revoke all on erp_users, erp_records, erp_counters from anon, authenticated;
