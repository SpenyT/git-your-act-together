-- Live sync: broadcast changes to the user's own rows so other open devices refresh.
-- Realtime applies each table's RLS to inserts and updates, so a client only hears about its own rows.
alter publication supabase_realtime add table courses, items, logs, availability, day_overrides, pins;
