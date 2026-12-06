-- Run after deploying proof-cleanup with JWT gateway verification disabled.
-- Create the Vault secret vitrinops_proof_cleanup in the dashboard.
-- Its value must equal the Edge Function secret PROOF_CLEANUP_SECRET.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if not exists(select 1 from vault.decrypted_secrets where name='vitrinops_proof_cleanup') then
    raise exception 'Vault sirrini yaradın: vitrinops_proof_cleanup';
  end if;
end $$;
select cron.schedule('vitrinops-proof-cleanup','*/5 * * * *',$job$
  select net.http_post(
    url:='https://apajpnmkjlisedpvlqkj.supabase.co/functions/v1/proof-cleanup',
    headers:=jsonb_build_object('Content-Type','application/json','x-cleanup-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='vitrinops_proof_cleanup' limit 1)),
    body:='{}'::jsonb
  );
$job$);
