'use client';
import { linkWhatsappAsesora } from '@/lib/whatsapp';

export type ResumenPedido = {
  numero_orden: string;
  subtotal: number;
  envio: number;
  total: number;
  items: { nombre: string; sku: string; cantidad: number; precio_unitario: number }[];
};

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

/** Se muestra con la respuesta de POST /api/checkout, en lugar del formulario. */
export function ConfirmacionPedido({ pedido }: { pedido: ResumenPedido }) {
  const whatsapp = linkWhatsappAsesora(
    `Hola AIMARA BEAUTY 🤍, acabo de registrar mi pedido ${pedido.numero_orden}. ¿Me ayudas con el pago?`
  );

  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-[#B89274]/40 bg-[#F5EFE8] p-8 text-center text-[#96644B]">
      <p className="text-xs uppercase tracking-[0.3em] text-[#B28284]">Pedido registrado</p>
      <h2 className="mt-3 font-serif text-3xl">¡Listo! Tus datos han sido tomados correctamente</h2>
      <p className="mt-2 font-sans text-sm">
        Número de orden: <strong>{pedido.numero_orden}</strong>
      </p>

      <div className="my-6 h-px bg-gradient-to-r from-transparent via-[#B89274] to-transparent" />

      <ul className="space-y-2 text-left font-sans text-sm">
        {pedido.items.map((i) => (
          <li key={i.sku} className="flex justify-between gap-4">
            <span>
              {i.cantidad} x {i.nombre} <em className="opacity-70">(Ref. {i.sku})</em>
            </span>
            <span className="whitespace-nowrap">{cop(i.precio_unitario * i.cantidad)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 space-y-1 border-t border-[#D5BEA5] pt-4 font-sans text-sm">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{cop(pedido.subtotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>Envío</span>
          <span>{pedido.envio === 0 ? 'Gratis' : cop(pedido.envio)}</span>
        </div>
        <div className="flex justify-between font-semibold">
          <span>Total a pagar</span>
          <span>{cop(pedido.total)}</span>
        </div>
      </div>

      <p className="mt-6 font-sans text-sm">
        Una asesora se comunicará contigo pronto por WhatsApp para coordinar el pago.
      </p>

      <a
        href={whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 inline-block rounded-full bg-[#96644B] px-6 py-3 font-sans text-sm text-white hover:bg-[#B89274]"
      >
        Escribir por WhatsApp
      </a>
    </section>
  );
}
