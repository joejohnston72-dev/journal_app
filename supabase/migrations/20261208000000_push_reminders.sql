-- NOTIF-1: one row per phone that asked for the morning reminder.
-- Additive only: a new table, nothing existing changes.
create table public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  remind_at  time not null default '07:00',
  tz         text not null default 'Europe/London',
  enabled    boolean not null default true,
  last_sent  date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

create policy push_select on public.push_subscriptions for select using (user_id = auth.uid());
create policy push_insert on public.push_subscriptions for insert with check (user_id = auth.uid());
create policy push_update on public.push_subscriptions for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_delete on public.push_subscriptions for delete using (user_id = auth.uid());

-- New projects don't expose tables until granted. The app manages its own phone's row.
grant select, insert, update, delete on public.push_subscriptions to authenticated;
