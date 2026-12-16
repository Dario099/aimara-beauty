import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { z } from 'zod';
import { getAdminClient } from '@/lib/supabase';

const confirmarSchema = z.object({
  metodo_pago: z.string().trim().min(1, 'Selecciona un método de pago').max(80),
  metodo_pago_otro: z.string().trim().max(100).optional(),
});

export async function POST(
  req: Request,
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

  const parsed = confirmarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const metodoFinal =
    parsed.data.metodo_pago === 'Otro'
      ? parsed.data.metodo_pago_otro
        ? `Otro: ${parsed.data.metodo_pago_otro}`
        : 'Otro'
      : parsed.data.metodo_pago;

  const { data: pedido, error: errPed } = await adminClient
    .from('orders')
    .select('id, estado_pago, order_items(product_id, sku_referencia, cantidad)')
    .eq('numero_orden', numeroOrden)
    .maybeSingle();

  if (errPed || !pedido) {
    return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 });
  }

  if (pedido.estado_pago !== 'PENDIENTE_PAGO') {
    return NextResponse.json({ error: 'Este pedido ya fue confirmado.' }, { status: 400 });
  }

  // Descuenta stock de cada producto incluido en la orden
  const items = (pedido.order_items ?? []) as {
    product_id: string;
    sku_referencia: string;
    cantidad: number;
  }[];

  for (const item of items) {
    const { data: prod } = await adminClient
      .from('products')
      .select('id, stock')
      .eq('id', item.product_id)
      .maybeSingle();

    if (prod) {
      const nuevoStock = Math.max(0, Number(prod.stock) - Number(item.cantidad));
      await adminClient
        .from('products')
        .update({ stock: nuevoStock, actualizado_en: new Date().toISOString() })
        .eq('id', prod.id);
    }
  }

  const { error: errUpd } = await adminClient
    .from('orders')
    .update({
      estado_pago: 'PAGADO',
      metodo_pago: metodoFinal,
    })
    .eq('id', pedido.id);

  if (errUpd) {
    return NextResponse.json(
      { error: `No se pudo confirmar el pago: ${errUpd.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, metodo_pago: metodoFinal });
}