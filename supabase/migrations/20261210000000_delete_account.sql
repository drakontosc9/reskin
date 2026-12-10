-- Lets a signed-in person delete their own account. Their rows go with it (on delete cascade).
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$ begin delete from auth.users where id = auth.uid(); end; $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
