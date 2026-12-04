import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && key);

// Wird nur verwendet, wenn isConfigured === true (sonst zeigt main.tsx den Setup-Hinweis).
export const supabase: SupabaseClient = isConfigured
  ? createClient(url!, key!)
  : (null as unknown as SupabaseClient);
