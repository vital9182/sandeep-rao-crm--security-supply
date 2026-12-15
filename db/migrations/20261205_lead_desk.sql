-- Lead Desk: the Sales team's calling workspace. Additive.
-- Who may use it besides founders, the Chief of Staff and the Sales team lead is a flag on the person.
alter table users add column if not exists lead_desk_access boolean not null default false;

create table if not exists sales_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  phone_key text not null,
  alt_phone text,
  email text,
  company text,
  source text not null default 'Other',
  campaign text,
  form_answers text,
  received_on varchar(10),
  owner_id varchar(255) references users(id) on delete set null,
  owner_name text,
  status text not null default 'New',
  temperature text,
  next_follow_up_at timestamptz,
  next_action text,
  frequency integer not null default 0,
  connected_count integer not null default 0,
  last_touch_at timestamptz,
  last_outcome text,
  won_at timestamptz,
  import_id uuid,
  created_by varchar(255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sales_leads_phone_key on sales_leads (phone_key);
create index if not exists idx_sales_leads_owner on sales_leads (owner_id);
create index if not exists idx_sales_leads_status on sales_leads (status);
create index if not exists idx_sales_leads_follow_up on sales_leads (next_follow_up_at);

-- One row per touch (call, WhatsApp, demo, note). "at" is stamped by the server when it is saved and never edited.
create table if not exists sales_lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references sales_leads(id) on delete cascade,
  user_id varchar(255) references users(id) on delete set null,
  user_name text not null default '',
  at timestamptz not null default now(),
  kind text not null default 'call',
  outcome text,
  note text,
  status_after text,
  temperature_after text,
  next_follow_up_at timestamptz,
  source text not null default 'app'
);
create index if not exists idx_sales_lead_activities_lead on sales_lead_activities (lead_id, at desc);
create index if not exists idx_sales_lead_activities_user_day on sales_lead_activities (user_id, at);
create index if not exists idx_sales_lead_activities_at on sales_lead_activities (at);

-- One row per upload or paste, with what happened to each row
create table if not exists sales_lead_imports (
  id uuid primary key default gen_random_uuid(),
  user_id varchar(255) references users(id) on delete set null,
  user_name text not null default '',
  file_name text,
  mode text not null default 'file',
  rows_read integer not null default 0,
  added integer not null default 0,
  duplicates integer not null default 0,
  skipped integer not null default 0,
  report jsonb,
  created_at timestamptz not null default now()
);

alter table sales_leads enable row level security;
alter table sales_lead_activities enable row level security;
alter table sales_lead_imports enable row level security;
do $$ declare t text; begin
  foreach t in array array['sales_leads', 'sales_lead_activities', 'sales_lead_imports'] loop
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on %I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on %I from authenticated', t); end if;
  end loop;
end $$;
