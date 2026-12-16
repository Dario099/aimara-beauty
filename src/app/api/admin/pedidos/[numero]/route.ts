import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getAdminClient } from '@/lib/supabase';

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ numero: string }> }
) {
  const { numero } = await params;
  const numeroOrden = decodeURIComponent(numero);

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
    return NextResponse.json({ error: 'Sesión no autorizada.' }, { status: 401 });
  }

  const adminClient = getAdminClient();
  const { data: adminRow } = await adminClient
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!adminRow) {
    return NextResponse.json({ error: 'Acceso denegado.' }, { status: 403 });
  }

  const { data: pedido, error: errFind } = await adminClient
    .from('orders')
    .select('id')
    .eq('numero_orden', numeroOrden)
    .maybeSingle();

  if (errFind || !pedido) {
    return NextResponse.json({ error: 'No se encontró el pedido.' }, { status: 404 });
  }

  // 1) Eliminar la factura asociada (solo existe en pedidos confirmados)
  const { error: errInvoices } = await adminClient
    .from('invoices')
    .delete()
    .eq('order_id', pedido.id);

  if (errInvoices) {
    return NextResponse.json(
      { error: `Error eliminando la factura del pedido: ${errInvoices.message}` },
      { status: 500 }
    );
  }

  // 2) Eliminar los artículos del pedido
  const { error: errItems } = await adminClient
    .from('order_items')
    .delete()
    .eq('order_id', pedido.id);

  if (errItems) {
    return NextResponse.json(
      { error: `Error eliminando artículos del pedido: ${errItems.message}` },
      { status: 500 }
    );
  }

  // 3) Eliminar el pedido principal
  const { error: errOrder } = await adminClient
    .from('orders')
    .delete()
    .eq('id', pedido.id);

  if (errOrder) {
    return NextResponse.json(
      { error: `Error eliminando el pedido: ${errOrder.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}