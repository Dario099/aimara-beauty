'use client';

import { useEffect, useSyncExternalStore } from 'react';

export type ItemCarrito = {
  clave: string;
  sku: string;
  nombre: string;
  precio: number;
  precio_promocion: number | null;
  es_promocion: boolean;
  imagen_url: string | null;
  tono_id: string | null;
  tono_nombre: string | null;
  tono_color: string | null;
  cantidad: number;
};

export type NuevoItemCarrito = {
  sku: string;
  nombre: string;
  precio: number;
  precio_promocion: number | null;
  es_promocion: boolean;
  imagen_url: string | null;
  tono_id?: string | null;
  tono_nombre?: string | null;
  tono_color?: string | null;
};

export type ResultadoCarrito = {
  ok: boolean;
  motivo: 'ok' | 'tope' | 'agotado' | 'tono_requerido' | 'error';
  mensaje?: string;
};

export const MENSAJE_TOPE = 'Ya agregaste la cantidad máxima disponible en inventario.';
const STORAGE_KEY = 'aimara_carrito_v1';
const VACIO: ItemCarrito[] = [];

let estado: ItemCarrito[] = VACIO;
let hidratado = false;
const listeners = new Set<() => void>();

function construirClave(sku: string, tonoId?: string | null): string {
  return `${sku}::${tonoId ?? 'base'}`;
}

function emitir() {
  for (const fn of listeners) fn();
}

function normalizarItems(crudo: unknown): ItemCarrito[] {
  if (!Array.isArray(crudo)) return [];
  const salida: ItemCarrito[] = [];
  for (const raw of crudo) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const sku = typeof obj.sku === 'string' ? obj.sku : '';
    const nombre = typeof obj.nombre === 'string' ? obj.nombre : '';
    if (!sku || !nombre) continue;
    const tonoId = typeof obj.tono_id === 'string' ? obj.tono_id : null;
    const cantidad =
      typeof obj.cantidad === 'number' && Number.isInteger(obj.cantidad) && obj.cantidad > 0
        ? obj.cantidad
        : 1;
    salida.push({
      clave: typeof obj.clave === 'string' ? obj.clave : construirClave(sku, tonoId),
      sku,
      nombre,
      precio: Number(obj.precio) || 0,
      precio_promocion:
        obj.precio_promocion === null || obj.precio_promocion === undefined
          ? null
          : Number(obj.precio_promocion),
      es_promocion: Boolean(obj.es_promocion),
      imagen_url: typeof obj.imagen_url === 'string' ? obj.imagen_url : null,
      tono_id: tonoId,
      tono_nombre: typeof obj.tono_nombre === 'string' ? obj.tono_nombre : null,
      tono_color: typeof obj.tono_color === 'string' ? obj.tono_color : null,
      cantidad,
    });
  }
  return salida;
}

function guardarEnStorage(items: ItemCarrito[]) {
  estado = items;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignorar si el almacenamiento está lleno o bloqueado
    }
  }
  emitir();
}

function hidratarDesdeStorage() {
  if (hidratado || typeof window === 'undefined') return;
  hidratado = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    estado = normalizarItems(JSON.parse(raw));
    emitir();
  } catch {
    estado = [];
  }
}

function suscribir(callback: () => void) {
  listeners.add(callback);

  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    try {
      estado = e.newValue ? normalizarItems(JSON.parse(e.newValue)) : [];
      emitir();
    } catch {
      // Ignorar datos inválidos entre pestañas
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    listeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function obtenerSnapshot(): ItemCarrito[] {
  return estado;
}

export function precioVigente(
  item: Pick<ItemCarrito, 'precio' | 'precio_promocion' | 'es_promocion'>
): number {
  return item.es_promocion && item.precio_promocion !== null
    ? Number(item.precio_promocion)
    : Number(item.precio);
}

export function resumen(items: ItemCarrito[]): { subtotal: number; ahorro: number } {
  let subtotal = 0;
  let ahorro = 0;

  for (const item of items) {
    const normal = Number(item.precio);
    const vigente = precioVigente(item);
    subtotal += vigente * item.cantidad;
    if (normal > vigente) {
      ahorro += (normal - vigente) * item.cantidad;
    }
  }

  return { subtotal, ahorro };
}

async function verificarStock(
  sku: string,
  tonoId: string | null,
  cantidadDeseada: number
): Promise<ResultadoCarrito> {
  try {
    const params = new URLSearchParams({
      sku: sku.trim(),
      cantidad: String(cantidadDeseada),
    });
    if (tonoId) params.set('tono_id', tonoId);

    const res = await fetch(`/api/stock?${params.toString()}`, {
      cache: 'no-store',
    });

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      motivo?: string;
      mensaje?: string;
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        motivo: 'error',
        mensaje:
          data?.mensaje ||
          `No se pudo verificar el inventario (error ${res.status}). Intenta nuevamente.`,
      };
    }

    if (data?.ok) {
      return { ok: true, motivo: 'ok' };
    }

    if (data?.motivo === 'agotado') {
      return {
        ok: false,
        motivo: 'agotado',
        mensaje: data.mensaje || 'Este producto o tono ya se agotó.',
      };
    }

    if (data?.motivo === 'tono_requerido') {
      return {
        ok: false,
        motivo: 'tono_requerido',
        mensaje: data.mensaje || 'Selecciona un tono disponible antes de agregar.',
      };
    }

    if (data?.motivo === 'tope') {
      return {
        ok: false,
        motivo: 'tope',
        mensaje: data.mensaje || MENSAJE_TOPE,
      };
    }

    return {
      ok: false,
      motivo: 'error',
      mensaje: data?.mensaje || 'No fue posible validar la disponibilidad en este momento.',
    };
  } catch {
    return {
      ok: false,
      motivo: 'error',
      mensaje: 'Error de conexión al verificar disponibilidad. Revisa tu internet e intenta otra vez.',
    };
  }
}

export async function agregarAlCarrito(
  nuevo: NuevoItemCarrito
): Promise<ResultadoCarrito> {
  hidratarDesdeStorage();
  const tonoId = nuevo.tono_id ?? null;
  const clave = construirClave(nuevo.sku, tonoId);
  const existente = estado.find((i) => i.clave === clave);
  const cantidadDeseada = (existente?.cantidad ?? 0) + 1;

  const check = await verificarStock(nuevo.sku, tonoId, cantidadDeseada);
  if (!check.ok) return check;

  if (existente) {
    guardarEnStorage(
      estado.map((i) =>
        i.clave === clave
          ? {
              ...i,
              cantidad: cantidadDeseada,
              imagen_url: nuevo.imagen_url ?? i.imagen_url,
              precio: nuevo.precio,
              precio_promocion: nuevo.precio_promocion,
              es_promocion: nuevo.es_promocion,
              tono_nombre: nuevo.tono_nombre ?? i.tono_nombre,
              tono_color: nuevo.tono_color ?? i.tono_color,
            }
          : i
      )
    );
  } else {
    guardarEnStorage([
      ...estado,
      {
        clave,
        sku: nuevo.sku,
        nombre: nuevo.nombre,
        precio: nuevo.precio,
        precio_promocion: nuevo.precio_promocion,
        es_promocion: nuevo.es_promocion,
        imagen_url: nuevo.imagen_url,
        tono_id: tonoId,
        tono_nombre: nuevo.tono_nombre ?? null,
        tono_color: nuevo.tono_color ?? null,
        cantidad: 1,
      },
    ]);
  }

  return { ok: true, motivo: 'ok' };
}

export async function cambiarCantidadCarrito(
  claveOSku: string,
  nuevaCantidad: number
): Promise<ResultadoCarrito> {
  hidratarDesdeStorage();
  const item = estado.find((i) => i.clave === claveOSku || i.sku === claveOSku);
  if (!item) return { ok: true, motivo: 'ok' };

  if (nuevaCantidad <= 0) {
    guardarEnStorage(estado.filter((i) => i.clave !== item.clave));
    return { ok: true, motivo: 'ok' };
  }

  if (nuevaCantidad > item.cantidad) {
    const check = await verificarStock(item.sku, item.tono_id, nuevaCantidad);
    if (!check.ok) return check;
  }

  guardarEnStorage(
    estado.map((i) => (i.clave === item.clave ? { ...i, cantidad: nuevaCantidad } : i))
  );
  return { ok: true, motivo: 'ok' };
}

export function quitarDelCarrito(claveOSku: string) {
  hidratarDesdeStorage();
  const item = estado.find((i) => i.clave === claveOSku || i.sku === claveOSku);
  if (!item) return;
  guardarEnStorage(estado.filter((i) => i.clave !== item.clave));
}

export function vaciarCarrito() {
  guardarEnStorage([]);
}

export function useCarrito() {
  const items = useSyncExternalStore(suscribir, obtenerSnapshot, () => VACIO);

  useEffect(() => {
    hidratarDesdeStorage();
  }, []);

  return {
    items,
    agregar: agregarAlCarrito,
    cambiarCantidad: cambiarCantidadCarrito,
    quitar: quitarDelCarrito,
    vaciar: vaciarCarrito,
  };
}
