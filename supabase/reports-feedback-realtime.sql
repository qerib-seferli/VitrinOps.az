begin;

-- The existing feedback SELECT policy continues to scope delivery to authorized branch users.
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables
  ) and not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'feedback'
  ) then
    alter publication supabase_realtime add table public.feedback;
  end if;
end $$;

commit;
