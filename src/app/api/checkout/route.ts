import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { getAdminClient } from '@/lib/supabase';
import { notificarAsesoraNuevoPedido } from '@/lib/notificaciones';

const checkoutSchema = z.object({
  nombre_completo: z.string().trim().min(5, 'El nombre debe tener al menos 5 caracteres').max(120),
  cedula: z.string().trim().regex(/^\d{6,10}$/, 'La cédula debe tener entre 6 y 10 dígitos'),
  telefono: z.string().trim().regex(/^3\d{9}$/, 'Teléfono celular de 10 dígitos (inicia en 3)'),
  email: z.string().trim().email('Correo electrónico inválido'),
  departamento: z.string().trim().min(2, 'Ingresa el departamento'),
  ciudad: z.string().trim().min(2, 'Ingresa la ciudad'),
  direccion: z.string().trim().min(5, 'La dirección debe tener al menos 5 caracteres').max(200),
  items: z
    .array(
      z.object({
        sku: z.string().min(1).max(40),
        cantidad: z.number().int().min(1).max(50),
        tono_id: z.string().uuid().nullable().optional(),
      })
    )
    .min(1, 'Tu bolsa está vacía')
    .max(30),
});

const sinDisponibilidad = (detalle?: string) =>
  NextResponse.json(
    {
      error:
        detalle ||
        'Uno de los productos o tonos ya no tiene disponibilidad suficiente. Revisa tu bolsa.',
    },
    { status: 409 }
  );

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

  const cantidadesPorClave = new Map<
    string,
    { sku: string; tono_id: string | null; cantidad: number }
  >();
  const skusUnicos = new Set<string>();

  for (const i of datos.items) {
    const tonoId = i.tono_id ?? null;
    const clave = `${i.sku}::${tonoId ?? 'base'}`;
    skusUnicos.add(i.sku);
    const prev = cantidadesPorClave.get(clave);
    if (prev) {
      prev.cantidad += i.cantidad;
    } else {
      cantidadesPorClave.set(clave, { sku: i.sku, tono_id: tonoId, cantidad: i.cantidad });
    }
  }

  const { data: productos, error: errProd } = await supa
    .from('products')
    .select('id, sku_referencia, nombre, precio, precio_promocion, es_promocion, stock, activo')
    .in('sku_referencia', [...skusUnicos]);

  if (errProd) {
    return NextResponse.json(
      { error: `Error consultando productos: ${errProd.message}` },
      { status: 500 }
    );
  }

  const productIds = (productos ?? []).map((p) => p.id);
  const { data: todosLosTonos, error: errTonos } =
    productIds.length > 0
      ? await supa
          .from('product_tones')
          .select('id, product_id, nombre, color_hex, stock')
          .in('product_id', productIds)
      : { data: [], error: null };

  if (errTonos) {
    return NextResponse.json(
      { error: `Error consultando tonos: ${errTonos.message}` },
      { status: 500 }
    );
  }

  let subtotal = 0;
  const lineas: {
    product_id: string;
    tone_id: string | null;
    tono_nombre: string | null;
    sku_referencia: string;
    nombre_producto: string;
    cantidad: number;
    precio_unitario: number;
  }[] = [];

  for (const entry of cantidadesPorClave.values()) {
    const p = productos?.find((x) => x.sku_referencia === entry.sku);
    if (!p || !p.activo) return sinDisponibilidad();

    const tonosDelProducto = (todosLosTonos ?? []).filter((t) => t.product_id === p.id);
    let toneIdFinal: string | null = null;
    let tonoNombreFinal: string | null = null;
    let nombreMostrar = p.nombre;

    if (tonosDelProducto.length > 0) {
      if (!entry.tono_id) {
        return sinDisponibilidad(`Debes seleccionar un tono para "${p.nombre}".`);
      }
      const tono = tonosDelProducto.find((t) => t.id === entry.tono_id);
      if (!tono) {
        return sinDisponibilidad(`El tono seleccionado para "${p.nombre}" ya no existe.`);
      }
      if (tono.stock < entry.cantidad) {
        const etiquetaTono = tono.nombre?.trim() || tono.color_hex;
        return sinDisponibilidad(
          `El tono "${etiquetaTono}" de "${p.nombre}" no tiene disponibilidad suficiente.`
        );
      }
      toneIdFinal = tono.id;
      tonoNombreFinal = tono.nombre?.trim() || tono.color_hex;
      nombreMostrar = `${p.nombre} (Tono: ${tonoNombreFinal})`;
    } else {
      if (p.stock < entry.cantidad) return sinDisponibilidad();
    }

    const unitario =
      p.es_promocion && p.precio_promocion ? Number(p.precio_promocion) : Number(p.precio);
    subtotal += unitario * entry.cantidad;

    lineas.push({
      product_id: p.id,
      tone_id: toneIdFinal,
      tono_nombre: tonoNombreFinal,
      sku_referencia: p.sku_referencia,
      nombre_producto: nombreMostrar,
      cantidad: entry.cantidad,
      precio_unitario: unitario,
    });
  }

  const envio = 0;
  const total = subtotal;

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

  if (errCli || !cliente) {
    return NextResponse.json(
      { error: `Error guardando cliente: ${errCli?.message ?? 'sin respuesta'}` },
      { status: 500 }
    );
  }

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

  if (errPed || !pedido) {
    return NextResponse.json(
      { error: `Error creando orden: ${errPed?.message ?? 'sin respuesta'}` },
      { status: 500 }
    );
  }

  const { error: errItems } = await supa
    .from('order_items')
    .insert(lineas.map((l) => ({ ...l, order_id: pedido.id })));

  if (errItems) {
    await supa.from('orders').delete().eq('id', pedido.id);
    return NextResponse.json(
      { error: `Error guardando artículos: ${errItems.message}` },
      { status: 500 }
    );
  }

  try {
    await notificarAsesoraNuevoPedido({ numeroOrden, cliente: datos, items: lineas, total });
  } catch (errMail) {
    console.error('Aviso de correo omitido:', errMail);
  }

  return NextResponse.json({
    numero_orden: numeroOrden,
    subtotal,
    envio,
    total,
    cliente: {
      nombre_completo: datos.nombre_completo,
      cedula: datos.cedula,
      telefono: datos.telefono,
      email: datos.email,
      departamento: datos.departamento,
      ciudad: datos.ciudad,
      direccion: datos.direccion,
    },
    items: lineas.map((l) => ({
      nombre: l.nombre_producto,
      sku: l.sku_referencia,
      cantidad: l.cantidad,
      precio_unitario: l.precio_unitario,
    })),
  });
}
