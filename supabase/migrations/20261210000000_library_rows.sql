-- DATA-3 / DATA-6: everything that isn't an entry (prompts, sessions, map, insights,
-- entry stamps, import history, settings) is kept in the cloud too, so a reinstall
-- or a new phone gets it all back on sign-in. Rows are never deleted.
-- Mirrors MemoryLibraryRemote in src/sync/library.ts. Never edit once applied.

create table public.library_rows (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete restrict,
  kind       text not null,
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

grant select, insert, update on public.library_rows to authenticated;
alter table public.library_rows enable row level security;
create policy library_select on public.library_rows for select using (user_id = auth.uid());
create policy library_insert on public.library_rows for insert with check (user_id = auth.uid());
create policy library_update on public.library_rows for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No delete policy or grant: library rows cannot be deleted through the API.
