'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ConfirmarPago({
  numero,
  onConfirmado,
}: {
  numero: string;
  onConfirmado?: (metodoFinal: string) => void;
}) {
  const router = useRouter();
  const [metodo, setMetodo] = useState('Nequi');
  const [otroDetalle, setOtroDetalle] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function manejarConfirmacion() {
    setError(null);
    setEnviando(true);
    try {
      const res = await fetch(
        `/api/admin/pedidos/${encodeURIComponent(numero)}/confirmar`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metodo_pago: metodo,
            metodo_pago_otro: metodo === 'Otro' ? otroDetalle.trim() : '',
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'No se pudo confirmar el pago.');
        return;
      }

      onConfirmado?.(data.metodo_pago ?? metodo);
      router.refresh();
    } catch {
      setError('Error de conexión al confirmar el pago.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={metodo}
          onChange={(e) => setMetodo(e.target.value)}
          className="rounded-full border border-[#B89274] bg-white px-4 py-2 text-xs font-medium text-[#96644B] outline-none focus:border-[#96644B]"
        >
          <option value="Nequi">Nequi</option>
          <option value="Daviplata">Daviplata</option>
          <option value="Transferencia Bancolombia">Transferencia Bancolombia</option>
          <option value="Efectivo / Contraentrega">Efectivo / Contraentrega</option>
          <option value="Otro">Otro</option>
        </select>

        {metodo === 'Otro' && (
          <input
            type="text"
            value={otroDetalle}
            onChange={(e) => setOtroDetalle(e.target.value)}
            placeholder="¿Cuál? (opcional)"
            className="w-48 rounded-full border border-[#B89274] bg-white px-3.5 py-2 text-xs text-[#96644B] outline-none focus:border-[#96644B]"
          />
        )}

        <button
          type="button"
          disabled={enviando}
          onClick={manejarConfirmacion}
          className="rounded-full bg-[#96644B] px-5 py-2 text-xs font-medium text-white transition hover:bg-[#B89274] disabled:opacity-50"
        >
          {enviando ? 'Confirmando...' : 'Confirmar pago'}
        </button>
      </div>

      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}