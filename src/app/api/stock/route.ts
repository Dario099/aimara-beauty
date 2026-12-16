import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sku = (searchParams.get('sku') ?? '').trim();
  const tonoId = (searchParams.get('tono_id') ?? '').trim() || null;
  const cantidadRaw = Number(searchParams.get('cantidad') ?? '1');
  const cantidad = Number.isInteger(cantidadRaw) && cantidadRaw >= 1 ? cantidadRaw : 1;

  if (!sku) {
    return NextResponse.json({ ok: false, motivo: 'sku_invalido' }, { status: 400 });
  }

  const supa = getAdminClient();

  const { data: producto, error: errProd } = await supa
    .from('products')
    .select('id, stock, activo')
    .eq('sku_referencia', sku)
    .maybeSingle();

  if (errProd || !producto || !producto.activo) {
    return NextResponse.json({ ok: false, motivo: 'agotado' });
  }

  const { data: tonos, error: errTonos } = await supa
    .from('product_tones')
    .select('id, stock')
    .eq('product_id', producto.id);

  if (errTonos) {
    return NextResponse.json({ ok: false, motivo: 'error' }, { status: 500 });
  }

  const tieneTonos = Boolean(tonos && tonos.length > 0);

  if (tieneTonos) {
    if (!tonoId) {
      return NextResponse.json({ ok: false, motivo: 'tono_requerido' });
    }
    const tono = tonos!.find((t) => t.id === tonoId);
    if (!tono || tono.stock <= 0) {
      return NextResponse.json({ ok: false, motivo: 'agotado' });
    }
    if (cantidad > tono.stock) {
      return NextResponse.json({ ok: false, motivo: 'tope' });
    }
    return NextResponse.json({ ok: true });
  }

  if (producto.stock <= 0) {
    return NextResponse.json({ ok: false, motivo: 'agotado' });
  }
  if (cantidad > producto.stock) {
    return NextResponse.json({ ok: false, motivo: 'tope' });
  }

  return NextResponse.json({ ok: true });
}
