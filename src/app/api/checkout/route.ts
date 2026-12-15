import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { getAdminClient } from '@/lib/supabase';
import { notificarAsesoraNuevoPedido } from '@/lib/notificaciones';

const ENVIO_TARIFA = 15000;          // COP, ajusta a tu tarifa real
const ENVIO_GRATIS_DESDE = 250000;   // COP

const checkoutSchema = z.object({
  nombre_completo: z.string().trim().min(5, 'El nombre debe tener al menos 5 caracteres').max(120),
  cedula: z.string().trim().regex(/^\d{6,10}$/, 'La cédula debe tener entre 6 y 10 dígitos'),
  telefono: z.string().trim().regex(/^3\d{9}$/, 'Teléfono celular de 10 dígitos (inicia en 3)'),
  email: z.string().trim().email('Correo electrónico inválido'),
  departamento: z.string().trim().min(2, 'Ingresa el departamento'),
  ciudad: z.string().trim().min(2, 'Ingresa la ciudad'),
  direccion: z.string().trim().min(5, 'La dirección debe tener al menos 5 caracteres').max(200),
  items: z
    .array(z.object({ sku: z.string().min(1).max(40), cantidad: z.number().int().min(1).max(50) }))
    .min(1, 'El carrito está vacío')
    .max(30),
});

// Mensaje genérico: no revelamos cuánto stock queda
const sinDisponibilidad = () =>
  NextResponse.json(
    { error: 'Uno de los productos ya no tiene disponibilidad suficiente. Revisa tu carrito.' },
    { status: 409 }
  );

const errorServidor = () =>
  NextResponse.json({ error: 'Error de servidor, intenta de nuevo.' }, { status: 500 });

export async function POST(req: Request) {
  const bodyCrudo = await req.json().catch(() => null);
  const payloadNormalizado =
    bodyCrudo &&
    typeof bodyCrudo === 'object' &&
    'cliente' in bodyCrudo &&
    bodyCrudo.cliente &&
    typeof bodyCrudo.cliente === 'object'
      ? { ...(bodyCrudo.cliente as Record<string, unknown>), items: bodyCrudo.items }
      : bodyCrudo;

  const parsed = checkoutSchema.safeParse(payloadNormalizado);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const campo = issue.path.join('.');
    return NextResponse.json(
      { error: campo ? `Campo "${campo}": ${issue.message}` : issue.message },
      { status: 400 }
    );
  }
  const datos = parsed.data;
  const supa = getAdminClient();

  // Unifica cantidades por SKU para que las líneas duplicadas no pasen la validación
  const cantidades = new Map<string, number>();
  for (const i of datos.items) cantidades.set(i.sku, (cantidades.get(i.sku) ?? 0) + i.cantidad);

  // 1) Disponibilidad y precios desde la base de datos. No se descuenta stock aquí.
  const { data: productos, error: errProd } = await supa
    .from('products')
    .select('id, sku_referencia, nombre, precio, precio_promocion, es_promocion, stock, activo')
    .in('sku_referencia', [...cantidades.keys()]);
  if (errProd) return errorServidor();

  let subtotal = 0;
  const lineas: {
    product_id: string;
    sku_referencia: string;
    nombre_producto: string;
    cantidad: number;
    precio_unitario: number;
  }[] = [];

  for (const [sku, cantidad] of cantidades) {
    const p = productos?.find((x) => x.sku_referencia === sku);
    if (!p || !p.activo || p.stock < cantidad) return sinDisponibilidad();

    const unitario = p.es_promocion && p.precio_promocion ? Number(p.precio_promocion) : Number(p.precio);
    subtotal += unitario * cantidad;
    lineas.push({
      product_id: p.id,
      sku_referencia: p.sku_referencia,
      nombre_producto: p.nombre,
      cantidad,
      precio_unitario: unitario,
    });
  }

  const envio = subtotal >= ENVIO_GRATIS_DESDE ? 0 : ENVIO_TARIFA;
  const total = subtotal + envio;

  // 2) Cliente: upsert por cédula
  const { data: cliente, error: errCli } = await supa
    .from('customers')
    .upsert(
      {
        cedula: datos.cedula,
        nombre_completo: datos.nombre_completo,
        email: datos.email,
        telefono: datos.telefono,
        departamento: datos.departamento,
        ciudad: datos.ciudad,
        direccion: datos.direccion,
      },
      { onConflict: 'cedula' }
    )
    .select('id')
    .single();
  if (errCli || !cliente) return errorServidor();

  // 3) Pedido en PENDIENTE_PAGO. El stock real se descuenta solo al confirmar el pago.
  const numeroOrden = `AIM-${randomBytes(3).toString('hex').toUpperCase()}`;
  const { data: pedido, error: errPed } = await supa
    .from('orders')
    .insert({
      numero_orden: numeroOrden,
      customer_id: cliente.id,
      subtotal,
      envio,
      total,
      estado_pago: 'PENDIENTE_PAGO',
    })
    .select('id')
    .single();
  if (errPed || !pedido) return errorServidor();

  const { error: errItems } = await supa
    .from('order_items')
    .insert(lineas.map((l) => ({ ...l, order_id: pedido.id })));
  if (errItems) {
    await supa.from('orders').delete().eq('id', pedido.id);
    return errorServidor();
  }

  // 4) Aviso a la asesora. Nunca bloquea ni invalida el pedido.
  await notificarAsesoraNuevoPedido({ numeroOrden, cliente: datos, items: lineas, total });

  return NextResponse.json({
    numero_orden: numeroOrden,
    subtotal,
    envio,
    total,
    items: lineas.map((l) => ({
      nombre: l.nombre_producto,
      sku: l.sku_referencia,
      cantidad: l.cantidad,
      precio_unitario: l.precio_unitario,
    })),
  });
}