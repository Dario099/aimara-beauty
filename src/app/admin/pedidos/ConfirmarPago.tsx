'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const METODOS = ['NEQUI', 'BANCOLOMBIA', 'DAVIVIENDA', 'EFECTIVO'] as const;
type Metodo = (typeof METODOS)[number];

export function ConfirmarPago({ numero }: { numero: string }) {
  const router = useRouter();
  const [metodo, setMetodo] = useState<Metodo>('NEQUI');
  const [estado, setEstado] = useState<{ tipo: 'idle' | 'cargando' | 'ok' | 'error'; texto?: string }>({
    tipo: 'idle',
  });

  async function confirmar() {
    const ok = window.confirm(
      `¿Confirmas que recibiste el pago de ${numero} por ${metodo}? Esto descuenta inventario y emite la factura.`
    );
    if (!ok) return;

    setEstado({ tipo: 'cargando' });
    const res = await fetch(`/api/admin/pedidos/${numero}/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metodo }),
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok) {
      setEstado({ tipo: 'error', texto: json.error ?? 'Error al confirmar' });
      return;
    }
    setEstado({
      tipo: 'ok',
      texto: json.pdf === 'listo' ? `Factura ${json.factura} emitida` : `Factura ${json.factura} emitida (PDF pendiente)`,
    });
    router.refresh();
  }

  const bloqueado = estado.tipo === 'cargando' || estado.tipo === 'ok';

  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        value={metodo}
        onChange={(e) => setMetodo(e.target.value as Metodo)}
        disabled={bloqueado}
        className="rounded-full border border-[#B89274] bg-white px-3 py-2 text-sm"
      >
        {METODOS.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={confirmar}
        disabled={bloqueado}
        className="rounded-full bg-[#96644B] px-5 py-2 text-sm text-white hover:bg-[#B89274] disabled:opacity-50"
      >
        {estado.tipo === 'cargando' ? 'Confirmando…' : 'Confirmar Pago Recibido'}
      </button>

      {estado.texto && (
        <span className={`text-sm ${estado.tipo === 'error' ? 'text-red-700' : 'text-[#96644B]'}`}>
          {estado.texto}
        </span>
      )}
    </div>
  );
}
