-- Rotating the data key (wrapped_previous is set in the same update as the new keys) leaves an
-- assistant's sealed copy holding the old key: it couldn't read new rows, and rows it wrote would
-- be unreadable once the rotation ends. So a rotation drops every copy, like turning encryption off;
-- the assistant stays connected and asks the user to reconnect to read encrypted text again.
create trigger vault_rotated after update on vault
  for each row when (new.wrapped_previous is not null and new.wrapped_previous is distinct from old.wrapped_previous)
  execute function mcp_drop_keys();
