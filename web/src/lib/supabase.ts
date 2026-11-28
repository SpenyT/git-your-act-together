import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types.js';

// Anon key is public by design; RLS (see supabase/migrations) is what protects the data.
export const supabase = createClient<Database>(
	import.meta.env.VITE_SUPABASE_URL,
	import.meta.env.VITE_SUPABASE_ANON_KEY
);

/** A row of a public table, e.g. Row<'items'>. */
export type Row<T extends keyof Database['public']['Tables']> =
	Database['public']['Tables'][T]['Row'];
