'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ModalDetalleProducto } from '@/components/tienda/ModalDetalleProducto';
import { createClient } from '@supabase/supabase-js';
import {
  useCarrito,
  resumen,
  precioVigente,
  MENSAJE_TOPE,
} from '@/store/cart';
import {
  ConfirmacionPedido,
  type ResumenPedido,
} from '@/components/checkout/ConfirmacionPedido';

type CategoriaInfo = {
  nombre: string;
  imagen_url: string | null;
  grupo: string | null;
  orden: number;
};

type TonoPublico = {
  id: string;
  product_id: string;
  nombre: string | null;
  color_hex: string;
  imagen_url: string | null;
  orden: number;
  disponible: boolean;
};

type ProductoPublico = {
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

type ConfigTienda = {
  cinta_activa: boolean;
  cinta_texto: string;
  cinta_velocidad: number;
  propaganda_activa: boolean;
  propaganda_etiqueta: string;
  propaganda_titulo: string;
  propaganda_subtitulo: string;
  hero_etiqueta: string;
  hero_titulo: string;
  hero_subtitulo: string;
  hero_boton_texto: string;
  marcas_activas: boolean;
};

type DatosCliente = {
  cedula: string;
  nombre_completo: string;
  email: string;
  telefono: string;
  departamento: string;
  ciudad: string;
  direccion: string;
};

type SlideProducto = {
  key: string;
  imagen_url: string;
  tonoId: string | null;
};

type ConfirmacionRepetirTono = {
  producto: ProductoPublico;
  tono: TonoPublico;
  cantidadActual: number;
};

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

function codigoLinea(nombre?: string | null): string {
  if (!nombre) return '';
  const limpia = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  if (limpia === 'MAKEUP') return 'MK';
  if (limpia === 'BEAUTY') return 'BEU';
  if (limpia === 'SKINCARE') return 'SKI';
  return limpia.replace(/[^A-Z0-9]/g, '').slice(0, 3);
}

function obtenerEtiquetaCategoria(cat: string, grupo?: string | null): string {
  const codCat = codigoLinea(cat);
  const codGrupo = codigoLinea(grupo);

  if (
    codCat === 'MK' ||
    codCat === 'BEU' ||
    codCat === 'SKI' ||
    !codGrupo ||
    codGrupo === codCat
  ) {
    return codCat ? `${cat} (${codCat})` : cat;
  }

  return `${cat} · ${codGrupo}`;
}

function iniciales(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function RevelarAlBajar({
  children,
  delayMs = 0,
  className = '',
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-500 ease-out will-change-transform ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
      } ${className}`}
    >
      {children}
    </div>
  );
}

function CarruselCategorias({
  categorias,
  categoriaActiva,
  onSeleccionar,
}: {
  categorias: CategoriaInfo[];
  categoriaActiva: string;
  onSeleccionar: (nombre: string) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const rafRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [indiceCentrado, setIndiceCentrado] = useState(0);
  const [pausado, setPausado] = useState(false);

  const claveCategorias = useMemo(
    () => categorias.map((c) => c.nombre).join('|'),
    [categorias]
  );

  const centrarIndice = useCallback((idx: number) => {
    const track = trackRef.current;
    const card = itemRefs.current[idx];
    if (!track || !card) return;
    const targetLeft = card.offsetLeft - (track.clientWidth - card.clientWidth) / 2;
    track.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, []);

  // Reiniciar al cambiar el grupo superior
  useEffect(() => {
    const t = setTimeout(() => {
      setIndiceCentrado(0);
      if (trackRef.current && categorias.length > 0) {
        centrarIndice(0);
      }
    }, 60);
    return () => clearTimeout(t);
  }, [claveCategorias, categorias.length, centrarIndice]);

  // Avance automático cuando no hay mouse encima ni toque activo
  useEffect(() => {
    if (pausado || categorias.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const id = setInterval(() => {
      setIndiceCentrado((prev) => {
        const next = (prev + 1) % categorias.length;
        centrarIndice(next);
        return next;
      });
    }, 2800);

    return () => clearInterval(id);
  }, [pausado, categorias.length, centrarIndice]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (resumeTimerRef.current !== null) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  function manejarScroll() {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const track = trackRef.current;
      if (!track || categorias.length === 0) return;

      const centroVisible = track.scrollLeft + track.clientWidth / 2;
      let mejorIdx = 0;
      let menorDistancia = Number.POSITIVE_INFINITY;

      for (let i = 0; i < categorias.length; i++) {
        const card = itemRefs.current[i];
        if (!card) continue;
        const centroCard = card.offsetLeft + card.clientWidth / 2;
        const dist = Math.abs(centroCard - centroVisible);
        if (dist < menorDistancia) {
          menorDistancia = dist;
          mejorIdx = i;
        }
      }

      setIndiceCentrado(mejorIdx);
    });
  }

  function pausarPorToque() {
    if (resumeTimerRef.current !== null) clearTimeout(resumeTimerRef.current);
    setPausado(true);
  }

  function reanudarTrasToque() {
    if (resumeTimerRef.current !== null) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      setPausado(false);
    }, 3500);
  }

  function moverManual(delta: number) {
    if (categorias.length <= 1) return;
    const next = (indiceCentrado + delta + categorias.length) % categorias.length;
    setIndiceCentrado(next);
    centrarIndice(next);
  }

  if (categorias.length === 0) return null;

  return (
    <div
      className="relative rounded-3xl border border-[#D5BEA5]/70 bg-gradient-to-b from-[#F5EFE8] to-[#FAF7F4] px-2 py-5 sm:px-4 sm:py-6"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
    >
      <div className="mb-2 flex items-center justify-between px-3 sm:px-4">
        <div>
          <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.28em] text-[#B28284] sm:text-[11px]">
            Explora por categoría
          </p>
        </div>
        {categoriaActiva !== 'Todas' && (
          <button
            type="button"
            onClick={() => onSeleccionar('Todas')}
            className="rounded-full border border-[#B89274] bg-white px-3 py-1 font-sans text-[11px] font-medium text-[#96644B] transition hover:bg-[#96644B] hover:text-white"
          >
            Ver todas ✕
          </button>
        )}
      </div>

      {/* Flechas laterales en PC */}
      {categorias.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Categoría anterior"
            onClick={() => moverManual(-1)}
            className="absolute left-2 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#D5BEA5] bg-white/95 text-[#96644B] shadow-md transition hover:scale-105 hover:bg-[#96644B] hover:text-white sm:flex"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Siguiente categoría"
            onClick={() => moverManual(1)}
            className="absolute right-2 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#D5BEA5] bg-white/95 text-[#96644B] shadow-md transition hover:scale-105 hover:bg-[#96644B] hover:text-white sm:flex"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}

      {/* Pista horizontal deslizable en móvil y PC */}
      <div
        ref={trackRef}
        onScroll={manejarScroll}
        onTouchStart={pausarPorToque}
        onTouchEnd={reanudarTrasToque}
        onTouchCancel={reanudarTrasToque}
        className="relative flex snap-x snap-mandatory items-center gap-3 overflow-x-auto px-[calc(50%-58px)] py-4 [scrollbar-width:none] sm:gap-5 sm:px-[calc(50%-68px)] sm:py-5 [&::-webkit-scrollbar]:hidden"
      >
        {categorias.map((cat, idx) => {
          const centrada = idx === indiceCentrado;
          const seleccionada = categoriaActiva === cat.nombre;

          return (
            <button
              key={cat.nombre}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => {
                setIndiceCentrado(idx);
                centrarIndice(idx);
                onSeleccionar(seleccionada ? 'Todas' : cat.nombre);
              }}
              className={`group flex w-[116px] shrink-0 snap-center flex-col items-center text-center transition-all duration-500 ease-out will-change-transform focus:outline-none sm:w-[136px] ${
                centrada
                  ? 'z-10 scale-110 opacity-100'
                  : 'z-0 scale-[0.86] opacity-75 hover:z-10 hover:-translate-y-1 hover:scale-100 hover:opacity-100'
              }`}
            >
              <div
                className={`relative aspect-square w-24 overflow-hidden rounded-full border-2 bg-[#EAE0D5] transition-all duration-500 ease-out sm:w-28 ${
                  seleccionada
                    ? 'border-[#96644B] shadow-lg ring-4 ring-[#96644B]/30'
                    : centrada
                    ? 'border-[#96644B] shadow-lg ring-2 ring-[#B89274]/40'
                    : 'border-[#D5BEA5] shadow-xs group-hover:border-[#96644B] group-hover:shadow-md'
                }`}
              >
                {cat.imagen_url ? (
                  <img
                    src={cat.imagen_url}
                    alt={cat.nombre}
                    decoding="async"
                    className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-110"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#F5EFE8] to-[#EAE0D5] text-[#96644B] transition-transform duration-500 group-hover:scale-105">
                    <span className="font-serif text-2xl tracking-wider">
                      {iniciales(cat.nombre)}
                    </span>
                    <span className="mt-0.5 text-[9px] uppercase tracking-widest opacity-60">
                      Aimara
                    </span>
                  </div>
                )}
              </div>

              <span
                className={`mt-2.5 line-clamp-1 font-serif text-sm transition-colors duration-300 sm:text-base ${
                  seleccionada || centrada
                    ? 'font-semibold text-[#96644B]'
                    : 'text-[#96644B]/80 group-hover:text-[#96644B]'
                }`}
              >
                {cat.nombre}
              </span>

              {seleccionada && (
                <span className="mt-0.5 h-1 w-6 rounded-full bg-[#96644B]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Puntos indicadores */}
      {categorias.length > 1 && (
        <div className="mt-1 flex items-center justify-center gap-1.5">
          {categorias.map((cat, idx) => (
            <button
              key={cat.nombre}
              type="button"
              aria-label={`Ir a ${cat.nombre}`}
              onClick={() => {
                setIndiceCentrado(idx);
                centrarIndice(idx);
              }}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === indiceCentrado
                  ? 'w-5 bg-[#96644B]'
                  : 'w-1.5 bg-[#D5BEA5] hover:bg-[#B89274]'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TarjetaProducto({
  p,
  grupoCategoria,
  tonos,
  mostrarMarca,
  agregando,
  onAgregar,
  onVerDetalle,
}: {
  p: ProductoPublico;
  grupoCategoria: string | null;
  tonos: TonoPublico[];
  mostrarMarca: boolean;
  agregando: boolean;
  onAgregar: (producto: ProductoPublico, tono: TonoPublico | null) => void;
  onVerDetalle: (producto: ProductoPublico) => void;
}) {
  const tienePromo = p.es_promocion && p.precio_promocion !== null;
  const precioFinal = tienePromo ? Number(p.precio_promocion) : Number(p.precio);
  const porcentajeDescuento =
    tienePromo && Number(p.precio) > 0
      ? Math.round(((Number(p.precio) - Number(p.precio_promocion)) / Number(p.precio)) * 100)
      : 0;

  const tieneTonos = tonos.length > 0;

  const slides = useMemo<SlideProducto[]>(() => {
    const lista: SlideProducto[] = [];
    const urlsTonos = new Set<string>();

    for (const t of tonos) {
      if (t.imagen_url) {
        urlsTonos.add(t.imagen_url);
      }
    }

    if (p.imagen_url && (tonos.length === 0 || !urlsTonos.has(p.imagen_url))) {
      lista.push({ key: 'principal', imagen_url: p.imagen_url, tonoId: null });
    }

    for (const t of tonos) {
      if (t.imagen_url) {
        lista.push({ key: t.id, imagen_url: t.imagen_url, tonoId: t.id });
      }
    }

    return lista;
  }, [p.imagen_url, tonos]);

  const primerTonoDisponible = useMemo(
    () => tonos.find((t) => t.disponible) ?? null,
    [tonos]
  );

  const [tonoSeleccionadoId, setTonoSeleccionadoId] = useState<string | null>(
    () => primerTonoDisponible?.id ?? null
  );
  const [slideIdx, setSlideIdx] = useState<number>(() => {
    if (primerTonoDisponible) {
      const idx = slides.findIndex((s) => s.tonoId === primerTonoDisponible.id);
      if (idx >= 0) return idx;
    }
    return 0;
  });
  const [vistaTonoAgotadoId, setVistaTonoAgotadoId] = useState<string | null>(null);

  useEffect(() => {
    if (!tieneTonos) {
      setTonoSeleccionadoId(null);
      setVistaTonoAgotadoId(null);
      return;
    }
    const actual = tonos.find((t) => t.id === tonoSeleccionadoId);
    if (!actual || !actual.disponible) {
      setTonoSeleccionadoId(primerTonoDisponible?.id ?? null);
    }
  }, [tonos, tieneTonos, tonoSeleccionadoId, primerTonoDisponible]);

  useEffect(() => {
    if (slideIdx >= slides.length && slides.length > 0) {
      setSlideIdx(0);
    }
  }, [slides.length, slideIdx]);

  const tonoSeleccionado = tieneTonos
    ? tonos.find((t) => t.id === tonoSeleccionadoId && t.disponible) ?? null
    : null;

  const vistaTonoAgotado = vistaTonoAgotadoId
    ? tonos.find((t) => t.id === vistaTonoAgotadoId && !t.disponible) ?? null
    : null;

  function irASlide(nuevoIdx: number) {
    if (slides.length === 0) return;
    const total = slides.length;
    const idxNormalizado = ((nuevoIdx % total) + total) % total;
    setSlideIdx(idxNormalizado);

    const slide = slides[idxNormalizado];
    if (slide.tonoId) {
      const tonoDelSlide = tonos.find((t) => t.id === slide.tonoId);
      if (tonoDelSlide) {
        if (tonoDelSlide.disponible) {
          setTonoSeleccionadoId(tonoDelSlide.id);
          setVistaTonoAgotadoId(null);
        } else {
          setVistaTonoAgotadoId(tonoDelSlide.id);
        }
      }
    } else {
      setVistaTonoAgotadoId(null);
    }
  }

  function seleccionarTono(t: TonoPublico) {
    if (!t.disponible) return;
    setTonoSeleccionadoId(t.id);
    setVistaTonoAgotadoId(null);

    if (t.imagen_url) {
      const idx = slides.findIndex((s) => s.tonoId === t.id);
      if (idx >= 0) {
        setSlideIdx(idx);
      }
    } else if (p.imagen_url) {
      const idxPrincipal = slides.findIndex((s) => s.tonoId === null);
      if (idxPrincipal >= 0) {
        setSlideIdx(idxPrincipal);
      }
    }
  }

  const botonDeshabilitado =
    !p.disponible ||
    agregando ||
    Boolean(vistaTonoAgotado) ||
    (tieneTonos && !tonoSeleccionado);

  const textoBoton = !p.disponible
    ? 'Agotado'
    : vistaTonoAgotado
    ? 'Tono agotado'
    : agregando
    ? 'Verificando...'
    : tieneTonos && !tonoSeleccionado
    ? 'Elige un tono'
    : 'Agregar a bolsa';

  return (
    <article
      className={`flex w-full flex-col overflow-hidden rounded-2xl border bg-white shadow-xs transition duration-300 hover:-translate-y-0.5 hover:shadow-md sm:rounded-3xl ${
        tienePromo
          ? 'border-[#96644B] ring-1 ring-[#96644B]/25'
          : 'border-[#D5BEA5]/60'
      }`}
    >
      <div className="group relative aspect-square w-full overflow-hidden bg-[#F5EFE8]">
        {slides.length > 0 ? (
          <>
            {slides.map((slide, i) => {
              const activo = i === slideIdx;
              return (
                <img
                  key={slide.key}
                  src={slide.imagen_url}
                  alt={p.nombre}
                  decoding="async"
                  onClick={() => onVerDetalle(p)}
                  className={`absolute inset-0 h-full w-full cursor-zoom-in object-cover object-center transition-all duration-500 ease-out will-change-transform ${
                    activo
                      ? 'z-[1] scale-100 opacity-100'
                      : 'pointer-events-none z-0 scale-[1.03] opacity-0'
                  }`}
                />
              );
            })}

            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Imagen anterior"
                  onClick={(e) => {
                    e.stopPropagation();
                    irASlide(slideIdx - 1);
                  }}
                  className="absolute left-2 top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#96644B] shadow-sm backdrop-blur-xs transition hover:bg-white sm:h-8 sm:w-8"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Siguiente imagen"
                  onClick={(e) => {
                    e.stopPropagation();
                    irASlide(slideIdx + 1);
                  }}
                  className="absolute right-2 top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#96644B] shadow-sm backdrop-blur-xs transition hover:bg-white sm:h-8 sm:w-8"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>

                <div className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/25 px-2 py-1 backdrop-blur-xs">
                  {slides.map((s, i) => (
                    <button
                      key={s.key}
                      type="button"
                      aria-label={`Ver imagen ${i + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        irASlide(i);
                      }}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        i === slideIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/60 hover:bg-white'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <div
            onClick={() => onVerDetalle(p)}
            className="flex h-full w-full cursor-pointer flex-col items-center justify-center p-3 text-center sm:p-4"
          >
            <span className="font-serif text-base tracking-[0.18em] text-[#B89274] sm:text-xl sm:tracking-[0.2em]">
              AIMARA
            </span>
            <span className="mt-1 text-[10px] uppercase tracking-widest text-[#96644B]/60 sm:text-[11px]">
              {p.categoria}
            </span>
          </div>
        )}

        {tienePromo && (
          <span className="animate-promo-badge absolute left-2 top-2 z-20 rounded-full bg-[#96644B] px-2 py-0.5 font-sans text-[10px] font-bold tracking-wider text-white sm:left-3 sm:top-3 sm:px-3 sm:py-1 sm:text-xs">
            {porcentajeDescuento > 0 ? `-${porcentajeDescuento}%` : 'PROMO'}
          </span>
        )}

        {!p.disponible ? (
          <span className="absolute right-2 top-2 z-20 rounded-full bg-[#96644B]/90 px-2 py-0.5 font-sans text-[10px] text-white sm:right-3 sm:top-3 sm:px-3 sm:py-1 sm:text-xs">
            Agotado
          </span>
        ) : vistaTonoAgotado ? (
          <span className="absolute right-2 top-2 z-20 rounded-full bg-red-700/90 px-2.5 py-0.5 font-sans text-[10px] font-medium text-white sm:right-3 sm:top-3 sm:px-3 sm:py-1 sm:text-xs">
            Tono agotado
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3.5 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#B28284] sm:text-xs">
            <span className="font-medium uppercase tracking-wider">
              {obtenerEtiquetaCategoria(p.categoria, grupoCategoria)}
            </span>

            {mostrarMarca && (
              <span className="rounded-full bg-[#F5EFE8] px-2 py-0.5 font-semibold text-[#96644B]">
                {p.marca}
              </span>
            )}

            <span className="ml-auto opacity-75">{p.sku_referencia}</span>
          </div>

          <h2
            onClick={() => onVerDetalle(p)}
            className="mt-1.5 cursor-pointer font-serif text-base leading-snug text-[#96644B] transition hover:opacity-80 sm:mt-2 sm:text-xl"
          >
            {p.nombre}
          </h2>
          {p.descripcion && (
            <p className="mt-1.5 line-clamp-2 font-sans text-xs text-[#96644B]/75 sm:mt-2 sm:text-sm">
              {p.descripcion}
            </p>
          )}
          <button
            type="button"
            onClick={() => onVerDetalle(p)}
            className="mt-1.5 font-sans text-[11px] font-medium text-[#B28284] underline underline-offset-2 transition hover:text-[#96644B]"
          >
            {p.descripcion ? 'Ver descripción y zoom' : 'Ver detalle y zoom'}
          </button>

          {tieneTonos && (
            <div className="mt-3 sm:mt-4">
              <p className="mb-2 font-sans text-[11px] font-medium text-[#96644B]/80">
                Tonos disponibles:
              </p>
              <div className="flex flex-wrap items-start gap-2.5">
                {tonos.map((t) => {
                  const seleccionado = !vistaTonoAgotado && tonoSeleccionado?.id === t.id;
                  const estaEnVistaAgotado = vistaTonoAgotado?.id === t.id;

                  return (
                    <div
                      key={t.id}
                      className="flex w-12 flex-col items-center text-center sm:w-14"
                    >
                      <button
                        type="button"
                        disabled={!t.disponible}
                        aria-label={
                          t.disponible
                            ? t.nombre || 'Seleccionar tono'
                            : `${t.nombre || 'Tono'} agotado`
                        }
                        title={
                          t.disponible
                            ? t.nombre || 'Tono disponible'
                            : `${t.nombre || 'Tono'} — agotado`
                        }
                        onClick={() => seleccionarTono(t)}
                        style={{ backgroundColor: t.color_hex }}
                        className={`relative h-7 w-7 rounded-full border-2 transition-all duration-300 sm:h-8 sm:w-8 ${
                          !t.disponible
                            ? `cursor-not-allowed opacity-50 ${
                                estaEnVistaAgotado
                                  ? 'border-red-700 ring-2 ring-red-200'
                                  : 'border-[#D5BEA5]'
                              }`
                            : seleccionado
                            ? 'scale-110 border-white ring-2 ring-[#96644B] ring-offset-1'
                            : 'border-[#D5BEA5] hover:scale-105 hover:border-[#96644B]'
                        }`}
                      >
                        {!t.disponible && (
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="h-[2px] w-full -rotate-45 rounded-full bg-red-800/80" />
                          </span>
                        )}
                      </button>

                      {t.nombre && (
                        <span className="mt-1 line-clamp-1 w-full font-sans text-[10px] leading-tight text-[#96644B]">
                          {t.nombre}
                        </span>
                      )}

                      {!t.disponible && (
                        <span className="mt-0.5 font-sans text-[9px] font-semibold leading-tight text-red-700">
                          Tono agotado
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="mt-3.5 sm:mt-5">
          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2">
            <span className="font-sans text-sm font-semibold text-[#96644B] sm:text-lg">
              {cop(precioFinal)}
            </span>
            {tienePromo && (
              <span className="font-sans text-[11px] text-[#96644B]/50 line-through sm:text-xs">
                {cop(Number(p.precio))}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={botonDeshabilitado}
            onClick={() => onAgregar(p, tonoSeleccionado)}
            className="mt-2.5 w-full rounded-full bg-[#96644B] px-3 py-2 font-sans text-xs font-medium text-white transition hover:bg-[#B89274] disabled:cursor-not-allowed disabled:bg-[#D5BEA5] sm:mt-4 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            {textoBoton}
          </button>
        </div>
      </div>
    </article>
  );
}

export default function TiendaAimaraBeauty() {
  const [mounted, setMounted] = useState(false);
  const [productos, setProductos] = useState<ProductoPublico[]>([]);
  const [tonosPorProducto, setTonosPorProducto] = useState<Record<string, TonoPublico[]>>({});
  const [categoriasInfo, setCategoriasInfo] = useState<CategoriaInfo[]>([]);
  const [marcas, setMarcas] = useState<string[]>([]);

  const [vistaCatalogo, setVistaCatalogo] = useState<'categorias' | 'marcas'>('categorias');
  const [grupoActivo, setGrupoActivo] = useState('Todos');
  const [categoriaActiva, setCategoriaActiva] = useState('Todas');
  const [marcaActiva, setMarcaActiva] = useState<string>('Todas');
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [configCargada, setConfigCargada] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const [publicidad, setPublicidad] = useState<ConfigTienda>({
    cinta_activa: false,
    cinta_texto: '',
    cinta_velocidad: 28,
    propaganda_activa: false,
    propaganda_etiqueta: '',
    propaganda_titulo: '',
    propaganda_subtitulo: '',
    hero_etiqueta: 'Colección Oficial',
    hero_titulo: 'Realza tu belleza natural con fórmulas seleccionadas',
    hero_subtitulo:
      'Explora nuestros esenciales de maquillaje y cuidado facial. Haz tu pedido en línea y coordina el pago directamente con nuestras asesoras.',
    hero_boton_texto: 'Explorar catálogo',
    marcas_activas: false,
  });

  const [productoDetalle, setProductoDetalle] = useState<ProductoPublico | null>(null);
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const [pasoCheckout, setPasoCheckout] = useState<'carrito' | 'datos'>('carrito');
  const [avisoStock, setAvisoStock] = useState<string | null>(null);
  const [agregandoSku, setAgregandoSku] = useState<string | null>(null);
  const [confirmacionRepetir, setConfirmacionRepetir] =
    useState<ConfirmacionRepetirTono | null>(null);

  const [cliente, setCliente] = useState<DatosCliente>({
    cedula: '',
    nombre_completo: '',
    email: '',
    telefono: '',
    departamento: '',
    ciudad: '',
    direccion: '',
  });
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const [errorCheckout, setErrorCheckout] = useState<string | null>(null);
  const [pedidoConfirmado, setPedidoConfirmado] = useState<ResumenPedido | null>(null);

  const { items, agregar, cambiarCantidad, quitar, vaciar } = useCarrito();

  useEffect(() => {
    setMounted(true);

    async function cargarCatalogo() {
      setCargando(true);
      setErrorCarga(null);

      const [
        { data: prods, error: errProds },
        { data: tonosData, error: errTonos },
        resCats,
        { data: brds },
        { data: cfg },
      ] = await Promise.all([
        supabase
          .from('catalogo_publico')
          .select(
            'id, sku_referencia, nombre, descripcion, categoria, marca, precio, precio_promocion, es_promocion, imagen_url, disponible'
          )
          .order('nombre', { ascending: true }),
        supabase
          .from('tonos_publicos')
          .select('id, product_id, nombre, color_hex, imagen_url, orden, disponible')
          .order('orden', { ascending: true }),
        supabase
          .from('categories')
          .select('nombre, imagen_url, grupo, orden')
          .order('orden', { ascending: true })
          .order('nombre', { ascending: true }),
        supabase.from('brands').select('nombre').order('nombre', { ascending: true }),
        supabase.from('configuracion_tienda').select('*').eq('id', 1).maybeSingle(),
      ]);

      if (errProds) {
        setErrorCarga('No fue posible cargar el catálogo en este momento.');
      } else {
        setProductos((prods as ProductoPublico[]) ?? []);
      }

      const mapaTonos: Record<string, TonoPublico[]> = {};
      if (!errTonos && tonosData) {
        for (const t of tonosData as TonoPublico[]) {
          if (!mapaTonos[t.product_id]) mapaTonos[t.product_id] = [];
          mapaTonos[t.product_id].push(t);
        }
      }
      setTonosPorProducto(mapaTonos);

      if (!resCats.error && resCats.data && resCats.data.length > 0) {
        setCategoriasInfo(
          resCats.data.map((c: Record<string, unknown>, idx: number) => ({
            nombre: String(c.nombre ?? ''),
            imagen_url: typeof c.imagen_url === 'string' ? c.imagen_url : null,
            grupo: typeof c.grupo === 'string' ? c.grupo : null,
            orden: typeof c.orden === 'number' ? c.orden : idx,
          }))
        );
      } else {
        // Respaldo si aún no se agregan imagen_url/grupo/orden en Supabase
        const { data: catsSimples } = await supabase
          .from('categories')
          .select('nombre')
          .order('nombre', { ascending: true });

        if (catsSimples && catsSimples.length > 0) {
          setCategoriasInfo(
            catsSimples.map((c: { nombre: string }, idx: number) => ({
              nombre: c.nombre,
              imagen_url: null,
              grupo: c.nombre,
              orden: idx,
            }))
          );
        } else if (prods && prods.length > 0) {
          const unicas = Array.from(
            new Set((prods as ProductoPublico[]).map((p) => p.categoria))
          );
          setCategoriasInfo(
            unicas.map((n, idx) => ({
              nombre: n,
              imagen_url: null,
              grupo: n,
              orden: idx,
            }))
          );
        }
      }

      if (brds && brds.length > 0) {
        setMarcas(brds.map((b: { nombre: string }) => b.nombre));
      } else if (prods && prods.length > 0) {
        const marcasUnicas = Array.from(
          new Set(
            (prods as ProductoPublico[])
              .map((p) => p.marca)
              .filter((m): m is string => Boolean(m && m.trim()))
          )
        );
        setMarcas(marcasUnicas);
      }

      if (cfg) {
        setPublicidad({
          cinta_activa: Boolean(cfg.cinta_activa),
          cinta_texto: cfg.cinta_texto ?? '',
          cinta_velocidad: Number(cfg.cinta_velocidad) || 28,
          propaganda_activa: Boolean(cfg.propaganda_activa),
          propaganda_etiqueta: cfg.propaganda_etiqueta ?? '',
          propaganda_titulo: cfg.propaganda_titulo ?? '',
          propaganda_subtitulo: cfg.propaganda_subtitulo ?? '',
          hero_etiqueta: cfg.hero_etiqueta ?? 'Colección Oficial',
          hero_titulo:
            cfg.hero_titulo ?? 'Realza tu belleza natural con fórmulas seleccionadas',
          hero_subtitulo:
            cfg.hero_subtitulo ??
            'Explora nuestros esenciales de maquillaje y cuidado facial. Haz tu pedido en línea y coordina el pago directamente con nuestras asesoras.',
          hero_boton_texto: cfg.hero_boton_texto ?? 'Explorar catálogo',
          marcas_activas: Boolean(cfg.marcas_activas),
        });
      }

      setConfigCargada(true);
      setCargando(false);
    }

    cargarCatalogo();
  }, []);

  useEffect(() => {
    if (!avisoStock) return;
    const temporizador = setTimeout(() => {
      setAvisoStock(null);
    }, 3600);
    return () => clearTimeout(temporizador);
  }, [avisoStock]);

  useEffect(() => {
    if (!carritoAbierto && !confirmacionRepetir) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmacionRepetir) {
          setConfirmacionRepetir(null);
        } else {
          setCarritoAbierto(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [carritoAbierto, confirmacionRepetir]);

  const mapaGrupoPorCategoria = useMemo(() => {
    const mapa = new Map<string, string | null>();
    for (const c of categoriasInfo) {
      mapa.set(c.nombre, c.grupo);
    }
    return mapa;
  }, [categoriasInfo]);

  // Macro líneas superiores (Todos, Makeup, Skincare, Beauty...)
  const gruposSuperiores = useMemo(() => {
    const setGrupos = new Set<string>();
    for (const c of categoriasInfo) {
      const g = c.grupo?.trim();
      if (g) setGrupos.add(g);
    }
    return ['Todos', ...Array.from(setGrupos)];
  }, [categoriasInfo]);

  // Categorías del carrusel visual (se muestran las específicas evitando duplicar la macro si ya hay subcategorías)
  const categoriasCarrusel = useMemo(() => {
    const nombresGrupo = new Set(
      gruposSuperiores.filter((g) => g !== 'Todos').map((g) => g.toLowerCase())
    );

    const filtradasPorGrupo =
      grupoActivo === 'Todos'
        ? categoriasInfo
        : categoriasInfo.filter(
            (c) => (c.grupo ?? '').toLowerCase() === grupoActivo.toLowerCase()
          );

    const especificas = filtradasPorGrupo.filter(
      (c) => !nombresGrupo.has(c.nombre.toLowerCase())
    );

    return especificas.length > 0 ? especificas : filtradasPorGrupo;
  }, [categoriasInfo, gruposSuperiores, grupoActivo]);

  const productosFiltrados = useMemo(() => {
    return productos.filter((p) => {
      const q = busqueda.trim().toLowerCase();
      const tonosP = tonosPorProducto[p.id] ?? [];
      const coincideTono = tonosP.some((t) => (t.nombre ?? '').toLowerCase().includes(q));

      const coincideBusqueda =
        !q ||
        p.nombre.toLowerCase().includes(q) ||
        (p.descripcion ?? '').toLowerCase().includes(q) ||
        p.sku_referencia.toLowerCase().includes(q) ||
        (p.marca ?? '').toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        coincideTono;

      if (!coincideBusqueda) return false;

      if (publicidad.marcas_activas && vistaCatalogo === 'marcas') {
        if (!p.marca) return false;
        return marcaActiva === 'Todas' || p.marca === marcaActiva;
      }

      if (categoriaActiva !== 'Todas') {
        return p.categoria === categoriaActiva;
      }

      if (grupoActivo !== 'Todos') {
        const grupoCat = mapaGrupoPorCategoria.get(p.categoria) ?? null;
        return (
          p.categoria.toLowerCase() === grupoActivo.toLowerCase() ||
          (grupoCat ?? '').toLowerCase() === grupoActivo.toLowerCase()
        );
      }

      return true;
    });
  }, [
    productos,
    tonosPorProducto,
    mapaGrupoPorCategoria,
    grupoActivo,
    categoriaActiva,
    marcaActiva,
    vistaCatalogo,
    publicidad.marcas_activas,
    busqueda,
  ]);

  const totalUnidades = mounted
    ? items.reduce((acc, item) => acc + item.cantidad, 0)
    : 0;
  const { subtotal, ahorro } = mounted ? resumen(items) : { subtotal: 0, ahorro: 0 };

  async function ejecutarAgregar(
    p: ProductoPublico,
    tono: TonoPublico | null
  ): Promise<boolean> {
    setAvisoStock(null);
    setAgregandoSku(p.sku_referencia);
    try {
      const resultado = await agregar({
        sku: p.sku_referencia,
        nombre: p.nombre,
        precio: Number(p.precio),
        precio_promocion: p.precio_promocion ? Number(p.precio_promocion) : null,
        es_promocion: p.es_promocion,
        imagen_url: tono?.imagen_url || p.imagen_url || null,
        tono_id: tono?.id ?? null,
        tono_nombre: tono?.nombre?.trim() || null,
        tono_color: tono?.color_hex ?? null,
      });

      if (!resultado.ok) {
        setAvisoStock(resultado.mensaje || MENSAJE_TOPE);
        return false;
      } else {
        setCarritoAbierto(true);
        setPasoCheckout('carrito');
        return true;
      }
    } finally {
      setAgregandoSku(null);
    }
  }

  async function manejarAgregar(
    p: ProductoPublico,
    tono: TonoPublico | null
  ): Promise<boolean> {
    const tonosP = tonosPorProducto[p.id] ?? [];
    if (tonosP.length > 0 && !tono) {
      setAvisoStock('Selecciona un tono disponible antes de agregar.');
      return false;
    }

    if (tono) {
      const existente = items.find(
        (i) => i.sku === p.sku_referencia && i.tono_id === tono.id
      );
      if (existente) {
        setConfirmacionRepetir({
          producto: p,
          tono,
          cantidadActual: existente.cantidad,
        });
        return true;
      }
    }

    return await ejecutarAgregar(p, tono);
  }

  async function manejarCambioCantidad(clave: string, nuevaCantidad: number) {
    setAvisoStock(null);
    const resultado = await cambiarCantidad(clave, nuevaCantidad);
    if (!resultado.ok) {
      setAvisoStock(resultado.mensaje || MENSAJE_TOPE);
    }
  }

  async function manejarConfirmarPedido(e: React.FormEvent) {
    e.preventDefault();
    setErrorCheckout(null);

    const cedulaLimpia = cliente.cedula.replace(/\D/g, '');
    const telefonoLimpio = cliente.telefono
      .replace(/\D/g, '')
      .replace(/^57(?=3\d{9}$)/, '');

    if (cliente.nombre_completo.trim().length < 5) {
      setErrorCheckout('Ingresa tu nombre y apellido completo (mínimo 5 caracteres).');
      return;
    }

    if (!/^\d{6,10}$/.test(cedulaLimpia)) {
      setErrorCheckout('Ingresa una cédula válida (entre 6 y 10 dígitos sin puntos).');
      return;
    }

    if (!/^3\d{9}$/.test(telefonoLimpio)) {
      setErrorCheckout(
        'Ingresa un celular válido de 10 dígitos que empiece por 3 (ej: 3001234567).'
      );
      return;
    }

    if (cliente.direccion.trim().length < 5) {
      setErrorCheckout('Ingresa una dirección completa (mínimo 5 caracteres).');
      return;
    }

    if (items.length === 0) {
      setErrorCheckout('Tu bolsa está vacía.');
      return;
    }

    setEnviandoPedido(true);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cedula: cedulaLimpia,
          nombre_completo: cliente.nombre_completo.trim(),
          email: cliente.email.trim(),
          telefono: telefonoLimpio,
          departamento: cliente.departamento.trim(),
          ciudad: cliente.ciudad.trim(),
          direccion: cliente.direccion.trim(),
          items: items.map((i) => ({
            sku: i.sku,
            cantidad: i.cantidad,
            tono_id: i.tono_id ?? null,
          })),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorCheckout(
          data?.error || data?.message || 'No se pudo registrar el pedido. Verifica tus datos.'
        );
        return;
      }

      const resumenFinal: ResumenPedido = data.pedido ?? data;
      vaciar();
      setCarritoAbierto(false);
      setPasoCheckout('carrito');
      setPedidoConfirmado(resumenFinal);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorCheckout('Error de conexión al registrar tu pedido. Intenta nuevamente.');
    } finally {
      setEnviandoPedido(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF7F4] text-[#96644B]">
      {/* Cinta deslizante superior */}
      {configCargada && publicidad.cinta_activa && publicidad.cinta_texto && (
        <div className="overflow-hidden bg-[#96644B] py-2 font-sans text-xs tracking-wider text-white">
          <div
            className="animate-marquee-izquierda"
            style={{ animationDuration: `${publicidad.cinta_velocidad || 28}s` }}
          >
            <span className="mx-8">{publicidad.cinta_texto}</span>
            <span className="mx-8" aria-hidden="true">
              {publicidad.cinta_texto}
            </span>
            <span className="mx-8" aria-hidden="true">
              {publicidad.cinta_texto}
            </span>
            <span className="mx-8" aria-hidden="true">
              {publicidad.cinta_texto}
            </span>
          </div>
        </div>
      )}

      {/* Barra superior */}
      <header className="sticky top-0 z-30 border-b border-[#D5BEA5]/60 bg-[#F5EFE8]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <img
              src="/logo-aimara.jpg"
              alt="AIMARA BEAUTY"
              className="h-10 w-10 rounded-full object-cover sm:h-12 sm:w-12"
            />
            <div>
              <span className="font-serif text-lg tracking-[0.18em] text-[#96644B] sm:text-2xl sm:tracking-[0.2em]">
                AIMARA BEAUTY
              </span>
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#B28284] sm:text-[11px] sm:tracking-[0.25em]">
                Makeup &amp; Skincare
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCarritoAbierto(true);
              setPasoCheckout('carrito');
            }}
            className="relative rounded-full border border-[#B89274] bg-white px-4 py-2 font-sans text-xs font-medium text-[#96644B] transition hover:bg-[#96644B] hover:text-white sm:px-5 sm:py-2.5 sm:text-sm"
          >
            Mi Bolsa ({totalUnidades})
          </button>
        </div>
      </header>

      {/* Banner de propaganda */}
      {configCargada && publicidad.propaganda_activa && publicidad.propaganda_titulo && (
        <section className="border-b border-[#D5BEA5]/60 bg-gradient-to-r from-[#EAE0D5] via-[#F5EFE8] to-[#EAE0D5] px-4 py-2.5 text-center sm:py-3">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-2">
            {publicidad.propaganda_etiqueta && (
              <span className="animate-promo-badge rounded-full bg-[#96644B] px-2.5 py-0.5 font-sans text-[10px] font-bold uppercase tracking-widest text-white sm:px-3 sm:text-[11px]">
                {publicidad.propaganda_etiqueta}
              </span>
            )}
            <p className="font-serif text-sm font-medium text-[#96644B] sm:text-lg">
              {publicidad.propaganda_titulo}
            </p>
            {publicidad.propaganda_subtitulo && (
              <span className="font-sans text-xs text-[#B28284] sm:text-sm">
                — {publicidad.propaganda_subtitulo}
              </span>
            )}
          </div>
        </section>
      )}

      {/* Aviso flotante de inventario / errores reales */}
      {avisoStock && (
        <div className="fixed bottom-5 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 rounded-2xl bg-[#96644B] px-5 py-3 text-center font-sans text-xs text-white shadow-lg sm:rounded-full sm:text-sm">
          {avisoStock}
        </div>
      )}

      {/* Modal de confirmación al repetir el mismo tono */}
      {confirmacionRepetir && (
        <div
          onClick={() => setConfirmacionRepetir(null)}
          className="fixed inset-0 z-[55] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[#D5BEA5] bg-[#FAF7F4] p-6 text-center shadow-2xl"
          >
            <div
              className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border-2 border-white shadow-md ring-2 ring-[#96644B]/40"
              style={{ backgroundColor: confirmacionRepetir.tono.color_hex }}
            />
            <h3 className="font-serif text-xl text-[#96644B]">
              ¿Volver a repetir este tono?
            </h3>
            <p className="mt-2 font-sans text-sm leading-relaxed text-[#96644B]/85">
              Ya tienes{' '}
              <strong>
                {confirmacionRepetir.cantidadActual}{' '}
                {confirmacionRepetir.cantidadActual === 1 ? 'unidad' : 'unidades'}
              </strong>{' '}
              de <strong>{confirmacionRepetir.producto.nombre}</strong>
              {confirmacionRepetir.tono.nombre
                ? ` en el tono "${confirmacionRepetir.tono.nombre}"`
                : ' en este mismo tono'}{' '}
              en tu bolsa. ¿Confirmas que deseas agregar otra unidad?
            </p>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmacionRepetir(null)}
                className="flex-1 rounded-full border border-[#B89274] bg-white py-2.5 font-sans text-xs font-medium text-[#96644B] transition hover:bg-[#F5EFE8]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const data = confirmacionRepetir;
                  setConfirmacionRepetir(null);
                  await ejecutarAgregar(data.producto, data.tono);
                }}
                className="flex-1 rounded-full bg-[#96644B] py-2.5 font-sans text-xs font-medium text-white transition hover:bg-[#B89274]"
              >
                Sí, repetir tono
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación tras completar el checkout */}
      {pedidoConfirmado ? (
        <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <ConfirmacionPedido pedido={pedidoConfirmado} />
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setPedidoConfirmado(null)}
              className="rounded-full border border-[#B89274] px-6 py-2.5 font-sans text-sm text-[#96644B] hover:bg-[#F5EFE8]"
            >
              Volver al catálogo
            </button>
          </div>
        </main>
      ) : (
        <>
          {/* Portada Hero editable desde admin */}
          <section className="border-b border-[#D5BEA5]/50 bg-[#F5EFE8] px-4 py-10 text-center sm:px-6 sm:py-14">
            <RevelarAlBajar className="mx-auto max-w-2xl">
              {publicidad.hero_etiqueta && (
                <p className="text-xs uppercase tracking-[0.35em] text-[#B28284]">
                  {publicidad.hero_etiqueta}
                </p>
              )}
              {publicidad.hero_titulo && (
                <h1 className="mt-3 font-serif text-3xl leading-tight text-[#96644B] sm:text-5xl">
                  {publicidad.hero_titulo}
                </h1>
              )}
              {publicidad.hero_subtitulo && (
                <p className="mt-3.5 font-sans text-sm leading-relaxed text-[#96644B]/80 sm:mt-4 sm:text-base">
                  {publicidad.hero_subtitulo}
                </p>
              )}
              {publicidad.hero_boton_texto && (
                <a
                  href="#catalogo"
                  className="mt-6 inline-block rounded-full bg-[#96644B] px-7 py-2.5 font-sans text-sm font-medium text-white transition hover:bg-[#B89274] sm:mt-7 sm:px-8 sm:py-3"
                >
                  {publicidad.hero_boton_texto}
                </a>
              )}
            </RevelarAlBajar>
          </section>

          {/* Catálogo */}
          <main id="catalogo" className="mx-auto max-w-6xl px-3.5 py-8 sm:px-6 sm:py-12">
            <RevelarAlBajar className="mb-6 space-y-5 sm:mb-8">
              {/* Nivel 1: Macro líneas + botón opcional Marcas + buscador */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {gruposSuperiores.map((grp) => {
                    const seleccionado =
                      vistaCatalogo === 'categorias' &&
                      grupoActivo === grp &&
                      categoriaActiva === 'Todas';
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() => {
                          setVistaCatalogo('categorias');
                          setGrupoActivo(grp);
                          setCategoriaActiva('Todas');
                        }}
                        className={`rounded-full px-3.5 py-1.5 font-sans text-xs transition sm:px-5 sm:py-2 sm:text-sm ${
                          seleccionado
                            ? 'bg-[#96644B] text-white'
                            : 'border border-[#D5BEA5] bg-white text-[#96644B] hover:bg-[#F5EFE8]'
                        }`}
                      >
                        {grp}
                      </button>
                    );
                  })}

                  {configCargada && publicidad.marcas_activas && (
                    <button
                      type="button"
                      onClick={() => {
                        setVistaCatalogo('marcas');
                        setMarcaActiva('Todas');
                      }}
                      className={`rounded-full px-4 py-1.5 font-sans text-xs font-semibold transition sm:px-5 sm:py-2 sm:text-sm ${
                        vistaCatalogo === 'marcas'
                          ? 'bg-[#96644B] text-white ring-2 ring-[#B89274]/40'
                          : 'border-2 border-[#96644B] bg-[#F5EFE8] text-[#96644B] hover:bg-[#96644B] hover:text-white'
                      }`}
                    >
                      Marcas
                    </button>
                  )}
                </div>

                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar producto, tono, categoría o marca..."
                  className="w-full rounded-full border border-[#D5BEA5] bg-white px-4 py-2 font-sans text-sm text-[#96644B] placeholder-[#96644B]/50 focus:border-[#96644B] focus:outline-none sm:w-80"
                />
              </div>

              {/* Nivel 2: Carrusel visual animado con imágenes de categorías */}
              {vistaCatalogo === 'categorias' && categoriasCarrusel.length > 0 && (
                <CarruselCategorias
                  categorias={categoriasCarrusel}
                  categoriaActiva={categoriaActiva}
                  onSeleccionar={(nombre) => setCategoriaActiva(nombre)}
                />
              )}

              {/* Panel dedicado de Marcas */}
              {configCargada && publicidad.marcas_activas && vistaCatalogo === 'marcas' && (
                <div className="rounded-3xl border border-[#D5BEA5] bg-[#F5EFE8] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-xl text-[#96644B]">
                        Explorar por Marca
                      </h2>
                      <p className="font-sans text-xs text-[#96644B]/75">
                        Selecciona una marca para ver exclusivamente sus productos disponibles
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVistaCatalogo('categorias');
                        setGrupoActivo('Todos');
                        setCategoriaActiva('Todas');
                      }}
                      className="font-sans text-xs underline hover:opacity-80"
                    >
                      Volver a categorías
                    </button>
                  </div>

                  {marcas.length === 0 ? (
                    <p className="mt-3 font-sans text-xs opacity-75">
                      Aún no hay marcas registradas en el catálogo.
                    </p>
                  ) : (
                    <div className="mt-3.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setMarcaActiva('Todas')}
                        className={`rounded-full px-4 py-1.5 font-sans text-xs font-medium transition ${
                          marcaActiva === 'Todas'
                            ? 'bg-[#96644B] text-white'
                            : 'border border-[#B89274] bg-white text-[#96644B] hover:bg-[#EAE0D5]'
                        }`}
                      >
                        Todas las marcas
                      </button>

                      {marcas.map((m) => {
                        const conteoMarca = productos.filter((p) => p.marca === m).length;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMarcaActiva(m)}
                            className={`rounded-full px-4 py-1.5 font-sans text-xs font-medium transition ${
                              marcaActiva === m
                                ? 'bg-[#96644B] text-white'
                                : 'border border-[#B89274] bg-white text-[#96644B] hover:bg-[#EAE0D5]'
                            }`}
                          >
                            {m} ({conteoMarca})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </RevelarAlBajar>

            {cargando ? (
              <div className="py-16 text-center font-sans text-sm text-[#96644B]/70">
                Cargando productos de AIMARA BEAUTY...
              </div>
            ) : errorCarga ? (
              <div className="rounded-2xl border border-[#B28284]/40 bg-[#F5EFE8] p-6 text-center font-sans text-sm">
                {errorCarga}
              </div>
            ) : productosFiltrados.length === 0 ? (
              <div className="rounded-2xl border border-[#D5BEA5]/50 bg-[#F5EFE8] p-10 text-center font-sans text-sm">
                No encontramos productos con ese filtro.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
                {productosFiltrados.map((p, idx) => (
                  <RevelarAlBajar
                    key={p.id}
                    delayMs={(idx % 3) * 60}
                    className="flex"
                  >
                    <TarjetaProducto
                      p={p}
                      grupoCategoria={mapaGrupoPorCategoria.get(p.categoria) ?? null}
                      tonos={tonosPorProducto[p.id] ?? []}
                      mostrarMarca={
                        configCargada && publicidad.marcas_activas && Boolean(p.marca)
                      }
                      agregando={agregandoSku === p.sku_referencia}
                      onAgregar={manejarAgregar}
                      onVerDetalle={(prod) => setProductoDetalle(prod)}
                    />
                  </RevelarAlBajar>
                ))}
              </div>
            )}
          </main>
        </>
      )}

      {/* Panel lateral de la bolsa — clic afuera o Esc para cerrar */}
      {carritoAbierto && (
        <div
          onClick={() => setCarritoAbierto(false)}
          className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col bg-[#FAF7F4] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#D5BEA5] pb-4">
              <h2 className="font-serif text-2xl text-[#96644B]">
                {pasoCheckout === 'carrito' ? 'Tu Bolsa' : 'Datos de Envío'}
              </h2>
              <button
                type="button"
                onClick={() => setCarritoAbierto(false)}
                className="rounded-full px-3 py-1 font-sans text-sm text-[#96644B] hover:bg-[#F5EFE8]"
              >
                Cerrar ✕
              </button>
            </div>

            {pasoCheckout === 'carrito' ? (
              <>
                <div className="flex-1 space-y-4 overflow-y-auto py-4">
                  {items.length === 0 ? (
                    <p className="py-12 text-center font-sans text-sm text-[#96644B]/70">
                      Aún no has agregado productos a tu bolsa.
                    </p>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.clave}
                        className="flex items-center gap-3 rounded-2xl border border-[#D5BEA5]/60 bg-white p-3.5"
                      >
                        {item.imagen_url ? (
                          <img
                            src={item.imagen_url}
                            alt={item.nombre}
                            decoding="async"
                            className="h-16 w-16 shrink-0 rounded-xl border border-[#D5BEA5]/50 bg-[#F5EFE8] object-cover object-center sm:h-[72px] sm:w-[72px]"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#D5BEA5]/50 bg-[#F5EFE8] sm:h-[72px] sm:w-[72px]">
                            <span className="font-serif text-[10px] tracking-widest text-[#B89274]">
                              AIMARA
                            </span>
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate font-serif text-base text-[#96644B]">
                            {item.nombre}
                          </p>

                          {(item.tono_id || item.tono_color) && (
                            <div className="mt-0.5 flex items-center gap-1.5 font-sans text-[11px] text-[#96644B]/90">
                              <span
                                className="inline-block h-3 w-3 shrink-0 rounded-full border border-[#D5BEA5]"
                                style={{ backgroundColor: item.tono_color || '#D8A39D' }}
                              />
                              <span className="truncate">
                                Tono: {item.tono_nombre || 'Seleccionado'}
                              </span>
                            </div>
                          )}

                          <p className="font-sans text-[11px] text-[#B28284]">
                            {cop(precioVigente(item))} c/u · Ref. {item.sku}
                          </p>

                          <div className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                manejarCambioCantidad(item.clave, item.cantidad - 1)
                              }
                              className="h-7 w-7 rounded-full border border-[#D5BEA5] text-sm hover:bg-[#F5EFE8]"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-sans text-sm">
                              {item.cantidad}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                manejarCambioCantidad(item.clave, item.cantidad + 1)
                              }
                              className="h-7 w-7 rounded-full border border-[#D5BEA5] text-sm hover:bg-[#F5EFE8]"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => quitar(item.clave)}
                              className="ml-2 font-sans text-xs text-[#B28284] underline"
                            >
                              Quitar
                            </button>
                          </div>
                        </div>

                        <p className="whitespace-nowrap font-sans text-sm font-semibold text-[#96644B]">
                          {cop(precioVigente(item) * item.cantidad)}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {items.length > 0 && (
                  <div className="border-t border-[#D5BEA5] pt-4 font-sans text-sm">
                    {ahorro > 0 && (
                      <div className="mb-1 flex justify-between text-[#B28284]">
                        <span>Ahorro en promociones</span>
                        <span>-{cop(ahorro)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-semibold text-[#96644B]">
                      <span>Total</span>
                      <span>{cop(subtotal)}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#96644B]/70">
                      El envío se coordina directamente por WhatsApp al confirmar tu pedido.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorCheckout(null);
                        setPasoCheckout('datos');
                      }}
                      className="mt-4 w-full rounded-full bg-[#96644B] py-3 font-medium text-white transition hover:bg-[#B89274]"
                    >
                      Continuar con el pedido
                    </button>
                  </div>
                )}
              </>
            ) : (
              <form
                onSubmit={manejarConfirmarPedido}
                className="flex flex-1 flex-col justify-between overflow-y-auto py-4 font-sans text-sm"
              >
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Nombre completo *</label>
                    <input
                      required
                      type="text"
                      value={cliente.nombre_completo}
                      onChange={(e) =>
                        setCliente({ ...cliente, nombre_completo: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Cédula (6 a 10 dígitos) *
                    </label>
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      value={cliente.cedula}
                      onChange={(e) =>
                        setCliente({ ...cliente, cedula: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">WhatsApp / Celular *</label>
                      <input
                        required
                        type="tel"
                        placeholder="3001234567"
                        value={cliente.telefono}
                        onChange={(e) =>
                          setCliente({ ...cliente, telefono: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Correo electrónico *</label>
                      <input
                        required
                        type="email"
                        value={cliente.email}
                        onChange={(e) =>
                          setCliente({ ...cliente, email: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Departamento *</label>
                      <input
                        required
                        type="text"
                        value={cliente.departamento}
                        onChange={(e) =>
                          setCliente({ ...cliente, departamento: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Ciudad *</label>
                      <input
                        required
                        type="text"
                        value={cliente.ciudad}
                        onChange={(e) =>
                          setCliente({ ...cliente, ciudad: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">Dirección completa *</label>
                    <input
                      required
                      type="text"
                      value={cliente.direccion}
                      onChange={(e) =>
                        setCliente({ ...cliente, direccion: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#D5BEA5] bg-white px-3 py-2 focus:border-[#96644B] focus:outline-none"
                    />
                  </div>

                  {errorCheckout && (
                    <p className="rounded-xl bg-[#B28284]/15 p-3 text-xs text-[#96644B]">
                      {errorCheckout}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-2 border-t border-[#D5BEA5] pt-4">
                  <button
                    type="submit"
                    disabled={enviandoPedido}
                    className="w-full rounded-full bg-[#96644B] py-3 font-medium text-white transition hover:bg-[#B89274] disabled:opacity-60"
                  >
                    {enviandoPedido ? 'Registrando pedido...' : 'Confirmar pedido'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasoCheckout('carrito')}
                    className="w-full rounded-full border border-[#D5BEA5] py-2 text-xs text-[#96644B] hover:bg-[#F5EFE8]"
                  >
                    Volver a la bolsa
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal aparte con zoom y descripción completa del producto */}
      {productoDetalle && (
        <ModalDetalleProducto
          producto={productoDetalle}
          etiquetaCategoria={obtenerEtiquetaCategoria(
            productoDetalle.categoria,
            mapaGrupoPorCategoria.get(productoDetalle.categoria) ?? null
          )}
          tonos={tonosPorProducto[productoDetalle.id] ?? []}
          mostrarMarca={
            configCargada && publicidad.marcas_activas && Boolean(productoDetalle.marca)
          }
          agregando={agregandoSku === productoDetalle.sku_referencia}
          onCerrar={() => setProductoDetalle(null)}
          onAgregar={async (prod, tono) => {
            const ok = await manejarAgregar(prod, tono);
            if (ok) {
              setProductoDetalle(null);
            }
          }}
        />
      )}

      {/* Pie de página */}
      <footer className="mt-16 border-t border-[#D5BEA5]/60 bg-[#F5EFE8] py-8 text-center font-sans text-xs text-[#96644B]/75">
        <p>© 2026 AIMARA BEAUTY · Todos los derechos reservados</p>
        <a
          href="/admin/login"
          className="mt-2 inline-block text-[11px] text-[#96644B]/50 hover:text-[#96644B]"
        >
          Acceso administrativo
        </a>
      </footer>
    </div>
  );
}
