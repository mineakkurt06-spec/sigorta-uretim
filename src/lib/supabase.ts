import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_UR ?? import.meta.env.SUPABASE_UR ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KE ?? import.meta.env.SUPABASE_ANON_KE ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase bağlantı bilgileri eksik. .env dosyanızı kontrol edin: VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
