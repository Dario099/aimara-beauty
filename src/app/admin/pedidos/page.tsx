import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase';
import { ConfirmarPago } from './ConfirmarPago';

type Fila = {
  numero_orden: string;
  total: number;
  creado_en: string;
  customers: {
    nombre_completo: string;
    cedula: string;
    telefono: string;
    email: string;
    direccion: string;
    ciudad: string;
    departamento: string;
  } | null;
  order_items: { sku_referencia: string; nombre_producto: string; cantidad: number }[];
};

async function ListaPedidos() {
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
        <p className="mt-2 text-sm">
          Inicia sesión nuevamente para acceder al panel administrativo.
        </p>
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
          <strong>Correo detectado:</strong> {user.email}
        </p>
        <p className="break-all text-xs">
          <strong>ID de usuario:</strong> {user.id}
        </p>
        <p className="text-sm text-red-800">
          <strong>Motivo:</strong>{' '}
          {adminError
            ? `Error de servidor (${adminError.message}) — revisa SUPABASE_SERVICE_ROLE_KEY en Vercel.`
            : 'Este usuario aún no está registrado en la tabla public.admin_users de Supabase.'}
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
      'numero_orden,total,creado_en,' +
        'customers(nombre_completo,cedula,telefono,email,direccion,ciudad,departamento),' +
        'order_items(sku_referencia,nombre_producto,cantidad)'
    )
    .eq('estado_pago', 'PENDIENTE_PAGO')
    .order('creado_en', { ascending: false });

  const pedidos = (data ?? []) as unknown as Fila[];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#D5BEA5] pb-4">
        <span className="font-serif text-xl">AIMARA · Panel Admin</span>
        <div className="flex gap-2 text-sm">
          <a
            href="/admin/productos"
            className="rounded-full bg-[#96644B] px-4 py-2 text-white hover:bg-[#B89274]"
          >
            Gestionar Productos
          </a>
          <a
            href="/"
            className="rounded-full border border-[#96644B] px-4 py-2 hover:bg-[#EAE0D5]"
          >
            Ver Tienda
          </a>
        </div>
      </div>

      <h1 className="font-serif text-3xl">Pedidos pendientes de pago</h1>
      <p className="mb-6 mt-1 text-sm opacity-80">
        {pedidos.length} {pedidos.length === 1 ? 'pedido esperando' : 'pedidos esperando'} confirmación de pago
      </p>

      <div className="space-y-4">
        {pedidos.map((p) => (
          <article key={p.numero_orden} className="rounded-2xl bg-[#EAE0D5] p-5">
            <div className="flex justify-between">
              <strong>{p.numero_orden}</strong>
              <span>${Number(p.total).toLocaleString('es-CO')} COP</span>
            </div>
            <p className="mt-1 text-sm">
              {p.customers?.nombre_completo} · CC {p.customers?.cedula} · {p.customers?.telefono}
            </p>
            <p className="text-sm">
              {p.customers?.email} · {p.customers?.direccion}, {p.customers?.ciudad},{' '}
              {p.customers?.departamento}
            </p>
            <ul className="mt-2 text-sm">
              {p.order_items.map((i) => (
                <li key={i.sku_referencia}>
                  {i.cantidad} x {i.nombre_producto} (Ref. {i.sku_referencia})
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <ConfirmarPago numero={p.numero_orden} />
            </div>
          </article>
        ))}
        {pedidos.length === 0 && <p className="text-sm">No hay pedidos pendientes.</p>}
      </div>
    </>
  );
}

export default function PedidosPendientes() {
  return (
    <main className="min-h-screen bg-[#F5EFE8] p-6 font-sans text-[#96644B]">
      <Suspense fallback={<p className="text-sm">Cargando pedidos…</p>}>
        <ListaPedidos />
      </Suspense>
    </main>
  );
}