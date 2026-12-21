'use client';

import { useEffect, useMemo, useState, type MouseEvent } from 'react';

export type TonoDetalle = {
  id: string;
  product_id: string;
  nombre: string | null;
  color_hex: string;
  imagen_url: string | null;
  orden: number;
  disponible: boolean;
};

export type ProductoDetalle = {
  id: string;
  sku_referencia: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  marca: string | null;
  precio: number;
  precio_promocion: number | null;
  es_promocion: boolean;
  imagen_url: string | null;
  disponible: boolean;
};

type Slide = {
  key: string;
  imagen_url: string;
  tonoId: string | null;
};

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

export function ModalDetalleProducto({
  producto,
  etiquetaCategoria,
  tonos,
  mostrarMarca,
  agregando,
  onCerrar,
  onAgregar,
}: {
  producto: ProductoDetalle;
  etiquetaCategoria: string;
  tonos: TonoDetalle[];
  mostrarMarca: boolean;
  agregando: boolean;
  onCerrar: () => void;
  onAgregar: (producto: ProductoDetalle, tono: TonoDetalle | null) => void;
}) {
  const tienePromo = producto.es_promocion && producto.precio_promocion !== null;
  const precioFinal = tienePromo
    ? Number(producto.precio_promocion)
    : Number(producto.precio);
  const porcentajeDescuento =
    tienePromo && Number(producto.precio) > 0
      ? Math.round(
          ((Number(producto.precio) - Number(producto.precio_promocion)) /
            Number(producto.precio)) *
            100
        )
      : 0;

  const tieneTonos = tonos.length > 0;

  const slides = useMemo<Slide[]>(() => {
    const lista: Slide[] = [];
    const urlsTonos = new Set<string>();
    for (const t of tonos) {
      if (t.imagen_url) urlsTonos.add(t.imagen_url);
    }
    if (producto.imagen_url && (tonos.length === 0 || !urlsTonos.has(producto.imagen_url))) {
      lista.push({ key: 'principal', imagen_url: producto.imagen_url, tonoId: null });
    }
    for (const t of tonos) {
      if (t.imagen_url) {
        lista.push({ key: t.id, imagen_url: t.imagen_url, tonoId: t.id });
      }
    }
    return lista;
  }, [producto.imagen_url, tonos]);

  const primerDisponible = useMemo(
    () => tonos.find((t) => t.disponible) ?? null,
    [tonos]
  );

  const [tonoId, setTonoId] = useState<string | null>(() => primerDisponible?.id ?? null);
  const [vistaAgotadoId, setVistaAgotadoId] = useState<string | null>(null);
  const [slideIdx, setSlideIdx] = useState<number>(() => {
    if (primerDisponible) {
      const i = slides.findIndex((s) => s.tonoId === primerDisponible.id);
      if (i >= 0) return i;
    }
    return 0;
  });

  // Estado del zoom interactivo
  const [zoom, setZoom] = useState<number>(1);
  const [origen, setOrigen] = useState<{ x: number; y: number }>({ x: 50, y: 50 });

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onCerrar]);

  const tonoSeleccionado = tieneTonos
    ? tonos.find((t) => t.id === tonoId && t.disponible) ?? null
    : null;
  const tonoAgotadoVista = vistaAgotadoId
    ? tonos.find((t) => t.id === vistaAgotadoId && !t.disponible) ?? null
    : null;

  function irASlide(nuevoIdx: number) {
    if (slides.length === 0) return;
    const i = ((nuevoIdx % slides.length) + slides.length) % slides.length;
    setSlideIdx(i);
    setZoom(1);
    setOrigen({ x: 50, y: 50 });

    const slide = slides[i];
    if (slide.tonoId) {
      const t = tonos.find((item) => item.id === slide.tonoId);
      if (t) {
        if (t.disponible) {
          setTonoId(t.id);
          setVistaAgotadoId(null);
        } else {
          setVistaAgotadoId(t.id);
        }
      }
    } else {
      setVistaAgotadoId(null);
    }
  }

  function seleccionarTono(t: TonoDetalle) {
    if (!t.disponible) return;
    setTonoId(t.id);
    setVistaAgotadoId(null);
    setZoom(1);
    if (t.imagen_url) {
      const idx = slides.findIndex((s) => s.tonoId === t.id);
      if (idx >= 0) setSlideIdx(idx);
    } else if (producto.imagen_url) {
      const idxP = slides.findIndex((s) => s.tonoId === null);
      if (idxP >= 0) setSlideIdx(idxP);
    }
  }

  function actualizarOrigen(e: MouseEvent<HTMLDivElement>) {
    if (zoom <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setOrigen({ x, y });
  }

  function alternarZoomConClic(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setOrigen({ x, y });
    setZoom((prev) => (prev > 1 ? 1 : 2.2));
  }

  const slideActual = slides[slideIdx] ?? null;
  const deshabilitado =
    !producto.disponible ||
    agregando ||
    Boolean(tonoAgotadoVista) ||
    (tieneTonos && !tonoSeleccionado);

  const textoBoton = !producto.disponible
    ? 'Agotado'
    : tonoAgotadoVista
    ? 'Tono agotado'
    : agregando
    ? 'Verificando...'
    : tieneTonos && !tonoSeleccionado
    ? 'Elige un tono'
    : 'Agregar a bolsa';

  return (
    <div
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de ${producto.nombre}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#D5BEA5] bg-[#FAF7F4] shadow-2xl md:flex-row"
      >
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar detalle"
          className="absolute right-3 top-3 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[#D5BEA5] bg-white/95 text-sm font-bold text-[#96644B] shadow-sm transition hover:bg-[#96644B] hover:text-white"
        >
          ✕
        </button>

        {/* Columna izquierda: galería con zoom */}
        <div className="flex flex-col bg-[#F5EFE8] p-4 md:w-1/2 md:p-6">
          <div
            onClick={slideActual ? alternarZoomConClic : undefined}
            onMouseMove={actualizarOrigen}
            onMouseLeave={() => {
              if (zoom > 1) setOrigen({ x: 50, y: 50 });
            }}
            className={`relative aspect-square w-full overflow-hidden rounded-2xl border border-[#D5BEA5]/70 bg-white ${
              slideActual ? (zoom > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in') : ''
            }`}
          >
            {slideActual ? (
              <img
                src={slideActual.imagen_url}
                alt={producto.nombre}
                draggable={false}
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: `${origen.x}% ${origen.y}%`,
                }}
                className="h-full w-full select-none object-cover object-center transition-transform duration-150 ease-out"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center text-center">
                <span className="font-serif text-2xl tracking-[0.2em] text-[#B89274]">
                  AIMARA
                </span>
                <span className="mt-1 text-xs uppercase tracking-widest text-[#96644B]/60">
                  {producto.categoria}
                </span>
              </div>
            )}

            {tienePromo && (
              <span className="absolute left-3 top-3 rounded-full bg-[#96644B] px-3 py-1 font-sans text-xs font-bold text-white shadow-sm">
                {porcentajeDescuento > 0 ? `-${porcentajeDescuento}%` : 'PROMO'}
              </span>
            )}

            {slides.length > 1 && zoom <= 1 && (
              <>
                <button
                  type="button"
                  aria-label="Imagen anterior"
                  onClick={(e) => {
                    e.stopPropagation();
                    irASlide(slideIdx - 1);
                  }}
                  className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#96644B] shadow-sm transition hover:bg-white"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-label="Siguiente imagen"
                  onClick={(e) => {
                    e.stopPropagation();
                    irASlide(slideIdx + 1);
                  }}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#96644B] shadow-sm transition hover:bg-white"
                >
                  ›
                </button>
              </>
            )}
          </div>

          {/* Controles de zoom (útiles en celular y PC) */}
          {slideActual && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#96644B]">
              <span className="opacity-75">
                {zoom > 1 ? 'Mueve el cursor para recorrer' : 'Toca la foto para hacer zoom'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  className="h-7 w-7 rounded-full border border-[#B89274] bg-white font-bold hover:bg-[#EAE0D5]"
                >
                  −
                </button>
                <span className="w-12 text-center font-semibold">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                  className="h-7 w-7 rounded-full border border-[#B89274] bg-white font-bold hover:bg-[#EAE0D5]"
                >
                  +
                </button>
                {zoom > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setOrigen({ x: 50, y: 50 });
                    }}
                    className="rounded-full border border-[#D5BEA5] bg-white px-2.5 py-1 hover:bg-[#EAE0D5]"
                  >
                    100%
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Miniaturas */}
          {slides.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {slides.map((s, i) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => irASlide(i)}
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    i === slideIdx
                      ? 'border-[#96644B] ring-1 ring-[#96644B]/40'
                      : 'border-[#D5BEA5]/70 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={s.imagen_url}
                    alt={`Vista ${i + 1}`}
                    className="h-full w-full object-cover object-center"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Columna derecha: información completa, tonos y compra */}
        <div className="flex flex-1 flex-col justify-between overflow-y-auto p-5 sm:p-7">
          <div>
            <div className="flex flex-wrap items-center gap-2 pr-8 text-xs text-[#B28284]">
              <span className="font-semibold uppercase tracking-wider">
                {etiquetaCategoria}
              </span>
              {mostrarMarca && producto.marca && (
                <span className="rounded-full bg-[#F5EFE8] px-2.5 py-0.5 font-semibold text-[#96644B]">
                  {producto.marca}
                </span>
              )}
              <span className="opacity-75">Ref. {producto.sku_referencia}</span>
            </div>

            <h2 className="mt-2 font-serif text-2xl leading-snug text-[#96644B] sm:text-3xl">
              {producto.nombre}
            </h2>

            <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
              <span className="font-sans text-2xl font-semibold text-[#96644B]">
                {cop(precioFinal)}
              </span>
              {tienePromo && (
                <span className="font-sans text-sm text-[#96644B]/50 line-through">
                  {cop(Number(producto.precio))}
                </span>
              )}
            </div>

            <div className="mt-4 rounded-2xl border border-[#D5BEA5]/60 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#B28284]">
                Descripción
              </p>
              <p className="mt-1.5 whitespace-pre-line font-sans text-sm leading-relaxed text-[#96644B]/90">
                {producto.descripcion?.trim() ||
                  'Este producto aún no tiene una descripción detallada.'}
              </p>
            </div>

            {tieneTonos && (
              <div className="mt-5">
                <p className="mb-2.5 font-sans text-xs font-semibold text-[#96644B]">
                  Tonos disponibles
                  {tonoSeleccionado?.nombre ? `: ${tonoSeleccionado.nombre}` : ''}
                </p>
                <div className="flex flex-wrap items-start gap-3">
                  {tonos.map((t) => {
                    const activo = !tonoAgotadoVista && tonoSeleccionado?.id === t.id;
                    return (
                      <div key={t.id} className="flex w-14 flex-col items-center text-center">
                        <button
                          type="button"
                          disabled={!t.disponible}
                          onClick={() => seleccionarTono(t)}
                          style={{ backgroundColor: t.color_hex }}
                          title={t.nombre || 'Tono'}
                          className={`relative h-9 w-9 rounded-full border-2 transition ${
                            !t.disponible
                              ? 'cursor-not-allowed border-[#D5BEA5] opacity-50'
                              : activo
                              ? 'scale-110 border-white ring-2 ring-[#96644B] ring-offset-2'
                              : 'border-[#D5BEA5] hover:scale-105 hover:border-[#96644B]'
                          }`}
                        >
                          {!t.disponible && (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <span className="h-[2px] w-full -rotate-45 bg-red-800/80" />
                            </span>
                          )}
                        </button>
                        {t.nombre && (
                          <span className="mt-1 line-clamp-1 w-full text-[10px] text-[#96644B]">
                            {t.nombre}
                          </span>
                        )}
                        {!t.disponible && (
                          <span className="text-[9px] font-semibold text-red-700">
                            Agotado
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-2 border-t border-[#D5BEA5]/60 pt-4">
            <button
              type="button"
              disabled={deshabilitado}
              onClick={() => onAgregar(producto, tonoSeleccionado)}
              className="w-full rounded-full bg-[#96644B] px-6 py-3 font-sans text-sm font-medium text-white transition hover:bg-[#B89274] disabled:cursor-not-allowed disabled:bg-[#D5BEA5]"
            >
              {textoBoton}
            </button>
            <button
              type="button"
              onClick={onCerrar}
              className="w-full rounded-full border border-[#D5BEA5] bg-white px-6 py-2 font-sans text-xs text-[#96644B] hover:bg-[#F5EFE8]"
            >
              Seguir viendo el catálogo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
