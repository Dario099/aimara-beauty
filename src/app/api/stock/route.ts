import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const sku = (searchParams.get('sku') ?? '').trim();
    const tonoId = (searchParams.get('tono_id') ?? '').trim() || null;
    const cantidadRaw = Number(searchParams.get('cantidad') ?? '1');
    const cantidad = Number.isInteger(cantidadRaw) && cantidadRaw >= 1 ? cantidadRaw : 1;

    if (!sku) {
      return NextResponse.json(
        { ok: false, motivo: 'error', mensaje: 'Referencia de producto inválida.' },
        { status: 400 }
      );
    }

    const supa = getAdminClient();

    const { data: producto, error: errProd } = await supa
      .from('products')
      .select('id, sku_referencia, stock, activo')
      .eq('sku_referencia', sku)
      .maybeSingle();

    if (errProd) {
      console.error('[api/stock] Error consultando products:', errProd);
      return NextResponse.json(
        { ok: false, motivo: 'error', mensaje: 'No se pudo consultar el producto.' },
        { status: 500 }
      );
    }

    if (!producto || !producto.activo) {
      return NextResponse.json({
        ok: false,
        motivo: 'agotado',
        mensaje: 'Este producto ya no está disponible.',
      });
    }

    // Consultar tonos con respaldo seguro por si product_tones aún no está creada
    let tonos: { id: string; stock: number }[] = [];
    const { data: tonosData, error: errTonos } = await supa
      .from('product_tones')
      .select('id, stock')
      .eq('product_id', producto.id);

    if (errTonos) {
      const tablaFaltante =
        errTonos.code === '42P01' ||
        (errTonos.message ?? '').toLowerCase().includes('does not exist');
      if (!tablaFaltante) {
        console.error('[api/stock] Error consultando product_tones:', errTonos);
        return NextResponse.json(
          { ok: false, motivo: 'error', mensaje: 'Error verificando tonos del producto.' },
          { status: 500 }
        );
      }
      console.warn('[api/stock] Tabla product_tones inexistente; usando stock principal.');
    } else {
      tonos = (tonosData ?? []) as { id: string; stock: number }[];
    }

    if (tonos.length > 0) {
      if (!tonoId) {
        return NextResponse.json({
          ok: false,
          motivo: 'tono_requerido',
          mensaje: 'Selecciona un tono disponible antes de agregar a la bolsa.',
        });
      }

      const tono = tonos.find((t) => t.id === tonoId);
      const stockTono = Number(tono?.stock ?? 0);

      if (!tono || stockTono <= 0) {
        return NextResponse.json({
          ok: false,
          motivo: 'agotado',
          mensaje: 'Este tono está agotado en este momento.',
        });
      }

      if (cantidad > stockTono) {
        return NextResponse.json({
          ok: false,
          motivo: 'tope',
          mensaje: 'Ya agregaste la cantidad máxima disponible para este tono.',
        });
      }

      return NextResponse.json({ ok: true, motivo: 'ok' });
    }

    const stockProducto = Number(producto.stock ?? 0);

    if (stockProducto <= 0) {
      return NextResponse.json({
        ok: false,
        motivo: 'agotado',
        mensaje: 'Este producto está agotado en este momento.',
      });
    }

    if (cantidad > stockProducto) {
      return NextResponse.json({
        ok: false,
        motivo: 'tope',
        mensaje: 'Ya agregaste la cantidad máxima disponible en inventario.',
      });
    }

    return NextResponse.json({ ok: true, motivo: 'ok' });
  } catch (err) {
    console.error('[api/stock] Error inesperado:', err);
    return NextResponse.json(
      { ok: false, motivo: 'error', mensaje: 'Error interno verificando inventario.' },
      { status: 500 }
    );
  }
}
