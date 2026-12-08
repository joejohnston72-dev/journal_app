-- NOTIF-1: each account sees and changes only its own reminder rows.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.push_subscriptions (endpoint, p256dh, auth, remind_at, tz) values ('https://push.example/a', 'k', 's', '06:45', 'Europe/London');
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.push_subscriptions) <> 0 then raise exception 'saw another account''s reminder'; end if;
end $$;
update public.push_subscriptions set remind_at = '05:00';
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select remind_at from public.push_subscriptions where endpoint = 'https://push.example/a') <> '06:45' then raise exception 'another account changed my reminder'; end if;
end $$;
reset role;

-- The key pair is for the server only.
set role authenticated;
do $$ begin
  perform public.daybook_push_config();
  raise exception 'an app user could read the reminder keys';
exception when insufficient_privilege then null;
end $$;
reset role;
