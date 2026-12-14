import 'server-only';
import { createClient } from '@supabase/supabase-js';

/**
 * Cliente con SERVICE ROLE (salta RLS).
 * Úsalo SOLO en route handlers y server components. El import de 'server-only'
 * hace que el build falle si alguien lo importa desde un componente de cliente.
 */
export function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}
