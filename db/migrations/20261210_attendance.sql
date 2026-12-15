-- Manual present / absent marks for a person on a day. Without a mark, a day is worked out from whether the person updated their daily stories.
create table if not exists attendance_marks (
  user_id varchar(255) not null references users(id) on delete cascade,
  mark_date varchar(10) not null,
  mark text not null check (mark in ('absent', 'present')),
  marked_by varchar(255),
  marked_by_name text,
  created_at timestamptz not null default now(),
  primary key (user_id, mark_date)
);
alter table attendance_marks enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on attendance_marks from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on attendance_marks from authenticated; end if;
end $$;
