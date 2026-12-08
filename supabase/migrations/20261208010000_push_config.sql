-- NOTIF-1: the reminder key pair lives in Supabase Vault, not in the app or in
-- anything the owner copies. Only the send-reminders function (service role)
-- can read it. Additive: a new function, nothing existing changes.
-- On the server this was created as language sql (same body and grants). Here it is
-- plpgsql so the Vault lookup resolves when called, which lets CI test it without Vault.
create or replace function public.daybook_push_config()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return jsonb_build_object(
    'vapid_public_key', (select decrypted_secret from vault.decrypted_secrets where name = 'daybook_vapid_public'),
    'vapid_private_jwk', (select decrypted_secret from vault.decrypted_secrets where name = 'daybook_vapid_private_jwk')
  );
end;
$$;

revoke execute on function public.daybook_push_config() from public;
revoke execute on function public.daybook_push_config() from anon, authenticated;
grant execute on function public.daybook_push_config() to service_role;
