-- Passkey unlock, a device list the user can cut off, and key rotation (see web/src/lib/vault.ts).

-- A third wrapped copy of the data key, opened by a WebAuthn PRF secret that only the passkey can give.
create table vault_passkeys (
  credential_id text primary key check (length(credential_id) <= 1400),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null check (length(label) <= 100),
  wrapped_key text not null check (length(wrapped_key) <= 200),
  created_at timestamptz not null default now()
);
create index vault_passkeys_user_idx on vault_passkeys (user_id);

-- Each browser registers itself, so it can be listed and cut off.
create table devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  session_id uuid, -- the JWT's session_id claim, to end that session
  label text not null check (length(label) <= 100),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index devices_user_idx on devices (user_id);

alter table vault_passkeys enable row level security;
create policy owner_all on vault_passkeys for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on vault_passkeys from anon;
grant select, insert, update, delete on vault_passkeys to authenticated;

alter table devices enable row level security;
create policy owner_all on devices for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on devices from anon;
grant select, insert, update, delete on devices to authenticated;

-- Rotation in progress: the old data key, wrapped by the new one, until every row is re-encrypted.
alter table vault add column wrapped_previous text check (length(wrapped_previous) <= 200);
alter table vault drop constraint vault_check;
alter table vault add constraint vault_check check (
  (kdf is null and kdf_params is null and kdf_salt is null and wrapped_by_passphrase is null and wrapped_by_recovery is null and wrapped_previous is null)
  or (kdf is not null and kdf_params is not null and kdf_salt is not null and wrapped_by_passphrase is not null and wrapped_by_recovery is not null)
);

-- Revoke one device: flag it and end its session. Owner only.
create function revoke_device(device uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  update public.devices set revoked_at = now() where id = device and user_id = auth.uid() returning session_id into sid;
  if sid is not null then delete from auth.sessions where id = sid and user_id = auth.uid(); end if;
end $$;
revoke execute on function revoke_device from public, anon;
grant execute on function revoke_device to authenticated;
