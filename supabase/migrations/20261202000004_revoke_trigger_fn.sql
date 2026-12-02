-- The auth trigger function must not be callable via the REST API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
