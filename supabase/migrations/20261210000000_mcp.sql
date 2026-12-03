-- AI assistants (MCP clients such as Claude) the user has connected through OAuth.
-- One row per (user, client). The app reads and deletes its own rows (Settings → Connected apps);
-- only the `mcp` Edge Function reads sealed_key.

create table mcp_grants (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  client_id text not null check (length(client_id) between 1 and 200),
  client_name text check (length(client_name) <= 200),
  -- IANA zone of the browser that approved: the server computes "today" in it
  timezone text not null default 'UTC' check (length(timezone) <= 64),
  -- end-to-end encrypted accounts only: a copy of the data key sealed for this grant under the
  -- function's MCP_KEY (user id and client id bound in). Null = the assistant can't read encrypted text.
  sealed_key text check (length(sealed_key) <= 400),
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);

alter table mcp_grants enable row level security;
create policy owner_all on mcp_grants for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on mcp_grants from anon;
grant select, insert, update, delete on mcp_grants to authenticated;

-- An assistant's copy of the data key must not outlive the encryption it opens. When encryption is
-- turned off or the vault is deleted (a reset), every sealed copy goes with it, whatever the client did.
-- Runs as the caller, so row-level security still applies (a user's own rows).
create function mcp_drop_keys() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.mcp_grants set sealed_key = null where user_id = old.user_id and sealed_key is not null;
  return null;
end $$;

create trigger vault_turned_off after update on vault
  for each row when (old.wrapped_by_passphrase is not null and new.wrapped_by_passphrase is null)
  execute function mcp_drop_keys();
create trigger vault_deleted after delete on vault
  for each row when (old.wrapped_by_passphrase is not null)
  execute function mcp_drop_keys();
