import { createClient } from '@supabase/supabase-js';

// Anon key is public by design; RLS (see supabase/migrations) is what protects the data.
export const supabase = createClient(
	import.meta.env.VITE_SUPABASE_URL,
	import.meta.env.VITE_SUPABASE_ANON_KEY
);
