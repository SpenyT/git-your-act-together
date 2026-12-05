-- A hosted project does not hand a new table to the API roles by itself, so labels, item_labels,
-- project_labels and deps (made after that stopped) answered 403 and the app could not load. State who may use
-- them. Same rules as the other tables: signed-in users go through row security, anon gets nothing. A label's
-- update stays column-level (see 20261217000000_labels.sql), so it is not granted here.
-- Safe to run again; a project whose tables were already open is left as it was.
revoke all on labels, item_labels, project_labels, deps from anon;
grant select, insert, delete on labels to authenticated;
grant select, insert, update, delete on item_labels, project_labels, deps to authenticated;
