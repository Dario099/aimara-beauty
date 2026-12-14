'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ItemCarrito = {
  sku: string;
  nombre: string;
  precio: number;
  precio_promocion: number | null;
  es_promocion: boolean;
  imagen_url: string | null;
  cantidad: number;
};

export const MENSAJE_TOPE = 'Has alcanzado la cantidad máxima disponible para este pedido';

export const precioVigente = (i: Pick<ItemCarrito, 'precio' | 'precio_promocion' | 'es_promocion'>) =>
  i.es_promocion && i.precio_promocion ? i.precio_promocion : i.precio;

/** Pregunta al servidor si hay `cantidad` unidades. Solo recibe sí/no, nunca el stock. */
async function hayDisponibilidad(sku: string, cantidad: number): Promise<boolean> {
  const res = await fetch('/api/availability', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sku, cantidad }),
  });
  return res.ok && (await res.json()).ok === true;
}

type Carrito = {
  items: ItemCarrito[];
  /** 'tope' → mostrar MENSAJE_TOPE en la UI (sin revelar inventario). */
  agregar: (p: Omit<ItemCarrito, 'cantidad'>) => Promise<'ok' | 'tope'>;
  cambiarCantidad: (sku: string, cantidad: number) => Promise<'ok' | 'tope'>;
  quitar: (sku: string) => void;
  vaciar: () => void;
};

export const useCarrito = create<Carrito>()(
  persist(
    (set, get) => ({
      items: [],

      cambiarCantidad: async (sku, cantidad) => {
        if (cantidad < 1) {
          get().quitar(sku);
          return 'ok';
        }
        if (!(await hayDisponibilidad(sku, cantidad))) return 'tope';
        set((s) => ({
          items: s.items.map((i) => (i.sku === sku ? { ...i, cantidad } : i)),
        }));
        return 'ok';
      },

      agregar: async (p) => {
        const existente = get().items.find((i) => i.sku === p.sku);
        if (existente) return get().cambiarCantidad(p.sku, existente.cantidad + 1);
        if (!(await hayDisponibilidad(p.sku, 1))) return 'tope';
        set((s) => ({ items: [...s.items, { ...p, cantidad: 1 }] }));
        return 'ok';
      },

      quitar: (sku) => set((s) => ({ items: s.items.filter((i) => i.sku !== sku) })),
      vaciar: () => set({ items: [] }),
    }),
    { name: 'aimara-cart' }
  )
);

/** Totales solo para mostrar. El servidor recalcula precio y total al iniciar el pago. */
export function resumen(items: ItemCarrito[]) {
  const subtotal = items.reduce((a, i) => a + precioVigente(i) * i.cantidad, 0);
  const ahorro = items.reduce((a, i) => a + (i.precio - precioVigente(i)) * i.cantidad, 0);
  return { subtotal, ahorro };
}
