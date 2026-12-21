'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { ConfirmarPago } from './ConfirmarPago';
import { SelectorColorFoto } from '@/components/admin/SelectorColorFoto';

export type PedidoFila = {
  numero_orden: string;
  subtotal?: number;
  envio?: number;
  total: number;
  estado_pago: string;
  metodo_pago?: string | null;
  creado_en: string;
  customers: {
    nombre_completo: string;
    cedula: string;
    telefono: string;
    email: string;
    direccion: string;
    ciudad: string;
    departamento: string;
  } | null;
  order_items: {
    sku_referencia: string;
    nombre_producto: string;
    cantidad: number;
    precio_unitario?: number;
    tono_nombre?: string | null;
  }[];
};

type CategoriaAdmin = {
  nombre: string;
  imagen_url: string | null;
  grupo: string | null;
  orden: number;
};

type TonoAdmin = {
  id: string;
  product_id: string;
  nombre: string | null;
  color_hex: string;
  imagen_url: string | null;
  stock: number;
  orden: number;
};

type TonoBorrador = {
  localId: string;
  idExistente?: string;
  nombre: string;
  color_hex: string;
  stock: string;
  imagen_url: string | null;
  archivo: File | null;
  preview: string | null;
};

type ProductoAdmin = {
  id: string;
  sku_referencia: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  marca: string | null;
  precio: number;
  precio_promocion: number | null;
  es_promocion: boolean;
  stock: number;
  imagen_url: string | null;
  activo: boolean;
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

type FormEdicionProducto = {
  nombre: string;
  categoria: string;
  marca: string;
  precio: string;
  stock: string;
  es_promocion: boolean;
  precio_promocion: string;
  imagen_url: string | null;
  descripcion: string;
};

type PestanaAdmin = 'pedidos' | 'productos' | 'promociones' | 'publicidad';

const sb = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const FORMATOS_PERMITIDOS = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);
const MAX_PESO_IMAGEN = 10 * 1024 * 1024;
const GRUPOS_SUGERIDOS = ['Makeup', 'Skincare', 'Beauty'];

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

function crearLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function extensionDesdeArchivo(archivo: File): string {
  const porTipo: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
  };
  if (porTipo[archivo.type]) return porTipo[archivo.type];
  const ext = archivo.name.split('.').pop()?.toLowerCase() ?? 'jpg';
  return ext.replace(/[^a-z0-9]/g, '') || 'jpg';
}

function validarArchivoImagen(archivo: File): string | null {
  if (!FORMATOS_PERMITIDOS.has(archivo.type)) {
    return 'Formato no compatible. Selecciona una imagen JPG, PNG, WEBP o AVIF.';
  }
  if (archivo.size > MAX_PESO_IMAGEN) {
    return 'La imagen supera los 10 MB. Selecciona un archivo más liviano.';
  }
  return null;
}

async function subirImagenASupabase(archivo: File, carpeta: string): Promise<string> {
  const ext = extensionDesdeArchivo(archivo);
  const ruta = `${carpeta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await sb.storage.from('productos').upload(ruta, archivo, {
    contentType: archivo.type,
    cacheControl: '31536000',
    upsert: false,
  });

  if (error) {
    throw new Error(`No se pudo subir la imagen: ${error.message}`);
  }

  const { data } = sb.storage.from('productos').getPublicUrl(ruta);
  return data.publicUrl;
}

function obtenerPrefijoCategoria(cat: string): string {
  const limpia = cat
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  if (limpia === 'MAKEUP') return 'MK';
  if (limpia === 'BEAUTY') return 'BEU';
  if (limpia === 'SKINCARE') return 'SKI';
  const soloAlfanumerico = limpia.replace(/[^A-Z0-9]/g, '');
  return soloAlfanumerico.slice(0, 3) || 'PRD';
}

function generarSkuAutomatico(cat: string, lista: ProductoAdmin[]): string {
  const prefijo = obtenerPrefijoCategoria(cat);
  const patron = new RegExp(`^${prefijo}-(\\d+)$`, 'i');
  let maximo = 0;

  for (const item of lista) {
    const coincidencia = item.sku_referencia.trim().match(patron);
    if (coincidencia) {
      const numero = parseInt(coincidencia[1], 10);
      if (!Number.isNaN(numero) && numero > maximo) {
        maximo = numero;
      }
    }
  }

  return `${prefijo}-${String(maximo + 1).padStart(3, '0')}`;
}

function construirUrlWhatsappPedido(p: PedidoFila): string {
  const telCrudo = (p.customers?.telefono ?? '').replace(/\D/g, '');
  const telColombia = telCrudo.startsWith('57') ? telCrudo : `57${telCrudo}`;
  const nombreCliente = p.customers?.nombre_completo ?? 'cliente';

  const detalleBolsa = p.order_items
    .map((item) => {
      const textoTono = item.tono_nombre ? ` — Tono: ${item.tono_nombre}` : '';
      const precioLinea = item.precio_unitario
        ? ` — ${cop(Number(item.precio_unitario) * Number(item.cantidad))}`
        : '';
      return `• ${item.cantidad} x ${item.nombre_producto}${textoTono} (Ref. ${item.sku_referencia})${precioLinea}`;
    })
    .join('\n');

  const lineasMensaje = [
    `¡Hola *${nombreCliente}*! ✨ Te escribimos de *AIMARA BEAUTY* sobre tu pedido pendiente *${p.numero_orden}*.`,
    '',
    '🛍️ *Resumen de tu bolsa:*',
    detalleBolsa,
    '',
    `💰 *Total del pedido:* ${cop(Number(p.total))}`,
    p.customers?.cedula ? `🪪 *Cédula:* ${p.customers.cedula}` : null,
    p.customers?.direccion
      ? `📍 *Entrega:* ${p.customers.direccion}, ${p.customers.ciudad}, ${p.customers.departamento}`
      : null,
    p.customers?.email ? `📧 *Correo:* ${p.customers.email}` : null,
    '',
    'Por favor confírmanos por este medio si deseas continuar con tu pedido para enviarte los datos de pago y coordinar tu envío. 💖',
  ]
    .filter((linea): linea is string => linea !== null)
    .join('\n');

  return `https://wa.me/${telColombia}?text=${encodeURIComponent(lineasMensaje)}`;
}

function SelectorFotoDispositivo({
  label,
  urlActual,
  onSeleccionar,
  onLimpiar,
  compacto = false,
}: {
  label: string;
  urlActual: string | null;
  onSeleccionar: (archivo: File) => void;
  onLimpiar: () => void;
  compacto?: boolean;
}) {
  const [dimensiones, setDimensiones] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setDimensiones(null);
  }, [urlActual]);

  function manejarCambio(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) onSeleccionar(file);
    e.target.value = '';
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium">{label}</label>
      <div className="flex flex-wrap items-center gap-3">
        {urlActual ? (
          <div className="relative shrink-0">
            <img
              src={urlActual}
              alt="Vista previa"
              onLoad={(e) =>
                setDimensiones({
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight,
                })
              }
              className={`${
                compacto ? 'h-14 w-14' : 'h-20 w-20'
              } rounded-xl border border-[#B89274] bg-white object-cover object-center`}
            />
          </div>
        ) : (
          <div
            className={`${
              compacto ? 'h-14 w-14 text-[9px]' : 'h-20 w-20 text-[10px]'
            } flex shrink-0 items-center justify-center rounded-xl border border-dashed border-[#B89274] bg-[#FAF7F4] text-center opacity-70`}
          >
            Sin foto
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded-full border border-[#96644B] bg-white px-3.5 py-1.5 text-xs font-medium text-[#96644B] transition hover:bg-[#96644B] hover:text-white">
              {urlActual ? 'Cambiar foto' : 'Elegir del dispositivo'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="hidden"
                onChange={manejarCambio}
              />
            </label>
            {urlActual && (
              <button
                type="button"
                onClick={onLimpiar}
                className="rounded-full px-2.5 py-1 text-[11px] text-red-700 hover:bg-red-50"
              >
                Quitar
              </button>
            )}
          </div>

          {!compacto && (
            <p className="text-[11px] opacity-75">
              Se sube en calidad original (JPG, PNG, WEBP o AVIF · máx. 10 MB).
              {dimensiones ? ` · ${dimensiones.w}×${dimensiones.h} px` : ''}
            </p>
          )}

          {dimensiones && dimensiones.w < 500 && (
            <p className="text-[11px] font-medium text-amber-800">
              Resolución baja ({dimensiones.w}×{dimensiones.h} px): podría verse borrosa.
              Usa una foto de al menos 800 px.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function PanelAdminUnificado({
  pedidos,
  adminEmail,
}: {
  pedidos: PedidoFila[];
  adminEmail: string;
}) {
  const router = useRouter();
  const [pestana, setPestana] = useState<PestanaAdmin>('pedidos');
  const [filtroPedidos, setFiltroPedidos] = useState<'PENDIENTE_PAGO' | 'PAGADO'>(
    'PENDIENTE_PAGO'
  );
  const [listaPedidos, setListaPedidos] = useState<PedidoFila[]>(pedidos);
  const [eliminandoPedido, setEliminandoPedido] = useState<string | null>(null);

  const [cargando, setCargando] = useState(true);
  const [productos, setProductos] = useState<ProductoAdmin[]>([]);
  const [tonosPorProducto, setTonosPorProducto] = useState<Record<string, TonoAdmin[]>>({});

  // Categorías con foto, grupo y orden
  const [categoriasInfo, setCategoriasInfo] = useState<CategoriaAdmin[]>([
    { nombre: 'Bases', imagen_url: null, grupo: 'Makeup', orden: 1 },
    { nombre: 'Gloss', imagen_url: null, grupo: 'Makeup', orden: 2 },
  ]);
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [nuevoGrupoCat, setNuevoGrupoCat] = useState('Makeup');
  const [nuevoOrdenCat, setNuevoOrdenCat] = useState('0');
  const [archivoFotoNuevaCat, setArchivoFotoNuevaCat] = useState<File | null>(null);
  const [previewFotoNuevaCat, setPreviewFotoNuevaCat] = useState<string | null>(null);
  const [creandoCat, setCreandoCat] = useState(false);

  const [editandoCatNombre, setEditandoCatNombre] = useState<string | null>(null);
  const [editGrupoCat, setEditGrupoCat] = useState('Makeup');
  const [editOrdenCat, setEditOrdenCat] = useState('0');
  const [editImagenUrlCat, setEditImagenUrlCat] = useState<string | null>(null);
  const [archivoFotoEditCat, setArchivoFotoEditCat] = useState<File | null>(null);
  const [previewFotoEditCat, setPreviewFotoEditCat] = useState<string | null>(null);
  const [guardandoCatEdit, setGuardandoCatEdit] = useState(false);
  const [eliminandoCategoria, setEliminandoCategoria] = useState<string | null>(null);

  const categorias = useMemo(
    () => categoriasInfo.map((c) => c.nombre),
    [categoriasInfo]
  );

  const [marcas, setMarcas] = useState<string[]>([]);
  const [nuevaMarca, setNuevaMarca] = useState('');
  const [eliminandoMarca, setEliminandoMarca] = useState<string | null>(null);
  const [guardandoModoMarcas, setGuardandoModoMarcas] = useState(false);

  const [config, setConfig] = useState<ConfigTienda>({
    cinta_activa: false,
    cinta_texto:
      'WhatsApp: +57 300 000 0000  ·  Correo: aimarabeautysm@gmail.com  ·  Instagram: @aimarabeauty  ·  TikTok: @aimarabeauty',
    cinta_velocidad: 28,
    propaganda_activa: false,
    propaganda_etiqueta: 'OFERTA ESPECIAL',
    propaganda_titulo: 'Envío gratis por compras superiores a $250.000 COP',
    propaganda_subtitulo: 'Aprovecha nuestros descuentos en maquillaje y skincare',
    hero_etiqueta: 'Colección Oficial',
    hero_titulo: 'Realza tu belleza natural con fórmulas seleccionadas',
    hero_subtitulo:
      'Explora nuestros esenciales de maquillaje y cuidado facial. Haz tu pedido en línea y coordina el pago directamente con nuestras asesoras.',
    hero_boton_texto: 'Explorar catálogo',
    marcas_activas: false,
  });
  const [guardandoConfig, setGuardandoConfig] = useState(false);

  // Nuevo producto
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState('Bases');
  const [marcaProducto, setMarcaProducto] = useState('');
  const [precio, setPrecio] = useState('');
  const [esPromocion, setEsPromocion] = useState(false);
  const [precioPromocion, setPrecioPromocion] = useState('');
  const [stock, setStock] = useState('10');
  const [archivoImagen, setArchivoImagen] = useState<File | null>(null);
  const [previewImagen, setPreviewImagen] = useState<string | null>(null);
  const [usaTonosNuevo, setUsaTonosNuevo] = useState(false);
  const [tonosNuevos, setTonosNuevos] = useState<TonoBorrador[]>([]);
  const [guardandoProducto, setGuardandoProducto] = useState(false);

  // Edición completa de producto + tonos
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [archivoImagenEdit, setArchivoImagenEdit] = useState<File | null>(null);
  const [previewImagenEdit, setPreviewImagenEdit] = useState<string | null>(null);
  const [tonosEdit, setTonosEdit] = useState<TonoBorrador[]>([]);
  const [tonosEliminadosIds, setTonosEliminadosIds] = useState<string[]>([]);
  const [formEdit, setFormEdit] = useState<FormEdicionProducto>({
    nombre: '',
    categoria: 'Bases',
    marca: '',
    precio: '',
    stock: '0',
    es_promocion: false,
    precio_promocion: '',
    imagen_url: null,
    descripcion: '',
  });

  // Promociones por categoría
  const [categoriaPromoSeleccionada, setCategoriaPromoSeleccionada] =
    useState<string>('Todas');
  const [promoProdId, setPromoProdId] = useState<string | null>(null);
  const [promoActiva, setPromoActiva] = useState(false);
  const [promoValor, setPromoValor] = useState('');

  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setListaPedidos(pedidos);
  }, [pedidos]);

  const skuAutomatico = useMemo(
    () => generarSkuAutomatico(categoria, productos),
    [categoria, productos]
  );

  const stockTotalTonosNuevos = useMemo(
    () =>
      tonosNuevos.reduce(
        (acc, t) => acc + Math.max(0, parseInt(t.stock, 10) || 0),
        0
      ),
    [tonosNuevos]
  );

  const stockTotalTonosEdit = useMemo(
    () =>
      tonosEdit.reduce(
        (acc, t) => acc + Math.max(0, parseInt(t.stock, 10) || 0),
        0
      ),
    [tonosEdit]
  );

  const pedidosPendientes = useMemo(
    () => listaPedidos.filter((p) => p.estado_pago === 'PENDIENTE_PAGO'),
    [listaPedidos]
  );
  const pedidosPagados = useMemo(
    () => listaPedidos.filter((p) => p.estado_pago !== 'PENDIENTE_PAGO'),
    [listaPedidos]
  );
  const productosEnPromo = useMemo(
    () => productos.filter((p) => p.es_promocion && p.precio_promocion !== null),
    [productos]
  );

  const categoriasParaPromociones = useMemo(() => {
    if (categoriaPromoSeleccionada !== 'Todas') {
      return [categoriaPromoSeleccionada];
    }
    const setCats = new Set<string>([
      ...categorias,
      ...productos.map((p) => p.categoria),
    ]);
    return Array.from(setCats);
  }, [categoriaPromoSeleccionada, categorias, productos]);

  const cargarCatalogoAdmin = useCallback(async () => {
    setCargando(true);
    const [
      { data: prods },
      { data: tonosData },
      resCats,
      { data: brds },
      { data: cfg },
    ] = await Promise.all([
      sb.from('products').select('*').order('creado_en', { ascending: false }),
      sb.from('product_tones').select('*').order('orden', { ascending: true }),
      sb
        .from('categories')
        .select('nombre, imagen_url, grupo, orden')
        .order('orden', { ascending: true })
        .order('nombre', { ascending: true }),
      sb.from('brands').select('nombre').order('nombre', { ascending: true }),
      sb.from('configuracion_tienda').select('*').eq('id', 1).maybeSingle(),
    ]);

    setProductos((prods as ProductoAdmin[]) ?? []);

    const mapaTonos: Record<string, TonoAdmin[]> = {};
    if (tonosData) {
      for (const t of tonosData as TonoAdmin[]) {
        if (!mapaTonos[t.product_id]) mapaTonos[t.product_id] = [];
        mapaTonos[t.product_id].push(t);
      }
    }
    setTonosPorProducto(mapaTonos);

    if (!resCats.error && resCats.data && resCats.data.length > 0) {
      const listaObj: CategoriaAdmin[] = resCats.data.map(
        (c: Record<string, unknown>, idx: number) => ({
          nombre: String(c.nombre ?? ''),
          imagen_url: typeof c.imagen_url === 'string' ? c.imagen_url : null,
          grupo: typeof c.grupo === 'string' ? c.grupo : 'Makeup',
          orden: typeof c.orden === 'number' ? c.orden : idx,
        })
      );
      setCategoriasInfo(listaObj);
      const nombres = listaObj.map((c) => c.nombre);
      setCategoria((prev) => (nombres.includes(prev) ? prev : nombres[0]));
      setCategoriaPromoSeleccionada((prev) =>
        prev !== 'Todas' && !nombres.includes(prev) ? 'Todas' : prev
      );
    } else {
      const { data: catsSimples } = await sb
        .from('categories')
        .select('nombre')
        .order('nombre', { ascending: true });
      if (catsSimples && catsSimples.length > 0) {
        const listaObj = catsSimples.map((c: { nombre: string }, idx: number) => ({
          nombre: c.nombre,
          imagen_url: null,
          grupo: 'Makeup',
          orden: idx,
        }));
        setCategoriasInfo(listaObj);
        const nombres = listaObj.map((c) => c.nombre);
        setCategoria((prev) => (nombres.includes(prev) ? prev : nombres[0]));
      }
    }

    if (brds) {
      const listaMarcas = brds.map((b: { nombre: string }) => b.nombre);
      setMarcas(listaMarcas);
      setMarcaProducto((prev) =>
        prev && !listaMarcas.includes(prev) ? '' : prev
      );
    }
    if (cfg) {
      setConfig({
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
    setCargando(false);
  }, []);

  useEffect(() => {
    void cargarCatalogoAdmin();
  }, [cargarCatalogoAdmin]);

  function limpiarAvisos() {
    setError(null);
    setMensaje(null);
  }

  // ===== Categorías con foto =====
  function seleccionarFotoNuevaCat(archivo: File) {
    limpiarAvisos();
    const err = validarArchivoImagen(archivo);
    if (err) {
      setError(err);
      return;
    }
    if (previewFotoNuevaCat) URL.revokeObjectURL(previewFotoNuevaCat);
    setArchivoFotoNuevaCat(archivo);
    setPreviewFotoNuevaCat(URL.createObjectURL(archivo));
  }

  function limpiarFotoNuevaCat() {
    if (previewFotoNuevaCat) URL.revokeObjectURL(previewFotoNuevaCat);
    setArchivoFotoNuevaCat(null);
    setPreviewFotoNuevaCat(null);
  }

  function abrirEdicionCategoria(cat: CategoriaAdmin) {
    if (editandoCatNombre === cat.nombre) {
      if (previewFotoEditCat) URL.revokeObjectURL(previewFotoEditCat);
      setArchivoFotoEditCat(null);
      setPreviewFotoEditCat(null);
      setEditandoCatNombre(null);
      return;
    }
    limpiarAvisos();
    if (previewFotoEditCat) URL.revokeObjectURL(previewFotoEditCat);
    setArchivoFotoEditCat(null);
    setPreviewFotoEditCat(null);
    setEditandoCatNombre(cat.nombre);
    setEditGrupoCat(cat.grupo || 'Makeup');
    setEditOrdenCat(String(cat.orden ?? 0));
    setEditImagenUrlCat(cat.imagen_url);
  }

  function seleccionarFotoEditCat(archivo: File) {
    limpiarAvisos();
    const err = validarArchivoImagen(archivo);
    if (err) {
      setError(err);
      return;
    }
    if (previewFotoEditCat) URL.revokeObjectURL(previewFotoEditCat);
    setArchivoFotoEditCat(archivo);
    setPreviewFotoEditCat(URL.createObjectURL(archivo));
  }

  function limpiarFotoEditCat() {
    if (previewFotoEditCat) URL.revokeObjectURL(previewFotoEditCat);
    setArchivoFotoEditCat(null);
    setPreviewFotoEditCat(null);
    setEditImagenUrlCat(null);
  }

  async function crearCategoria() {
    const limpia = nuevaCategoria.trim();
    if (!limpia) return;
    limpiarAvisos();

    setCreandoCat(true);
    try {
      let urlFoto: string | null = null;
      if (archivoFotoNuevaCat) {
        urlFoto = await subirImagenASupabase(archivoFotoNuevaCat, 'categorias');
      }

      const { error: errCat } = await sb.from('categories').insert({
        nombre: limpia,
        grupo: nuevoGrupoCat.trim() || 'Makeup',
        orden: parseInt(nuevoOrdenCat, 10) || 0,
        imagen_url: urlFoto,
      });

      if (errCat) {
        throw new Error(`No se pudo crear la categoría: ${errCat.message}`);
      }

      setNuevaCategoria('');
      setNuevoOrdenCat('0');
      limpiarFotoNuevaCat();
      setCategoria(limpia);
      setMensaje(
        `Categoría "${limpia}" creada. Referencia asignada: ${obtenerPrefijoCategoria(limpia)}-001.`
      );
      await cargarCatalogoAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creando categoría.');
    } finally {
      setCreandoCat(false);
    }
  }

  async function guardarEdicionCategoria() {
    if (!editandoCatNombre) return;
    limpiarAvisos();

    setGuardandoCatEdit(true);
    try {
      let urlFinal = editImagenUrlCat;
      if (archivoFotoEditCat) {
        urlFinal = await subirImagenASupabase(archivoFotoEditCat, 'categorias');
      }

      const { error: errUpd } = await sb
        .from('categories')
        .update({
          grupo: editGrupoCat.trim() || 'Makeup',
          orden: parseInt(editOrdenCat, 10) || 0,
          imagen_url: urlFinal,
        })
        .eq('nombre', editandoCatNombre);

      if (errUpd) {
        throw new Error(`No se pudo actualizar la categoría: ${errUpd.message}`);
      }

      if (previewFotoEditCat) URL.revokeObjectURL(previewFotoEditCat);
      setArchivoFotoEditCat(null);
      setPreviewFotoEditCat(null);
      setMensaje(`Categoría "${editandoCatNombre}" actualizada.`);
      setEditandoCatNombre(null);
      await cargarCatalogoAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando categoría.');
    } finally {
      setGuardandoCatEdit(false);
    }
  }

  async function eliminarCategoria(cat: string) {
    limpiarAvisos();

    const asociados = productos.filter((p) => p.categoria === cat).length;
    if (asociados > 0) {
      setError(
        `No se puede eliminar la categoría "${cat}" porque tiene ${asociados} ${
          asociados === 1 ? 'producto asignado' : 'productos asignados'
        }. Cámbialos de categoría o bórralos primero.`
      );
      return;
    }

    if (categorias.length <= 1) {
      setError('Debe existir al menos una categoría en el catálogo.');
      return;
    }

    const confirmado = window.confirm(
      `¿Seguro que deseas eliminar la categoría "${cat}"?`
    );
    if (!confirmado) return;

    setEliminandoCategoria(cat);
    const { error: errDelCat } = await sb.from('categories').delete().eq('nombre', cat);
    setEliminandoCategoria(null);

    if (errDelCat) {
      setError(`No se pudo eliminar la categoría: ${errDelCat.message}`);
      return;
    }

    if (editandoCatNombre === cat) setEditandoCatNombre(null);
    setMensaje(`Categoría "${cat}" eliminada.`);
    await cargarCatalogoAdmin();
  }

  // ===== Fotos de productos y tonos =====
  function seleccionarFotoPrincipalNuevo(archivo: File) {
    limpiarAvisos();
    const err = validarArchivoImagen(archivo);
    if (err) {
      setError(err);
      return;
    }
    if (previewImagen) URL.revokeObjectURL(previewImagen);
    setArchivoImagen(archivo);
    setPreviewImagen(URL.createObjectURL(archivo));
  }

  function limpiarFotoPrincipalNuevo() {
    if (previewImagen) URL.revokeObjectURL(previewImagen);
    setArchivoImagen(null);
    setPreviewImagen(null);
  }

  function seleccionarFotoPrincipalEdit(archivo: File) {
    limpiarAvisos();
    const err = validarArchivoImagen(archivo);
    if (err) {
      setError(err);
      return;
    }
    if (previewImagenEdit) URL.revokeObjectURL(previewImagenEdit);
    setArchivoImagenEdit(archivo);
    setPreviewImagenEdit(URL.createObjectURL(archivo));
  }

  function limpiarFotoPrincipalEdit() {
    if (previewImagenEdit) URL.revokeObjectURL(previewImagenEdit);
    setArchivoImagenEdit(null);
    setPreviewImagenEdit(null);
    setFormEdit((prev) => ({ ...prev, imagen_url: null }));
  }

  function agregarFilaTono(esEdicion: boolean) {
    const fila: TonoBorrador = {
      localId: crearLocalId(),
      nombre: '',
      color_hex: '#D8A39D',
      stock: '5',
      imagen_url: null,
      archivo: null,
      preview: null,
    };
    if (esEdicion) {
      setTonosEdit((prev) => [...prev, fila]);
    } else {
      setTonosNuevos((prev) => [...prev, fila]);
    }
  }

  function actualizarFilaTono(
    esEdicion: boolean,
    localId: string,
    parcial: Partial<TonoBorrador>
  ) {
    const setter = esEdicion ? setTonosEdit : setTonosNuevos;
    setter((prev) =>
      prev.map((t) => (t.localId === localId ? { ...t, ...parcial } : t))
    );
  }

  function seleccionarFotoTono(esEdicion: boolean, localId: string, archivo: File) {
    limpiarAvisos();
    const err = validarArchivoImagen(archivo);
    if (err) {
      setError(err);
      return;
    }
    const lista = esEdicion ? tonosEdit : tonosNuevos;
    const actual = lista.find((t) => t.localId === localId);
    if (actual?.preview) URL.revokeObjectURL(actual.preview);
    actualizarFilaTono(esEdicion, localId, {
      archivo,
      preview: URL.createObjectURL(archivo),
    });
  }

  function limpiarFotoTono(esEdicion: boolean, localId: string) {
    const lista = esEdicion ? tonosEdit : tonosNuevos;
    const actual = lista.find((t) => t.localId === localId);
    if (actual?.preview) URL.revokeObjectURL(actual.preview);
    actualizarFilaTono(esEdicion, localId, {
      archivo: null,
      preview: null,
      imagen_url: null,
    });
  }

  function eliminarFilaTono(esEdicion: boolean, fila: TonoBorrador) {
    if (fila.preview) URL.revokeObjectURL(fila.preview);
    if (esEdicion) {
      if (fila.idExistente) {
        setTonosEliminadosIds((prev) => [...prev, fila.idExistente!]);
      }
      setTonosEdit((prev) => prev.filter((t) => t.localId !== fila.localId));
    } else {
      setTonosNuevos((prev) => prev.filter((t) => t.localId !== fila.localId));
    }
  }

  // ===== Marcas =====
  async function alternarModoMarcas() {
    limpiarAvisos();
    const nuevoEstado = !config.marcas_activas;
    setGuardandoModoMarcas(true);

    const { error: errCfg } = await sb.from('configuracion_tienda').upsert({
      id: 1,
      ...config,
      marcas_activas: nuevoEstado,
      actualizado_en: new Date().toISOString(),
    });

    setGuardandoModoMarcas(false);
    if (errCfg) {
      setError(`No se pudo actualizar el modo de marcas: ${errCfg.message}`);
      return;
    }

    setConfig((prev) => ({ ...prev, marcas_activas: nuevoEstado }));
    setMensaje(
      nuevoEstado
        ? 'Sección y etiquetas de Marcas ACTIVADAS en la tienda.'
        : 'Sección y etiquetas de Marcas DESACTIVADAS en la tienda.'
    );
  }

  async function crearMarca() {
    const limpia = nuevaMarca.trim();
    if (!limpia) return;
    limpiarAvisos();

    const { error: errBrd } = await sb.from('brands').insert({ nombre: limpia });
    if (errBrd) {
      setError(`No se pudo crear la marca: ${errBrd.message}`);
      return;
    }

    setNuevaMarca('');
    setMarcaProducto(limpia);
    setMensaje(`Marca "${limpia}" agregada.`);
    await cargarCatalogoAdmin();
  }

  async function eliminarMarca(nombreMarca: string) {
    limpiarAvisos();
    const asociados = productos.filter((p) => p.marca === nombreMarca).length;
    if (asociados > 0) {
      setError(
        `No se puede eliminar la marca "${nombreMarca}" porque tiene ${asociados} ${
          asociados === 1 ? 'producto asignado' : 'productos asignados'
        }. Edítalos primero.`
      );
      return;
    }

    const confirmado = window.confirm(`¿Eliminar la marca "${nombreMarca}"?`);
    if (!confirmado) return;

    setEliminandoMarca(nombreMarca);
    const { error: errDel } = await sb.from('brands').delete().eq('nombre', nombreMarca);
    setEliminandoMarca(null);

    if (errDel) {
      setError(`No se pudo eliminar la marca: ${errDel.message}`);
      return;
    }

    setMensaje(`Marca "${nombreMarca}" eliminada.`);
    await cargarCatalogoAdmin();
  }

  // ===== Pedidos =====
  async function borrarPedidoCompleto(numeroOrden: string) {
    const confirmado = window.confirm(
      `¿Seguro que deseas borrar por completo el pedido ${numeroOrden} de la página y de la base de datos? Esta acción no se puede deshacer.`
    );
    if (!confirmado) return;

    limpiarAvisos();
    setEliminandoPedido(numeroOrden);

    try {
      const res = await fetch(
        `/api/admin/pedidos/${encodeURIComponent(numeroOrden)}`,
        {
          method: 'DELETE',
        }
      );
      const data = await res.json();

      if (!res.ok) {
        setError(data?.error || 'No se pudo eliminar el pedido.');
        return;
      }

      setListaPedidos((prev) =>
        prev.filter((item) => item.numero_orden !== numeroOrden)
      );
      setMensaje(`Pedido ${numeroOrden} eliminado de la base de datos.`);
      router.refresh();
    } catch {
      setError('Error de conexión al eliminar el pedido.');
    } finally {
      setEliminandoPedido(null);
    }
  }

  // ===== Productos =====
  async function crearProducto(e: FormEvent) {
    e.preventDefault();
    limpiarAvisos();

    const precioNum = Number(precio);
    const promoNum = esPromocion ? Number(precioPromocion) : null;
    const usaTonosReal = usaTonosNuevo && tonosNuevos.length > 0;
    const stockFinal = usaTonosReal
      ? stockTotalTonosNuevos
      : Math.max(0, Number(stock) || 0);

    if (esPromocion && (!promoNum || promoNum <= 0 || promoNum >= precioNum)) {
      setError(
        'El precio de promoción debe ser mayor a 0 y menor al precio normal.'
      );
      return;
    }

    if (usaTonosNuevo && tonosNuevos.length === 0) {
      setError('Agrega al menos un tono o desactiva la opción de varios tonos.');
      return;
    }

    const skuGenerado = generarSkuAutomatico(categoria, productos);

    setGuardandoProducto(true);
    try {
      let urlPrincipal: string | null = null;
      if (archivoImagen) {
        urlPrincipal = await subirImagenASupabase(archivoImagen, 'principal');
      }

      const { data: insertado, error: errInsert } = await sb
        .from('products')
        .insert({
          sku_referencia: skuGenerado,
          nombre: nombre.trim(),
          descripcion: descripcion.trim() || null,
          categoria,
          marca: marcaProducto.trim() || null,
          precio: precioNum,
          precio_promocion: promoNum,
          es_promocion: esPromocion,
          stock: stockFinal,
          imagen_url: urlPrincipal,
          activo: true,
        })
        .select('id')
        .single();

      if (errInsert || !insertado) {
        throw new Error(errInsert?.message || 'No se pudo guardar el producto.');
      }

      if (usaTonosReal) {
        const filasParaInsertar = [];
        for (let idx = 0; idx < tonosNuevos.length; idx++) {
          const t = tonosNuevos[idx];
          let urlTono: string | null = t.imagen_url;
          if (t.archivo) {
            urlTono = await subirImagenASupabase(t.archivo, 'tonos');
          }
          filasParaInsertar.push({
            product_id: insertado.id,
            nombre: t.nombre.trim() || null,
            color_hex: t.color_hex || '#D8A39D',
            imagen_url: urlTono,
            stock: Math.max(0, parseInt(t.stock, 10) || 0),
            orden: idx,
          });
        }

        const { error: errTonos } = await sb
          .from('product_tones')
          .insert(filasParaInsertar);
        if (errTonos) {
          throw new Error(
            `Producto creado, pero fallaron los tonos: ${errTonos.message}`
          );
        }
      }

      setNombre('');
      setDescripcion('');
      setPrecio('');
      setEsPromocion(false);
      setPrecioPromocion('');
      setStock('10');
      limpiarFotoPrincipalNuevo();
      for (const t of tonosNuevos) {
        if (t.preview) URL.revokeObjectURL(t.preview);
      }
      setTonosNuevos([]);
      setUsaTonosNuevo(false);

      setMensaje(`Producto guardado con referencia única ${skuGenerado}.`);
      await cargarCatalogoAdmin();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al guardar el producto.'
      );
    } finally {
      setGuardandoProducto(false);
    }
  }

  function abrirEdicion(p: ProductoAdmin) {
    if (editandoId === p.id) {
      if (previewImagenEdit) URL.revokeObjectURL(previewImagenEdit);
      setArchivoImagenEdit(null);
      setPreviewImagenEdit(null);
      setEditandoId(null);
      return;
    }

    limpiarAvisos();
    if (previewImagenEdit) URL.revokeObjectURL(previewImagenEdit);
    setArchivoImagenEdit(null);
    setPreviewImagenEdit(null);

    setEditandoId(p.id);
    setFormEdit({
      nombre: p.nombre,
      categoria: p.categoria,
      marca: p.marca ?? '',
      precio: String(p.precio),
      stock: String(p.stock),
      es_promocion: p.es_promocion,
      precio_promocion: p.precio_promocion ? String(p.precio_promocion) : '',
      imagen_url: p.imagen_url,
      descripcion: p.descripcion ?? '',
    });

    const actuales = tonosPorProducto[p.id] ?? [];
    setTonosEliminadosIds([]);
    setTonosEdit(
      actuales.map((t) => ({
        localId: t.id,
        idExistente: t.id,
        nombre: t.nombre ?? '',
        color_hex: t.color_hex || '#D8A39D',
        stock: String(t.stock),
        imagen_url: t.imagen_url,
        archivo: null,
        preview: null,
      }))
    );
  }

  async function guardarEdicion(p: ProductoAdmin) {
    limpiarAvisos();
    const nombreLimpio = formEdit.nombre.trim();
    const precioNum = Number(formEdit.precio);
    const promoNum = formEdit.es_promocion
      ? Number(formEdit.precio_promocion)
      : null;
    const tieneTonosFinal = tonosEdit.length > 0;
    const stockFinal = tieneTonosFinal
      ? stockTotalTonosEdit
      : Math.max(0, Number(formEdit.stock) || 0);

    if (!nombreLimpio) {
      setError('El nombre del producto no puede quedar vacío.');
      return;
    }
    if (Number.isNaN(precioNum) || precioNum <= 0) {
      setError('Ingresa un precio normal válido.');
      return;
    }
    if (stockFinal < 0) {
      setError('El stock no puede ser negativo.');
      return;
    }
    if (
      formEdit.es_promocion &&
      (!promoNum || promoNum <= 0 || promoNum >= precioNum)
    ) {
      setError(
        'El precio de promoción debe ser mayor a 0 y menor al precio normal.'
      );
      return;
    }

    setGuardandoEdicion(true);
    try {
      let urlPrincipal = formEdit.imagen_url;
      if (archivoImagenEdit) {
        urlPrincipal = await subirImagenASupabase(archivoImagenEdit, 'principal');
      }

      const { error: errUpd } = await sb
        .from('products')
        .update({
          nombre: nombreLimpio,
          categoria: formEdit.categoria,
          marca: formEdit.marca.trim() || null,
          precio: precioNum,
          stock: stockFinal,
          es_promocion: formEdit.es_promocion,
          precio_promocion: promoNum,
          imagen_url: urlPrincipal,
          descripcion: formEdit.descripcion.trim() || null,
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', p.id);

      if (errUpd) {
        throw new Error(`No se pudo actualizar el producto: ${errUpd.message}`);
      }

      if (tonosEliminadosIds.length > 0) {
        const { error: errDelT } = await sb
          .from('product_tones')
          .delete()
          .in('id', tonosEliminadosIds);
        if (errDelT) {
          throw new Error(
            `No se pudieron eliminar algunos tonos: ${errDelT.message}`
          );
        }
      }

      for (let idx = 0; idx < tonosEdit.length; idx++) {
        const t = tonosEdit[idx];
        let urlTono = t.imagen_url;
        if (t.archivo) {
          urlTono = await subirImagenASupabase(t.archivo, 'tonos');
        }

        const payloadTono = {
          product_id: p.id,
          nombre: t.nombre.trim() || null,
          color_hex: t.color_hex || '#D8A39D',
          imagen_url: urlTono,
          stock: Math.max(0, parseInt(t.stock, 10) || 0),
          orden: idx,
          actualizado_en: new Date().toISOString(),
        };

        if (t.idExistente) {
          const { error: errUpdT } = await sb
            .from('product_tones')
            .update(payloadTono)
            .eq('id', t.idExistente);
          if (errUpdT) {
            throw new Error(`Error actualizando tono: ${errUpdT.message}`);
          }
        } else {
          const { error: errInsT } = await sb
            .from('product_tones')
            .insert(payloadTono);
          if (errInsT) {
            throw new Error(`Error creando tono: ${errInsT.message}`);
          }
        }
      }

      if (previewImagenEdit) URL.revokeObjectURL(previewImagenEdit);
      setArchivoImagenEdit(null);
      setPreviewImagenEdit(null);
      for (const t of tonosEdit) {
        if (t.preview) URL.revokeObjectURL(t.preview);
      }

      setEditandoId(null);
      setMensaje(`Producto ${p.sku_referencia} y sus tonos fueron actualizados.`);
      await cargarCatalogoAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando cambios.');
    } finally {
      setGuardandoEdicion(false);
    }
  }

  async function alternarVisibilidad(p: ProductoAdmin) {
    limpiarAvisos();
    const { error: errUpd } = await sb
      .from('products')
      .update({ activo: !p.activo, actualizado_en: new Date().toISOString() })
      .eq('id', p.id);

    if (errUpd) {
      setError(`No se pudo cambiar visibilidad: ${errUpd.message}`);
      return;
    }
    await cargarCatalogoAdmin();
  }

  async function borrarProducto(p: ProductoAdmin) {
    const ok = window.confirm(
      `¿Eliminar "${p.nombre}" (${p.sku_referencia})? Esta acción no se puede deshacer.`
    );
    if (!ok) return;

    limpiarAvisos();
    setEliminandoId(p.id);
    const { error: errDel } = await sb.from('products').delete().eq('id', p.id);
    setEliminandoId(null);

    if (errDel) {
      if (errDel.code === '23503') {
        setError(
          `No se puede borrar "${p.nombre}" porque ya tiene pedidos registrados. Usa el botón "Oculto" para retirarlo de la tienda.`
        );
      } else {
        setError(`No se pudo borrar: ${errDel.message}`);
      }
      return;
    }

    if (editandoId === p.id) setEditandoId(null);
    setMensaje(`Producto ${p.sku_referencia} eliminado.`);
    await cargarCatalogoAdmin();
  }

  async function guardarPromocionRapida(p: ProductoAdmin) {
    limpiarAvisos();
    const promoNum = promoActiva ? Number(promoValor) : null;

    if (promoActiva && (!promoNum || promoNum <= 0 || promoNum >= p.precio)) {
      setError(
        'El precio de promoción debe ser mayor a 0 y menor al precio normal.'
      );
      return;
    }

    const { error: errUpd } = await sb
      .from('products')
      .update({
        es_promocion: promoActiva,
        precio_promocion: promoNum,
        actualizado_en: new Date().toISOString(),
      })
      .eq('id', p.id);

    if (errUpd) {
      setError(`No se pudo actualizar la promoción: ${errUpd.message}`);
      return;
    }

    setPromoProdId(null);
    setMensaje(
      promoActiva
        ? `Promoción activada con animación en ${p.nombre}.`
        : `Promoción desactivada en ${p.nombre}.`
    );
    await cargarCatalogoAdmin();
  }

  async function guardarPublicidad(e: FormEvent) {
    e.preventDefault();
    limpiarAvisos();
    setGuardandoConfig(true);

    const { error: errCfg } = await sb.from('configuracion_tienda').upsert({
      id: 1,
      ...config,
      cinta_velocidad: Math.max(
        10,
        Math.min(80, Number(config.cinta_velocidad) || 28)
      ),
      actualizado_en: new Date().toISOString(),
    });

    setGuardandoConfig(false);
    if (errCfg) {
      setError(`No se pudo guardar la configuración: ${errCfg.message}`);
      return;
    }
    setMensaje(
      'Texto principal, cinta de contactos y propaganda actualizados en la tienda.'
    );
  }

  const inputClass =
    'w-full rounded-xl border border-[#B89274] bg-white px-3 py-2 text-sm text-[#96644B] outline-none focus:border-[#96644B]';

  const listaPedidosMostrados =
    filtroPedidos === 'PENDIENTE_PAGO' ? pedidosPendientes : pedidosPagados;

  function renderEditorTonos(esEdicion: boolean, lista: TonoBorrador[]) {
    const fotoPrincipal = esEdicion
      ? previewImagenEdit ?? formEdit.imagen_url
      : previewImagen;

    return (
      <div className="space-y-3 rounded-2xl border border-[#D5BEA5] bg-[#F5EFE8] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Tonos y stock por tono</p>
            <p className="text-[11px] opacity-75">
              Cada tono se muestra como un círculo en la tienda con su propio stock y foto
              opcional. Puedes elegir el color con la lupa directamente sobre la foto.
            </p>
          </div>
          <button
            type="button"
            onClick={() => agregarFilaTono(esEdicion)}
            className="rounded-full bg-[#96644B] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#B89274]"
          >
            + Agregar tono
          </button>
        </div>

        {lista.length === 0 ? (
          <p className="text-xs opacity-75">
            Sin tonos registrados. Se usará el stock principal del producto.
          </p>
        ) : (
          <div className="space-y-3">
            {lista.map((t, idx) => {
              const fotoTono = t.preview ?? t.imagen_url;
              const fotoParaLupa = fotoTono ?? fotoPrincipal;
              const usaFotoPrincipal = !fotoTono && Boolean(fotoPrincipal);

              return (
                <div
                  key={t.localId}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-[#D5BEA5] bg-white p-3 sm:grid-cols-12 sm:items-center"
                >
                  <div className="flex items-center gap-2.5 sm:col-span-2">
                    <input
                      type="color"
                      value={t.color_hex}
                      onChange={(e) =>
                        actualizarFilaTono(esEdicion, t.localId, {
                          color_hex: e.target.value.toUpperCase(),
                        })
                      }
                      title="Color del círculo"
                      className="h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-full border border-[#B89274] bg-transparent p-0"
                    />
                    <div className="leading-tight">
                      <span className="block text-[11px] font-medium opacity-75">
                        #{idx + 1}
                      </span>
                      <span className="block font-mono text-[10px] opacity-70">
                        {t.color_hex}
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="mb-0.5 block text-[11px] font-medium">
                      Nombre (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Durazno, 01 Claro..."
                      value={t.nombre}
                      onChange={(e) =>
                        actualizarFilaTono(esEdicion, t.localId, {
                          nombre: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[11px] font-medium">
                      Stock tono *
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={t.stock}
                      onChange={(e) =>
                        actualizarFilaTono(esEdicion, t.localId, {
                          stock: e.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <SelectorFotoDispositivo
                      compacto
                      label="Foto del tono (opcional)"
                      urlActual={fotoTono}
                      onSeleccionar={(file) =>
                        seleccionarFotoTono(esEdicion, t.localId, file)
                      }
                      onLimpiar={() => limpiarFotoTono(esEdicion, t.localId)}
                    />
                  </div>

                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => eliminarFilaTono(esEdicion, t)}
                      title="Quitar tono"
                      className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                    >
                      ✕
                    </button>
                  </div>

                  {fotoParaLupa && (
                    <div className="sm:col-span-12">
                      {usaFotoPrincipal && (
                        <p className="mb-1 text-[11px] text-[#B28284]">
                          Tomando referencia de la foto principal del producto (si subes una
                          foto propia del tono, la lupa usará esa).
                        </p>
                      )}
                      <SelectorColorFoto
                        imagenUrl={fotoParaLupa}
                        colorActual={t.color_hex}
                        onElegirColor={(hex) =>
                          actualizarFilaTono(esEdicion, t.localId, {
                            color_hex: hex,
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
            <p className="text-right text-xs font-medium">
              Stock total sumado entre tonos:{' '}
              <strong>
                {esEdicion ? stockTotalTonosEdit : stockTotalTonosNuevos} und.
              </strong>
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5BEA5] pb-4">
        <div>
          <h1 className="font-serif text-3xl">AIMARA · Panel de Administración</h1>
          <p className="text-xs opacity-75">Sesión activa: {adminEmail}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-[#96644B] px-4 py-2 hover:bg-[#EAE0D5]"
          >
            Ver Tienda
          </a>
          <button
            type="button"
            onClick={async () => {
              await sb.auth.signOut();
              window.location.href = '/admin/login';
            }}
            className="rounded-full bg-[#96644B] px-4 py-2 text-white hover:bg-[#B89274]"
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2 rounded-2xl bg-[#EAE0D5] p-2">
        <button
          type="button"
          onClick={() => {
            limpiarAvisos();
            setPestana('pedidos');
          }}
          className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
            pestana === 'pedidos'
              ? 'bg-[#96644B] text-white shadow-xs'
              : 'text-[#96644B] hover:bg-white/60'
          }`}
        >
          Pedidos ({pedidosPendientes.length} pendientes)
        </button>

        <button
          type="button"
          onClick={() => {
            limpiarAvisos();
            setPestana('productos');
          }}
          className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
            pestana === 'productos'
              ? 'bg-[#96644B] text-white shadow-xs'
              : 'text-[#96644B] hover:bg-white/60'
          }`}
        >
          Productos, Categorías y Marcas ({productos.length})
        </button>

        <button
          type="button"
          onClick={() => {
            limpiarAvisos();
            setPestana('promociones');
          }}
          className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
            pestana === 'promociones'
              ? 'bg-[#96644B] text-white shadow-xs'
              : 'text-[#96644B] hover:bg-white/60'
          }`}
        >
          Promociones ({productosEnPromo.length} activas)
        </button>

        <button
          type="button"
          onClick={() => {
            limpiarAvisos();
            setPestana('publicidad');
          }}
          className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
            pestana === 'publicidad'
              ? 'bg-[#96644B] text-white shadow-xs'
              : 'text-[#96644B] hover:bg-white/60'
          }`}
        >
          Portada y Publicidad
        </button>
      </nav>

      {error && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {mensaje && (
        <div className="rounded-2xl border border-green-300 bg-green-50 p-3 text-sm font-medium text-green-900">
          {mensaje}
        </div>
      )}

      {/* ==================== PESTAÑA 1: PEDIDOS ==================== */}
      {pestana === 'pedidos' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl">Gestión de Pedidos</h2>
              <p className="text-xs opacity-80">
                Responde por WhatsApp al cliente, confirma los pagos recibidos o elimina
                pedidos
              </p>
            </div>

            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setFiltroPedidos('PENDIENTE_PAGO')}
                className={`rounded-full px-4 py-2 font-medium ${
                  filtroPedidos === 'PENDIENTE_PAGO'
                    ? 'bg-[#96644B] text-white'
                    : 'border border-[#96644B] bg-white text-[#96644B]'
                }`}
              >
                Pendientes de pago ({pedidosPendientes.length})
              </button>
              <button
                type="button"
                onClick={() => setFiltroPedidos('PAGADO')}
                className={`rounded-full px-4 py-2 font-medium ${
                  filtroPedidos === 'PAGADO'
                    ? 'bg-[#96644B] text-white'
                    : 'border border-[#96644B] bg-white text-[#96644B]'
                }`}
              >
                Confirmados / Historial ({pedidosPagados.length})
              </button>
            </div>
          </div>

          {listaPedidosMostrados.length === 0 ? (
            <div className="rounded-2xl bg-[#EAE0D5] p-6 text-sm">
              {filtroPedidos === 'PENDIENTE_PAGO'
                ? 'No hay pedidos pendientes de pago en este momento.'
                : 'Aún no hay pedidos confirmados en el historial.'}
            </div>
          ) : (
            <div className="space-y-4">
              {listaPedidosMostrados.map((p) => (
                <article key={p.numero_orden} className="rounded-2xl bg-[#EAE0D5] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-base">{p.numero_orden}</strong>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          p.estado_pago === 'PENDIENTE_PAGO'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-green-100 text-green-900'
                        }`}
                      >
                        {p.estado_pago}
                      </span>
                      {p.metodo_pago && (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#96644B]">
                          Pago: {p.metodo_pago}
                        </span>
                      )}
                    </div>
                    <strong className="text-base">{cop(Number(p.total))}</strong>
                  </div>

                  <p className="mt-2 text-sm">
                    <strong>Cliente:</strong> {p.customers?.nombre_completo} · CC{' '}
                    {p.customers?.cedula} · Cel: {p.customers?.telefono}
                  </p>
                  <p className="text-sm">
                    <strong>Envío:</strong> {p.customers?.direccion},{' '}
                    {p.customers?.ciudad}, {p.customers?.departamento} ·{' '}
                    {p.customers?.email}
                  </p>

                  <ul className="mt-3 space-y-1 rounded-xl bg-[#F5EFE8] p-3 text-sm">
                    {p.order_items.map((i, idx) => (
                      <li
                        key={`${i.sku_referencia}-${i.tono_nombre ?? 'base'}-${idx}`}
                      >
                        {i.cantidad} x {i.nombre_producto}
                        {i.tono_nombre ? ` — Tono: ${i.tono_nombre}` : ''} (Ref.{' '}
                        {i.sku_referencia})
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    {p.estado_pago === 'PENDIENTE_PAGO' ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <ConfirmarPago
                          numero={p.numero_orden}
                          onConfirmado={(metodoFinal) => {
                            setListaPedidos((prev) =>
                              prev.map((item) =>
                                item.numero_orden === p.numero_orden
                                  ? {
                                      ...item,
                                      estado_pago: 'PAGADO',
                                      metodo_pago: metodoFinal,
                                    }
                                  : item
                              )
                            );
                            setMensaje(
                              `Pago confirmado para ${p.numero_orden} (${metodoFinal}).`
                            );
                          }}
                        />

                        {p.customers?.telefono && (
                          <a
                            href={construirUrlWhatsappPedido(p)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-full bg-[#25D366] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1ebe5d]"
                          >
                            Responder por WhatsApp
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs opacity-75">
                        Pedido confirmado y descontado de inventario
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={eliminandoPedido === p.numero_orden}
                      onClick={() => borrarPedidoCompleto(p.numero_orden)}
                      className="rounded-full border border-red-300 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                    >
                      {eliminandoPedido === p.numero_orden
                        ? 'Borrando...'
                        : 'Borrar pedido'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== PESTAÑA 2: PRODUCTOS, CATEGORÍAS Y MARCAS ==================== */}
      {pestana === 'productos' && (
        <section className="space-y-8">
          {/* Bloque 1: Categorías con imagen, grupo y orden */}
          <div className="space-y-4 rounded-3xl bg-[#EAE0D5] p-6">
            <div>
              <h2 className="font-serif text-2xl">
                1. Categorías con Imagen (Carrusel Animado)
              </h2>
              <p className="mt-1 text-xs opacity-80">
                Sube una foto desde tu dispositivo para cada categoría (Bases, Gloss,
                Paletas, etc.) y asígnala a su línea (Makeup, Skincare o Beauty).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categoriasInfo.map((cat) => {
                const conteo = productos.filter(
                  (p) => p.categoria === cat.nombre
                ).length;
                const enEdicion = editandoCatNombre === cat.nombre;

                return (
                  <div
                    key={cat.nombre}
                    className={`flex items-center justify-between gap-2 rounded-2xl border bg-white p-3 ${
                      enEdicion
                        ? 'border-[#96644B] ring-1 ring-[#96644B]/30'
                        : 'border-[#D5BEA5]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {cat.imagen_url ? (
                        <img
                          src={cat.imagen_url}
                          alt={cat.nombre}
                          className="h-11 w-11 shrink-0 rounded-full border border-[#D5BEA5] object-cover object-center"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-dashed border-[#B89274] bg-[#F5EFE8] font-serif text-xs text-[#96644B]">
                          {cat.nombre.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{cat.nombre}</p>
                        <p className="text-[11px] opacity-70">
                          {cat.grupo || 'Makeup'} · Orden {cat.orden} · {conteo} prod.
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => abrirEdicionCategoria(cat)}
                        className="rounded-full border border-[#96644B] bg-[#F5EFE8] px-2.5 py-1 text-[11px] font-medium text-[#96644B] hover:bg-[#96644B] hover:text-white"
                      >
                        {enEdicion ? 'Cerrar' : 'Foto'}
                      </button>
                      <button
                        type="button"
                        disabled={eliminandoCategoria === cat.nombre}
                        onClick={() => eliminarCategoria(cat.nombre)}
                        title={`Eliminar categoría ${cat.nombre}`}
                        className="rounded-full px-1.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-40"
                      >
                        {eliminandoCategoria === cat.nombre ? '...' : '✕'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {editandoCatNombre && (
              <div className="space-y-3 rounded-2xl border border-[#96644B]/40 bg-[#F5EFE8] p-4">
                <h3 className="font-serif text-lg">
                  Editar categoría: {editandoCatNombre}
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Línea / Grupo
                    </label>
                    <input
                      list="lista-grupos-cat"
                      value={editGrupoCat}
                      onChange={(e) => setEditGrupoCat(e.target.value)}
                      className={inputClass}
                      placeholder="Makeup, Skincare o Beauty"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Orden en el carrusel
                    </label>
                    <input
                      type="number"
                      value={editOrdenCat}
                      onChange={(e) => setEditOrdenCat(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <SelectorFotoDispositivo
                      label={`Foto circular para "${editandoCatNombre}"`}
                      urlActual={previewFotoEditCat ?? editImagenUrlCat}
                      onSeleccionar={seleccionarFotoEditCat}
                      onLimpiar={limpiarFotoEditCat}
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={guardandoCatEdit}
                    onClick={guardarEdicionCategoria}
                    className="rounded-full bg-[#96644B] px-5 py-2 text-xs font-medium text-white hover:bg-[#B89274] disabled:opacity-50"
                  >
                    {guardandoCatEdit ? 'Guardando...' : 'Guardar categoría'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditandoCatNombre(null)}
                    className="rounded-full border border-[#96644B] px-5 py-2 text-xs font-medium text-[#96644B]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <datalist id="lista-grupos-cat">
              {GRUPOS_SUGERIDOS.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>

            <div className="space-y-3 rounded-2xl bg-[#F5EFE8] p-4">
              <p className="text-sm font-semibold">Agregar nueva categoría</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Nombre</label>
                  <input
                    placeholder="Ej: Delineadores, Sérums..."
                    value={nuevaCategoria}
                    onChange={(e) => setNuevaCategoria(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Línea / Grupo
                  </label>
                  <input
                    list="lista-grupos-cat"
                    value={nuevoGrupoCat}
                    onChange={(e) => setNuevoGrupoCat(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Orden</label>
                  <input
                    type="number"
                    value={nuevoOrdenCat}
                    onChange={(e) => setNuevoOrdenCat(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-3">
                  <SelectorFotoDispositivo
                    compacto
                    label="Foto de la nueva categoría (opcional)"
                    urlActual={previewFotoNuevaCat}
                    onSeleccionar={seleccionarFotoNuevaCat}
                    onLimpiar={limpiarFotoNuevaCat}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={creandoCat || !nuevaCategoria.trim()}
                onClick={crearCategoria}
                className="rounded-full bg-[#96644B] px-5 py-2 text-xs font-medium text-white hover:bg-[#B89274] disabled:opacity-50"
              >
                {creandoCat ? 'Creando...' : 'Agregar categoría'}
              </button>
            </div>
          </div>

          {/* Bloque 2: Marcas opcionales */}
          <div className="rounded-3xl bg-[#EAE0D5] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl">
                  2. Marcas de Productos (Opcional)
                </h2>
                <p className="mt-1 text-xs opacity-80">
                  Activa esta opción si manejas varias marcas; si manejas una sola marca
                  puedes mantenerla desactivada.
                </p>
              </div>

              <button
                type="button"
                disabled={guardandoModoMarcas}
                onClick={alternarModoMarcas}
                className={`rounded-full px-5 py-2 text-xs font-semibold transition ${
                  config.marcas_activas
                    ? 'bg-[#96644B] text-white hover:bg-[#B89274]'
                    : 'border border-[#96644B] bg-white text-[#96644B] hover:bg-[#F5EFE8]'
                }`}
              >
                {guardandoModoMarcas
                  ? 'Actualizando...'
                  : config.marcas_activas
                  ? 'Marcas VISIBLES en tienda (Clic para ocultar)'
                  : 'Marcas OCULTAS en tienda (Clic para activar)'}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {marcas.length === 0 ? (
                <span className="text-xs opacity-75">
                  Aún no has agregado marcas.
                </span>
              ) : (
                marcas.map((m) => {
                  const conteo = productos.filter((p) => p.marca === m).length;
                  return (
                    <span
                      key={m}
                      className="inline-flex items-center gap-2 rounded-full border border-[#B89274] bg-white px-3.5 py-1.5 text-xs font-medium text-[#96644B]"
                    >
                      <span>{m}</span>
                      <span className="text-[11px] opacity-65">({conteo})</span>
                      <button
                        type="button"
                        disabled={eliminandoMarca === m}
                        onClick={() => eliminarMarca(m)}
                        title={`Eliminar marca ${m}`}
                        className="ml-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-40"
                      >
                        {eliminandoMarca === m ? '...' : '✕'}
                      </button>
                    </span>
                  );
                })
              )}
            </div>

            <div className="mt-4 flex max-w-md gap-2">
              <input
                placeholder="Nueva marca (ej: Trendy, Atenea, Ruby Rose...)"
                value={nuevaMarca}
                onChange={(e) => setNuevaMarca(e.target.value)}
                className={inputClass}
              />
              <button
                type="button"
                onClick={crearMarca}
                className="rounded-xl bg-[#96644B] px-5 text-xs font-medium text-white hover:bg-[#B89274]"
              >
                Agregar
              </button>
            </div>
          </div>

          {/* Bloque 3: Agregar producto */}
          <div className="rounded-3xl bg-[#EAE0D5] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-2xl">3. Agregar Nuevo Producto</h2>
              <span className="rounded-full bg-white px-3.5 py-1 text-xs font-semibold">
                Referencia automática: {skuAutomatico}
              </span>
            </div>

            <form
              onSubmit={crearProducto}
              className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div>
                <label className="mb-1 block text-xs font-medium">Categoría *</label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className={inputClass}
                >
                  {categorias.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  Marca (opcional)
                </label>
                <select
                  value={marcaProducto}
                  onChange={(e) => setMarcaProducto(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Sin marca asignada</option>
                  {marcas.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  Referencia / SKU (Única automática)
                </label>
                <input
                  readOnly
                  value={skuAutomatico}
                  className={`${inputClass} cursor-not-allowed bg-[#F5EFE8] font-semibold`}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  Nombre del producto *
                </label>
                <input
                  required
                  placeholder="Ej: Rubor Líquido Peach Glow"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  Precio normal (COP) *
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  placeholder="Ej: 65000"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  {usaTonosNuevo && tonosNuevos.length > 0
                    ? 'Stock total (calculado por tonos)'
                    : 'Stock inicial (unidades) *'}
                </label>
                <input
                  required={!usaTonosNuevo}
                  readOnly={usaTonosNuevo && tonosNuevos.length > 0}
                  type="number"
                  min={0}
                  value={
                    usaTonosNuevo && tonosNuevos.length > 0
                      ? String(stockTotalTonosNuevos)
                      : stock
                  }
                  onChange={(e) => setStock(e.target.value)}
                  className={`${inputClass} ${
                    usaTonosNuevo && tonosNuevos.length > 0
                      ? 'cursor-not-allowed bg-[#F5EFE8] font-semibold'
                      : ''
                  }`}
                />
              </div>

              <div className="sm:col-span-2">
                <SelectorFotoDispositivo
                  label="Foto principal del producto (desde tu dispositivo)"
                  urlActual={previewImagen}
                  onSeleccionar={seleccionarFotoPrincipalNuevo}
                  onLimpiar={limpiarFotoPrincipalNuevo}
                />
              </div>

              <div className="space-y-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={usaTonosNuevo}
                    onChange={(e) => {
                      const marcado = e.target.checked;
                      setUsaTonosNuevo(marcado);
                      if (marcado && tonosNuevos.length === 0) {
                        agregarFilaTono(false);
                      }
                    }}
                  />
                  Este producto maneja tonos o colores (con stock independiente por tono)
                </label>

                {usaTonosNuevo && renderEditorTonos(false, tonosNuevos)}
              </div>

              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={esPromocion}
                    onChange={(e) => setEsPromocion(e.target.checked)}
                  />
                  Publicar de una vez con precio de promoción y etiqueta animada
                </label>
                {esPromocion && (
                  <input
                    required
                    type="number"
                    min={1}
                    placeholder="Precio de oferta (menor al precio normal)"
                    value={precioPromocion}
                    onChange={(e) => setPrecioPromocion(e.target.value)}
                    className={`${inputClass} mt-2`}
                  />
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">
                  Descripción (opcional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Detalles del producto..."
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={guardandoProducto}
                  className="rounded-full bg-[#96644B] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#B89274] disabled:opacity-50"
                >
                  {guardandoProducto
                    ? 'Subiendo foto y guardando...'
                    : `Guardar producto (${skuAutomatico})`}
                </button>
              </div>
            </form>
          </div>

          {/* Bloque 4: Inventario actual */}
          <div className="space-y-3">
            <h2 className="font-serif text-2xl">
              4. Catálogo Actual — Editar o Borrar ({productos.length})
            </h2>
            {cargando ? (
              <p className="text-sm">Cargando productos...</p>
            ) : productos.length === 0 ? (
              <p className="rounded-2xl bg-[#EAE0D5] p-6 text-sm">
                Aún no has creado productos.
              </p>
            ) : (
              productos.map((p) => {
                const tonosP = tonosPorProducto[p.id] ?? [];
                return (
                  <article key={p.id} className="space-y-3 rounded-2xl bg-[#EAE0D5] p-4">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-3">
                        {p.imagen_url && (
                          <img
                            src={p.imagen_url}
                            alt={p.nombre}
                            className="h-14 w-14 rounded-xl object-cover object-center"
                          />
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <strong>{p.nombre}</strong>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold">
                              {p.sku_referencia}
                            </span>
                            <span className="text-xs opacity-75">· {p.categoria}</span>
                            {p.marca && (
                              <span className="rounded-full bg-[#F5EFE8] px-2.5 py-0.5 text-xs font-semibold text-[#96644B]">
                                Marca: {p.marca}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm">
                            Precio: {cop(p.precio)}
                            {p.es_promocion && p.precio_promocion
                              ? ` → Promo: ${cop(p.precio_promocion)}`
                              : ''}
                            {' · '}Stock: {p.stock} und.
                          </p>

                          {tonosP.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              {tonosP.map((t) => (
                                <span
                                  key={t.id}
                                  className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px]"
                                >
                                  <span
                                    className="h-3 w-3 rounded-full border border-[#D5BEA5]"
                                    style={{ backgroundColor: t.color_hex }}
                                  />
                                  <span>{t.nombre || 'Tono'}</span>
                                  <strong className={t.stock <= 0 ? 'text-red-700' : ''}>
                                    ({t.stock <= 0 ? 'Agotado' : t.stock})
                                  </strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => abrirEdicion(p)}
                          className="rounded-full border border-[#96644B] bg-white px-3.5 py-1.5 font-medium text-[#96644B] hover:bg-[#F5EFE8]"
                        >
                          {editandoId === p.id ? 'Cerrar edición' : 'Editar'}
                        </button>

                        <button
                          type="button"
                          onClick={() => alternarVisibilidad(p)}
                          className={`rounded-full px-3.5 py-1.5 font-medium text-white ${
                            p.activo ? 'bg-[#96644B]' : 'bg-gray-500'
                          }`}
                        >
                          {p.activo ? 'Visible' : 'Oculto'}
                        </button>

                        <button
                          type="button"
                          disabled={eliminandoId === p.id}
                          onClick={() => borrarProducto(p)}
                          className="rounded-full border border-red-300 bg-red-50 px-3.5 py-1.5 font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          {eliminandoId === p.id ? 'Borrando...' : 'Borrar'}
                        </button>
                      </div>
                    </div>

                    {editandoId === p.id && (
                      <div className="grid grid-cols-1 gap-3 rounded-2xl bg-[#F5EFE8] p-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium">
                            Nombre
                          </label>
                          <input
                            value={formEdit.nombre}
                            onChange={(e) =>
                              setFormEdit({ ...formEdit, nombre: e.target.value })
                            }
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium">
                            Categoría
                          </label>
                          <select
                            value={formEdit.categoria}
                            onChange={(e) =>
                              setFormEdit({ ...formEdit, categoria: e.target.value })
                            }
                            className={inputClass}
                          >
                            {categorias.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium">
                            Marca (opcional)
                          </label>
                          <select
                            value={formEdit.marca}
                            onChange={(e) =>
                              setFormEdit({ ...formEdit, marca: e.target.value })
                            }
                            className={inputClass}
                          >
                            <option value="">Sin marca asignada</option>
                            {marcas.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium">
                            Precio normal (COP)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={formEdit.precio}
                            onChange={(e) =>
                              setFormEdit({ ...formEdit, precio: e.target.value })
                            }
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium">
                            {tonosEdit.length > 0
                              ? 'Stock total (calculado por tonos)'
                              : 'Stock (unidades)'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            readOnly={tonosEdit.length > 0}
                            value={
                              tonosEdit.length > 0
                                ? String(stockTotalTonosEdit)
                                : formEdit.stock
                            }
                            onChange={(e) =>
                              setFormEdit({ ...formEdit, stock: e.target.value })
                            }
                            className={`${inputClass} ${
                              tonosEdit.length > 0
                                ? 'cursor-not-allowed bg-[#EAE0D5]'
                                : ''
                            }`}
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <SelectorFotoDispositivo
                            label="Foto principal del producto (desde tu dispositivo)"
                            urlActual={previewImagenEdit ?? formEdit.imagen_url}
                            onSeleccionar={seleccionarFotoPrincipalEdit}
                            onLimpiar={limpiarFotoPrincipalEdit}
                          />
                        </div>

                        <div className="sm:col-span-2">
                          {renderEditorTonos(true, tonosEdit)}
                        </div>

                        <div className="sm:col-span-2">
                          <label className="flex items-center gap-2 text-xs font-medium">
                            <input
                              type="checkbox"
                              checked={formEdit.es_promocion}
                              onChange={(e) =>
                                setFormEdit({
                                  ...formEdit,
                                  es_promocion: e.target.checked,
                                })
                              }
                            />
                            Producto en promoción (etiqueta animada)
                          </label>
                          {formEdit.es_promocion && (
                            <input
                              type="number"
                              min={1}
                              placeholder={`Menor a ${formEdit.precio || p.precio}`}
                              value={formEdit.precio_promocion}
                              onChange={(e) =>
                                setFormEdit({
                                  ...formEdit,
                                  precio_promocion: e.target.value,
                                })
                              }
                              className={`${inputClass} mt-2`}
                            />
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-medium">
                            Descripción
                          </label>
                          <textarea
                            rows={2}
                            value={formEdit.descripcion}
                            onChange={(e) =>
                              setFormEdit({
                                ...formEdit,
                                descripcion: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>

                        <div className="flex gap-2 sm:col-span-2">
                          <button
                            type="button"
                            disabled={guardandoEdicion}
                            onClick={() => guardarEdicion(p)}
                            className="rounded-full bg-[#96644B] px-5 py-2 text-xs font-medium text-white hover:bg-[#B89274] disabled:opacity-50"
                          >
                            {guardandoEdicion
                              ? 'Subiendo y guardando...'
                              : 'Guardar cambios'}
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirEdicion(p)}
                            className="rounded-full border border-[#96644B] px-5 py-2 text-xs font-medium text-[#96644B]"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* ==================== PESTAÑA 3: PROMOCIONES POR CATEGORÍA ==================== */}
      {pestana === 'promociones' && (
        <section className="space-y-6">
          <div className="rounded-3xl bg-[#EAE0D5] p-6">
            <div>
              <h2 className="font-serif text-2xl">
                1. Promociones Activas en la Tienda ({productosEnPromo.length})
              </h2>
              <p className="text-xs opacity-80">
                Vista rápida de los productos que actualmente tienen etiqueta animada de
                descuento
              </p>
            </div>

            {productosEnPromo.length === 0 ? (
              <p className="mt-3 rounded-2xl bg-[#F5EFE8] p-4 text-xs">
                No hay promociones activas en este momento. Selecciona una categoría
                abajo para activar una oferta.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {productosEnPromo.map((p) => {
                  const descuento =
                    p.precio > 0 && p.precio_promocion
                      ? Math.round(
                          ((p.precio - p.precio_promocion) / p.precio) * 100
                        )
                      : 0;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#F5EFE8] p-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="animate-promo-badge rounded-full bg-[#96644B] px-2 py-0.5 text-[10px] font-bold text-white">
                            {descuento > 0 ? `-${descuento}%` : 'PROMO'}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium">
                            {p.categoria}
                          </span>
                          <span className="text-[11px] opacity-70">
                            {p.sku_referencia}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold">{p.nombre}</p>
                        <p className="text-xs">
                          <span className="line-through opacity-60">
                            {cop(p.precio)}
                          </span>{' '}
                          <strong>{cop(Number(p.precio_promocion))}</strong>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          limpiarAvisos();
                          setCategoriaPromoSeleccionada(p.categoria);
                          setPromoProdId(p.id);
                          setPromoActiva(true);
                          setPromoValor(
                            p.precio_promocion ? String(p.precio_promocion) : ''
                          );
                        }}
                        className="rounded-full border border-[#96644B] bg-white px-3.5 py-1.5 text-xs font-medium text-[#96644B] hover:bg-[#96644B] hover:text-white"
                      >
                        Editar
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="font-serif text-2xl">
                2. Activar Promoción por Categoría
              </h2>
              <p className="text-xs opacity-80">
                Filtra por categoría para ubicar rápidamente el producto y configurar su
                precio de oferta
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategoriaPromoSeleccionada('Todas')}
                className={`rounded-full px-4 py-2 text-xs font-medium transition ${
                  categoriaPromoSeleccionada === 'Todas'
                    ? 'bg-[#96644B] text-white'
                    : 'border border-[#96644B] bg-white text-[#96644B] hover:bg-[#EAE0D5]'
                }`}
              >
                Todas las categorías ({productos.length})
              </button>

              {categorias.map((cat) => {
                const totalCat = productos.filter((p) => p.categoria === cat).length;
                const promosCat = productos.filter(
                  (p) =>
                    p.categoria === cat &&
                    p.es_promocion &&
                    p.precio_promocion !== null
                ).length;

                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaPromoSeleccionada(cat)}
                    className={`rounded-full px-4 py-2 text-xs font-medium transition ${
                      categoriaPromoSeleccionada === cat
                        ? 'bg-[#96644B] text-white'
                        : 'border border-[#96644B] bg-white text-[#96644B] hover:bg-[#EAE0D5]'
                    }`}
                  >
                    {cat} ({totalCat}
                    {promosCat > 0 ? ` · ${promosCat} en promo` : ''})
                  </button>
                );
              })}
            </div>

            {categoriasParaPromociones.map((catGrupo) => {
              const itemsCat = productos.filter((p) => p.categoria === catGrupo);
              return (
                <div
                  key={catGrupo}
                  className="space-y-3 rounded-3xl bg-[#EAE0D5]/70 p-5"
                >
                  <div className="flex items-center justify-between border-b border-[#D5BEA5] pb-2">
                    <h3 className="font-serif text-xl">{catGrupo}</h3>
                    <span className="text-xs opacity-75">
                      {itemsCat.length}{' '}
                      {itemsCat.length === 1 ? 'producto' : 'productos'}
                    </span>
                  </div>

                  {itemsCat.length === 0 ? (
                    <p className="text-xs opacity-75">
                      No hay productos registrados en esta categoría.
                    </p>
                  ) : (
                    itemsCat.map((p) => (
                      <article
                        key={p.id}
                        className="space-y-3 rounded-2xl bg-[#EAE0D5] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <strong>{p.nombre}</strong>
                              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs">
                                {p.sku_referencia}
                              </span>
                              {p.es_promocion && p.precio_promocion && (
                                <span className="animate-promo-badge rounded-full bg-[#96644B] px-2.5 py-0.5 text-[11px] font-bold text-white">
                                  EN PROMO
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-sm">
                              Normal: {cop(p.precio)}
                              {p.es_promocion && p.precio_promocion
                                ? ` · Oferta actual: ${cop(p.precio_promocion)}`
                                : ' · Sin promoción'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (promoProdId === p.id) {
                                setPromoProdId(null);
                              } else {
                                limpiarAvisos();
                                setPromoProdId(p.id);
                                setPromoActiva(p.es_promocion);
                                setPromoValor(
                                  p.precio_promocion
                                    ? String(p.precio_promocion)
                                    : ''
                                );
                              }
                            }}
                            className="rounded-full bg-[#96644B] px-4 py-2 text-xs font-medium text-white hover:bg-[#B89274]"
                          >
                            {promoProdId === p.id
                              ? 'Cerrar'
                              : p.es_promocion
                              ? 'Editar oferta'
                              : 'Activar oferta'}
                          </button>
                        </div>

                        {promoProdId === p.id && (
                          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#F5EFE8] p-3 text-xs">
                            <label className="flex items-center gap-2 font-medium">
                              <input
                                type="checkbox"
                                checked={promoActiva}
                                onChange={(e) => setPromoActiva(e.target.checked)}
                              />
                              Promoción activa
                            </label>

                            {promoActiva && (
                              <input
                                type="number"
                                min={1}
                                placeholder={`Menor a ${p.precio}`}
                                value={promoValor}
                                onChange={(e) => setPromoValor(e.target.value)}
                                className="w-44 rounded-lg border border-[#B89274] bg-white px-3 py-1.5 text-sm"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => guardarPromocionRapida(p)}
                              className="rounded-full bg-[#96644B] px-4 py-1.5 font-medium text-white hover:bg-[#B89274]"
                            >
                              Guardar oferta
                            </button>
                          </div>
                        )}
                      </article>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== PESTAÑA 4: PORTADA Y PUBLICIDAD ==================== */}
      {pestana === 'publicidad' && (
        <section className="rounded-3xl bg-[#EAE0D5] p-6">
          <h2 className="font-serif text-2xl">
            Textos de Portada, Contactos y Propaganda
          </h2>
          <p className="mt-1 text-xs opacity-80">
            Edita los textos principales que ven tus clientes al abrir la tienda.
          </p>

          <form onSubmit={guardarPublicidad} className="mt-4 space-y-5">
            <div className="space-y-3 rounded-2xl bg-[#F5EFE8] p-4">
              <span className="block text-sm font-semibold">
                1. Texto Principal de Portada (Sección de bienvenida)
              </span>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs">
                    Etiqueta superior pequeña
                  </label>
                  <input
                    value={config.hero_etiqueta}
                    onChange={(e) =>
                      setConfig({ ...config, hero_etiqueta: e.target.value })
                    }
                    placeholder="Ej: Colección Oficial"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs">
                    Texto del botón principal
                  </label>
                  <input
                    value={config.hero_boton_texto}
                    onChange={(e) =>
                      setConfig({ ...config, hero_boton_texto: e.target.value })
                    }
                    placeholder="Ej: Explorar catálogo"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs">
                    Título principal grande
                  </label>
                  <input
                    value={config.hero_titulo}
                    onChange={(e) =>
                      setConfig({ ...config, hero_titulo: e.target.value })
                    }
                    placeholder="Ej: Realza tu belleza natural con fórmulas seleccionadas"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs">
                    Párrafo descriptivo
                  </label>
                  <textarea
                    rows={2}
                    value={config.hero_subtitulo}
                    onChange={(e) =>
                      setConfig({ ...config, hero_subtitulo: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-2xl bg-[#F5EFE8] p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">
                  2. Cinta superior deslizante (Contactos, correo y redes)
                </span>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.cinta_activa}
                    onChange={(e) =>
                      setConfig({ ...config, cinta_activa: e.target.checked })
                    }
                  />
                  Mostrar cinta
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs">Texto del letrero:</label>
                <input
                  value={config.cinta_texto}
                  onChange={(e) =>
                    setConfig({ ...config, cinta_texto: e.target.value })
                  }
                  className={inputClass}
                />
              </div>

              <div className="max-w-xs">
                <label className="mb-1 block text-xs">
                  Velocidad (segundos por vuelta — 28 es moderada):
                </label>
                <input
                  type="number"
                  min={10}
                  max={80}
                  value={config.cinta_velocidad}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      cinta_velocidad: Number(e.target.value),
                    })
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-2xl bg-[#F5EFE8] p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">
                  3. Banner de Propaganda modificable
                </span>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.propaganda_activa}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        propaganda_activa: e.target.checked,
                      })
                    }
                  />
                  Mostrar propaganda
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs">
                    Etiqueta corta (ej. NUEVO / PROMO)
                  </label>
                  <input
                    value={config.propaganda_etiqueta}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        propaganda_etiqueta: e.target.value,
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Título principal</label>
                  <input
                    value={config.propaganda_titulo}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        propaganda_titulo: e.target.value,
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs">
                    Subtítulo o detalle adicional
                  </label>
                  <input
                    value={config.propaganda_subtitulo}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        propaganda_subtitulo: e.target.value,
                      })
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={guardandoConfig}
              className="rounded-full bg-[#96644B] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#B89274] disabled:opacity-50"
            >
              {guardandoConfig ? 'Guardando...' : 'Guardar textos y publicidad'}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
