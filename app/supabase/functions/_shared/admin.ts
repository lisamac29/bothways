import { createClient } from 'npm:@supabase/supabase-js@2';

// Supabase injects both. The older service_role key is being retired in 2027.
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>;
const key = secretKeys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

/** Full-access database client. Server side only. */
export const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });
