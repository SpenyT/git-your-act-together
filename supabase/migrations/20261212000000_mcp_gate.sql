-- An assistant's OAuth access token is the user's own session plus a client_id claim, so on its own
-- it could call the database API directly and do anything the user can (including deletes). The
-- `mcp` function is the only thing that should use such a token: it proves itself with a secret
-- header the assistant never sees. Every table gets a restrictive policy: a token with a client_id
-- passes only when that header is right. Ordinary sessions (no client_id) are untouched.

create table private.mcp_gate (hash text primary key); -- sha256 (hex) of the MCP_GATE secret
revoke all on private.mcp_gate from public, anon, authenticated;

create function public.agent_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'client_id', '') = ''
    or exists (
      select 1 from private.mcp_gate g
      where g.hash = encode(sha256(convert_to(
        coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-mcp-gate', ''), 'utf8')), 'hex'));
$$;
revoke all on function public.agent_ok() from public, anon;
grant execute on function public.agent_ok() to authenticated;

-- Every table that exists now. A table added later must call this too (a test checks the migrations).
create function private.gate(t regclass) returns void language plpgsql as $$
begin
  execute format('create policy agent_gate on %s as restrictive for all to authenticated
    using ((select public.agent_ok())) with check ((select public.agent_ok()))', t);
end $$;
revoke all on function private.gate(regclass) from public, anon, authenticated;

select private.gate(format('public.%I', tablename)::regclass) from pg_tables where schemaname = 'public';

-- revoke_device runs with elevated rights (row-level security doesn't apply inside it), so the
-- gate has to be checked by hand: an assistant must not be able to sign the user out of a device.
create or replace function revoke_device(device uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not public.agent_ok() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.devices set revoked_at = now() where id = device and user_id = auth.uid() returning session_id into sid;
  if sid is not null then delete from auth.sessions where id = sid and user_id = auth.uid(); end if;
end $$;
