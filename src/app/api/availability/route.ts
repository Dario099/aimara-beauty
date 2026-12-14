import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';



/**
 * Devuelve SOLO un booleano: ¿hay al menos `cantidad` unidades?
 * Nunca devuelve el stock real. Recomendado: limitar peticiones por IP
 * (Vercel Firewall o Upstash Ratelimit) para evitar que alguien sondee el inventario.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const sku = typeof body?.sku === 'string' ? body.sku : '';
  const cantidad = Number.isInteger(body?.cantidad) ? body.cantidad : 0;

  if (!sku || cantidad < 1 || cantidad > 50) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const { data } = await getAdminClient()
    .from('products')
    .select('stock, activo')
    .eq('sku_referencia', sku)
    .maybeSingle();

  return NextResponse.json({
    ok: Boolean(data?.activo) && (data?.stock ?? 0) >= cantidad,
  });
}
