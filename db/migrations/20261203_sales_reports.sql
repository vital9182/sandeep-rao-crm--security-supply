-- Daily numbers the Sales team reports (calls, CD, follow-ups, orders, order value, demos).
-- Additive. A report is kept even if its story or person is later removed (names are copied).
create table if not exists sales_reports (
  id uuid primary key default gen_random_uuid(),
  story_id uuid references stories(id) on delete set null,
  user_id varchar(255) references users(id) on delete set null,
  user_name text not null default '',
  report_date varchar(10) not null,
  product text not null default 'razorveda',
  calls integer,
  connected integer,
  follow_ups integer,
  orders integer,
  order_value numeric(14,2),
  demos_booked integer,
  demos_done integer,
  target_value numeric(14,2),
  reason text,
  notes text,
  source text not null default 'form',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sales_reports_story_key on sales_reports (story_id);
create unique index if not exists sales_reports_person_day_key on sales_reports (user_id, product, report_date);
create index if not exists idx_sales_reports_date on sales_reports (report_date);
alter table sales_reports enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on sales_reports from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on sales_reports from authenticated; end if;
end $$;
