import { NextResponse } from 'next/server';
import { z } from 'zod';
import { obtenerAdmin } from '@/lib/admin-auth';
import { getAdminClient } from '@/lib/supabase';
import { asegurarFacturaPdf } from '@/lib/factura-pdf';


const bodySchema = z.object({
  metodo: z.enum(['NEQUI', 'BANCOLOMBIA', 'DAVIVIENDA', 'EFECTIVO']),
});

export async function POST(req: Request, { params }: { params: Promise<{ numero: string }> }) {
  if (!(await obtenerAdmin())) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  const { numero } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Selecciona un método de pago válido' }, { status: 400 });
  }

  const supa = getAdminClient();

  // Transacción SQL: estado → PAGADO, descuento de stock y factura, todo o nada
  const { data, error } = await supa.rpc('confirmar_pago_manual', {
    p_numero_orden: numero,
    p_metodo: parsed.data.metodo,
  });
  if (error) {
    const msg = error.message.includes('NO_ENCONTRADO')
      ? 'Pedido no encontrado'
      : 'No se pudo confirmar el pago';
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  if (data.resultado === 'YA_PROCESADO' && data.estado !== 'PAGADO') {
    return NextResponse.json(
      { error: `El pedido ya está en estado ${data.estado}` },
      { status: 409 }
    );
  }

  // Factura PDF: idempotente. Si falla, la factura ya existe y se puede reintentar.
  let pdf: 'listo' | 'pendiente' = 'listo';
  try {
    await asegurarFacturaPdf(data.order_id);
  } catch (e) {
    pdf = 'pendiente';
    console.error('Generación de PDF falló', e);
  }

  const { data: factura } = await supa
    .from('invoices')
    .select('numero_factura')
    .eq('order_id', data.order_id)
    .single();

  return NextResponse.json({
    ok: true,
    resultado: data.resultado,
    factura: factura?.numero_factura,
    pdf,
  });
}
