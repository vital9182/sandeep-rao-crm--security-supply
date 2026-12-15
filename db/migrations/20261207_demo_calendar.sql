-- Booked demos are put on the Agentix Google Calendar; the lead remembers its event so a changed time updates it and a cancelled demo removes it.
alter table sales_leads add column if not exists demo_event_id text;
alter table sales_leads add column if not exists demo_event_link text;
