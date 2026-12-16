'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

function obtenerEtiquetaCategoria(cat: string): string {
  const limpia = cat
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  if (limpia === 'MAKEUP') return `${cat} (MK)`;
  if (limpia === 'BEAUTY') return `${cat} (BEU)`;
  if (limpia === 'SKINCARE') return `${cat} (SKI)`;
  const corto = limpia.replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return corto ? `${cat} (${corto})` : cat;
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
      setVisible(true);
      return;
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

function TarjetaProducto({
  p,
  tonos,
  mostrarMarca,
  agregando,
  onAgregar,
}: {
  p: ProductoPublico;
  tonos: TonoPublico[];
  mostrarMarca: boolean;
  agregando: boolean;
  onAgregar: (producto: ProductoPublico, tono: TonoPublico | null) => void;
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
          // Solo visualiza la imagen del tono agotado; no lo selecciona para compra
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
      {/* Contenedor de imagen cuadrada para mantener máxima nitidez */}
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
                  className={`absolute inset-0 h-full w-full object-cover object-center transition-all duration-500 ease-out will-change-transform ${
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
                  onClick={() => irASlide(slideIdx - 1)}
                  className="absolute left-2 top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#96644B] shadow-sm backdrop-blur-xs transition hover:bg-white sm:h-8 sm:w-8"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    className="h-4 w-4"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Siguiente imagen"
                  onClick={() => irASlide(slideIdx + 1)}
                  className="absolute right-2 top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#96644B] shadow-sm backdrop-blur-xs transition hover:bg-white sm:h-8 sm:w-8"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    className="h-4 w-4"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>

                <div className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/25 px-2 py-1 backdrop-blur-xs">
                  {slides.map((s, i) => (
                    <button
                      key={s.key}
                      type="button"
                      aria-label={`Ver imagen ${i + 1}`}
                      onClick={() => irASlide(i)}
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
          <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center sm:p-4">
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
              {obtenerEtiquetaCategoria(p.categoria)}
            </span>

            {mostrarMarca && (
              <span className="rounded-full bg-[#F5EFE8] px-2 py-0.5 font-semibold text-[#96644B]">
                {p.marca}
              </span>
            )}

            <span className="ml-auto opacity-75">{p.sku_referencia}</span>
          </div>

          <h2 className="mt-1.5 font-serif text-base leading-snug text-[#96644B] sm:mt-2 sm:text-xl">
            {p.nombre}
          </h2>
          {p.descripcion && (
            <p className="mt-1.5 line-clamp-2 font-sans text-xs text-[#96644B]/75 sm:mt-2 sm:text-sm">
              {p.descripcion}
            </p>
          )}

          {/* Selector circular de tonos */}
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
  const [categorias, setCategorias] = useState<string[]>(['Todos']);
  const [marcas, setMarcas] = useState<string[]>([]);
  const [vistaCatalogo, setVistaCatalogo] = useState<'categorias' | 'marcas'>('categorias');
  const [categoriaActiva, setCategoriaActiva] = useState('Todos');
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
        { data: tonosData },
        { data: cats },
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
        supabase.from('categories').select('nombre').order('nombre', { ascending: true }),
        supabase.from('brands').select('nombre').order('nombre', { ascending: true }),
        supabase.from('configuracion_tienda').select('*').eq('id', 1).maybeSingle(),
      ]);

      if (errProds) {
        setErrorCarga('No fue posible cargar el catálogo en este momento.');
      } else {
        setProductos((prods as ProductoPublico[]) ?? []);
      }

      const mapaTonos: Record<string, TonoPublico[]> = {};
      if (tonosData) {
        for (const t of tonosData as TonoPublico[]) {
          if (!mapaTonos[t.product_id]) mapaTonos[t.product_id] = [];
          mapaTonos[t.product_id].push(t);
        }
      }
      setTonosPorProducto(mapaTonos);

      if (cats && cats.length > 0) {
        setCategorias(['Todos', ...cats.map((c: { nombre: string }) => c.nombre)]);
      } else if (prods && prods.length > 0) {
        const unicas = Array.from(new Set(prods.map((p: ProductoPublico) => p.categoria)));
        setCategorias(['Todos', ...unicas]);
      }

      if (brds && brds.length > 0) {
        setMarcas(brds.map((b: { nombre: string }) => b.nombre));
      } else if (prods && prods.length > 0) {
        const marcasUnicas = Array.from(
          new Set(
            prods
              .map((p: ProductoPublico) => p.marca)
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
    }, 3200);
    return () => clearTimeout(temporizador);
  }, [avisoStock]);

  // Cerrar bolsa o modal de confirmación con la tecla Escape en PC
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
        coincideTono;

      if (!coincideBusqueda) return false;

      if (publicidad.marcas_activas && vistaCatalogo === 'marcas') {
        if (!p.marca) return false;
        return marcaActiva === 'Todas' || p.marca === marcaActiva;
      }

      return categoriaActiva === 'Todos' || p.categoria === categoriaActiva;
    });
  }, [
    productos,
    tonosPorProducto,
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

  async function ejecutarAgregar(p: ProductoPublico, tono: TonoPublico | null) {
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

      if (resultado === 'tope') {
        setAvisoStock(MENSAJE_TOPE);
      } else if (resultado === 'agotado') {
        setAvisoStock('Este tono o producto ya se agotó.');
      } else {
        setCarritoAbierto(true);
        setPasoCheckout('carrito');
      }
    } finally {
      setAgregandoSku(null);
    }
  }

  async function manejarAgregar(p: ProductoPublico, tono: TonoPublico | null) {
    const tonosP = tonosPorProducto[p.id] ?? [];
    if (tonosP.length > 0 && !tono) {
      setAvisoStock('Selecciona un tono disponible antes de agregar.');
      return;
    }

    // Si ya tiene el mismo tono en la bolsa, pedir confirmación antes de repetirlo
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
        return;
      }
    }

    await ejecutarAgregar(p, tono);
  }

  async function manejarCambioCantidad(clave: string, nuevaCantidad: number) {
    setAvisoStock(null);
    const resultado = await cambiarCantidad(clave, nuevaCantidad);
    if (resultado === 'tope') {
      setAvisoStock(MENSAJE_TOPE);
    } else if (resultado === 'agotado') {
      setAvisoStock('Este tono o producto ya se agotó.');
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

      {/* Aviso flotante */}
      {avisoStock && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#96644B] px-6 py-3 text-center font-sans text-sm text-white shadow-lg">
          {avisoStock}
        </div>
      )}

      {/* Modal de confirmación al repetir el mismo tono */}
      {confirmacionRepetir && (
        <div
          onClick={() => setConfirmacionRepetir(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-[#D5BEA5] bg-[#FAF7F4] p-6 text-center shadow-2xl"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border-2 border-white shadow-md ring-2 ring-[#96644B]/40" style={{ backgroundColor: confirmacionRepetir.tono.color_hex }} />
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
            <RevelarAlBajar className="mb-6 space-y-4 sm:mb-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {categorias.map((cat) => {
                    const seleccionado =
                      vistaCatalogo === 'categorias' && categoriaActiva === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setVistaCatalogo('categorias');
                          setCategoriaActiva(cat);
                        }}
                        className={`rounded-full px-3.5 py-1.5 font-sans text-xs transition sm:px-5 sm:py-2 sm:text-sm ${
                          seleccionado
                            ? 'bg-[#96644B] text-white'
                            : 'border border-[#D5BEA5] bg-white text-[#96644B] hover:bg-[#F5EFE8]'
                        }`}
                      >
                        {cat}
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
                  placeholder="Buscar producto, tono, marca o ref..."
                  className="w-full rounded-full border border-[#D5BEA5] bg-white px-4 py-2 font-sans text-sm text-[#96644B] placeholder-[#96644B]/50 focus:border-[#96644B] focus:outline-none sm:w-72"
                />
              </div>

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
                        setCategoriaActiva('Todos');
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
                      tonos={tonosPorProducto[p.id] ?? []}
                      mostrarMarca={
                        configCargada && publicidad.marcas_activas && Boolean(p.marca)
                      }
                      agregando={agregandoSku === p.sku_referencia}
                      onAgregar={manejarAgregar}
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
                        {/* Miniatura nítida del producto / tono */}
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
