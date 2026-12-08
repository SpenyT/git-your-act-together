-- Deleting a user failed for anyone with a sub-item or with encryption on. The auth server deletes
-- the auth.users row as supabase_auth_admin, which may not write to public tables, and the cascade
-- fires these two triggers as that role: "permission denied for table items" (or mcp_grants), and
-- the whole delete was rolled back.
-- As security definer they run as their owner. Neither reaches past the row that fired it: est_up
-- touches that item's parent (same workspace, by its foreign key), mcp_drop_keys that user's own grants.
alter function private.est_up() security definer;
alter function public.mcp_drop_keys() security definer;
revoke execute on function public.mcp_drop_keys() from public, anon, authenticated;
