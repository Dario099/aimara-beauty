import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase';
import { PanelAdminUnificado, type PedidoFila } from './PanelAdminUnificado';

async function ContenidoAdmin() {
  await connection();
  const almacen = await cookies();
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => almacen.getAll(),
        setAll: () => {},
      },
    }
  );

  const {
    data: { user },
  } = await sb.auth.getUser();

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-2xl bg-[#EAE0D5] p-6 text-center">
        <p className="font-serif text-xl">No se detectó sesión activa</p>
        <p className="mt-2 text-sm">Inicia sesión nuevamente para acceder al panel.</p>
        <a
          href="/admin/login"
          className="mt-4 inline-block rounded-full bg-[#96644B] px-5 py-2 text-sm text-white"
        >
          Ir a iniciar sesión
        </a>
      </div>
    );
  }

  const { data: adminRow, error: adminError } = await getAdminClient()
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (adminError || !adminRow) {
    return (
      <div className="mx-auto max-w-lg space-y-3 rounded-2xl bg-[#EAE0D5] p-6">
        <p className="font-serif text-xl">Acceso bloqueado en verificación admin</p>
        <p className="text-sm">
          <strong>Correo:</strong> {user.email}
        </p>
        <p className="text-sm text-red-800">
          {adminError ? adminError.message : 'Usuario no autorizado en admin_users.'}
        </p>
        <a
          href="/admin/login"
          className="inline-block rounded-full bg-[#96644B] px-5 py-2 text-sm text-white"
        >
          Volver al login
        </a>
      </div>
    );
  }

  const { data } = await getAdminClient()
    .from('orders')
    .select(
      'numero_orden,subtotal,envio,total,estado_pago,metodo_pago,creado_en,' +
        'customers(nombre_completo,cedula,telefono,email,direccion,ciudad,departamento),' +
        'order_items(sku_referencia,nombre_producto,cantidad,precio_unitario)'
    )
    .order('creado_en', { ascending: false });

  const pedidos = (data ?? []) as unknown as PedidoFila[];

  return <PanelAdminUnificado pedidos={pedidos} adminEmail={user.email ?? ''} />;
}

export default function PanelAdministrativo() {
  return (
    <main className="min-h-screen bg-[#F5EFE8] p-6 font-sans text-[#96644B]">
      <Suspense fallback={<p className="text-sm">Cargando panel de administración…</p>}>
        <ContenidoAdmin />
      </Suspense>
    </main>
  );
}