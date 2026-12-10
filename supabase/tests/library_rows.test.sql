-- DATA-3: each account sees only its own library rows, and rows can't be deleted.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.library_rows (kind, id, data) values ('prompts', 'p1', '{"id":"p1","text":"Mine"}');
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.library_rows) <> 0 then raise exception 'saw another account''s library rows'; end if;
end $$;
update public.library_rows set data = '{"id":"p1","text":"Changed"}';
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select data->>'text' from public.library_rows where id = 'p1') <> 'Mine' then raise exception 'another account changed my prompt'; end if;
end $$;
do $$ begin
  delete from public.library_rows;
  raise exception 'library rows could be deleted';
exception when insufficient_privilege then null;
end $$;
reset role;
