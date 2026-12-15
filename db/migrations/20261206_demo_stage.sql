-- Lead Desk: a real demo time and host, what the next contact is for, and "not lifting" tracking. Additive.
alter table sales_leads add column if not exists demo_at timestamptz;
alter table sales_leads add column if not exists demo_by_id varchar(255) references users(id) on delete set null;
alter table sales_leads add column if not exists demo_by_name text;
alter table sales_leads add column if not exists next_step text;
alter table sales_leads add column if not exists attempts_since_connect integer not null default 0;
alter table sales_leads add column if not exists demo_reminder_stage integer not null default 0; -- 0 none, 1 an hour before, 2 fifteen minutes before, 3 demo time
alter table sales_lead_activities add column if not exists demo_at timestamptz;
alter table sales_lead_activities add column if not exists next_step text;
create index if not exists idx_sales_leads_demo on sales_leads (demo_at) where demo_at is not null;

-- "Follow Up" was a reason to call, not a stage: those leads are people we spoke to who are interested
update sales_leads set status = 'Interested' where status = 'Follow Up';
update sales_lead_activities set status_after = 'Interested' where status_after = 'Follow Up';
