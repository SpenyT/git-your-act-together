-- A no-op the keep-alive workflow calls daily (.github/workflows/keepalive.yml), so a free-tier
-- project isn't paused for inactivity. Reads nothing; safe for anyone to call.
create function public.ping() returns int language sql stable as 'select 1';
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
