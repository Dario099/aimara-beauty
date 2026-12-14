import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase';

/** Devuelve el id del usuario si tiene sesión y figura en admin_users; si no, null. */
export async function obtenerAdmin(): Promise<string | null> {
  const almacen = await cookies();

  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => almacen.getAll(),
        setAll: () => {}, // la renovación de la sesión se hace en middleware.ts (pendiente)
      },
    }
  );

  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;

  const { data } = await getAdminClient()
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  return data ? user.id : null;
}
