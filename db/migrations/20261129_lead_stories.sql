-- Tasks before the sale: a story (and a repeating task) belongs to a client OR a lead, never both.
-- Additive: every existing row keeps its client_id and satisfies the new check.
begin;

alter table stories add column if not exists lead_id uuid references leads(id) on delete cascade;
alter table stories alter column client_id drop not null;
alter table stories drop constraint if exists stories_client_or_lead;
alter table stories add constraint stories_client_or_lead check (num_nonnulls(client_id, lead_id) = 1);
create index if not exists idx_stories_lead_id on stories (lead_id);

alter table recurring_tasks add column if not exists lead_id uuid references leads(id) on delete cascade;
alter table recurring_tasks alter column client_id drop not null;
alter table recurring_tasks drop constraint if exists recurring_tasks_client_or_lead;
alter table recurring_tasks add constraint recurring_tasks_client_or_lead check (num_nonnulls(client_id, lead_id) = 1);

-- Emails sent from a lead's story have no client
alter table sent_emails alter column client_id drop not null;

commit;
