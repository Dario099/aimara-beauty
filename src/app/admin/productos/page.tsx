'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createBrowserClient } from '@supabase/ssr';

type ProductoAdmin = {
  id: string;
  sku_referencia: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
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
};

const sb = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

export default function AdminProductos() {
  const [autorizado, setAutorizado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [productos, setProductos] = useState<ProductoAdmin[]>([]);
  const [categorias, setCategorias] = useState<string[]>(['Makeup', 'Beauty']);
  const [nuevaCategoria, setNuevaCategoria] = useState('');

  // Estado de banners y letrero publicitario
  const [config, setConfig] = useState<ConfigTienda>({
    cinta_activa: true,
    cinta_texto:
      'WhatsApp: +57 300 000 0000  ·  Correo: aimarabeautysm@gmail.com  ·  Instagram: @aimarabeauty  ·  TikTok: @aimarabeauty',
    cinta_velocidad: 28,
    propaganda_activa: true,
    propaganda_etiqueta: 'OFERTA ESPECIAL',
    propaganda_titulo: 'Envío gratis por compras superiores a $150.000 COP',
    propaganda_subtitulo: 'Aprovecha nuestros descuentos en maquillaje y skincare',
  });
  const [guardandoConfig, setGuardandoConfig] = useState(false);

  // Estado para editar promoción de un producto existente
  const [editandoPromoId, setEditandoPromoId] = useState<string | null>(null);
  const [promoActivaEdit, setPromoActivaEdit] = useState(false);
  const [promoPrecioEdit, setPromoPrecioEdit] = useState('');

  // Formulario nuevo producto
  const [sku, setSku] = useState('');
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState('Makeup');
  const [precio, setPrecio] = useState('');
  const [esPromocion, setEsPromocion] = useState(false);
  const [precioPromocion, setPrecioPromocion] = useState('');
  const [stock, setStock] = useState('10');
  const [imagenUrl, setImagenUrl] = useState('');

  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cargarDatos() {
    setCargando(true);
    const [{ data: prods }, { data: cats }, { data: cfg }] = await Promise.all([
      sb.from('products').select('*').order('creado_en', { ascending: false }),
      sb.from('categories').select('nombre').order('nombre', { ascending: true }),
      sb.from('configuracion_tienda').select('*').eq('id', 1).maybeSingle(),
    ]);

    setProductos((prods as ProductoAdmin[]) ?? []);
    if (cats && cats.length > 0) {
      const lista = cats.map((c: { nombre: string }) => c.nombre);
      setCategorias(lista);
      if (!lista.includes(categoria)) setCategoria(lista[0]);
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
      });
    }
    setCargando(false);
  }

  useEffect(() => {
    async function verificarSesion() {
      const {
        data: { user },
      } = await sb.auth.getUser();
      if (!user) {
        window.location.href = '/admin/login';
        return;
      }
      const { data: admin } = await sb
        .from('admin_users')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!admin) {
        window.location.href = '/admin/login';
        return;
      }
      setAutorizado(true);
      await cargarDatos();
    }
    verificarSesion();
  }, []);

  async function guardarPublicidad(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMensaje(null);
    setGuardandoConfig(true);

    const { error: errCfg } = await sb.from('configuracion_tienda').upsert({
      id: 1,
      ...config,
      cinta_velocidad: Math.max(10, Math.min(80, Number(config.cinta_velocidad) || 28)),
      actualizado_en: new Date().toISOString(),
    });

    setGuardandoConfig(false);
    if (errCfg) {
      setError(`No se pudo guardar la publicidad: ${errCfg.message}`);
      return;
    }
    setMensaje('Cinta de contactos y propaganda actualizadas en la tienda.');
  }

  async function crearCategoria() {
    const limpia = nuevaCategoria.trim();
    if (!limpia) return;
    setError(null);
    const { error: errCat } = await sb.from('categories').insert({ nombre: limpia });
    if (errCat) {
      setError(`No se pudo crear la categoría: ${errCat.message}`);
      return;
    }
    setNuevaCategoria('');
    setCategoria(limpia);
    await cargarDatos();
  }

  async function crearProducto(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMensaje(null);

    const precioNum = Number(precio);
    const promoNum = esPromocion ? Number(precioPromocion) : null;
    const stockNum = Number(stock);

    if (esPromocion && (!promoNum || promoNum >= precioNum)) {
      setError('El precio de promoción debe ser menor al precio normal.');
      return;
    }

    setGuardando(true);
    const { error: errInsert } = await sb.from('products').insert({
      sku_referencia: sku.trim().toUpperCase(),
      nombre: nombre.trim(),
      descripcion: descripcion.trim() || null,
      categoria,
      precio: precioNum,
      precio_promocion: promoNum,
      es_promocion: esPromocion,
      stock: stockNum,
      imagen_url: imagenUrl.trim() || null,
      activo: true,
    });
    setGuardando(false);

    if (errInsert) {
      setError(`Error al guardar: ${errInsert.message}`);
      return;
    }

    setSku('');
    setNombre('');
    setDescripcion('');
    setPrecio('');
    setEsPromocion(false);
    setPrecioPromocion('');
    setStock('10');
    setImagenUrl('');
    setMensaje('Producto creado correctamente y visible en la tienda.');
    await cargarDatos();
  }

  async function guardarPromocionProducto(prod: ProductoAdmin) {
    setError(null);
    setMensaje(null);
    const promoNum = promoActivaEdit ? Number(promoPrecioEdit) : null;

    if (promoActivaEdit && (!promoNum || promoNum <= 0 || promoNum >= prod.precio)) {
      setError('El precio de promoción debe ser mayor a 0 y menor al precio normal.');
      return;
    }

    const { error: errUpd } = await sb
      .from('products')
      .update({
        es_promocion: promoActivaEdit,
        precio_promocion: promoNum,
        actualizado_en: new Date().toISOString(),
      })
      .eq('id', prod.id);

    if (errUpd) {
      setError(`No se pudo actualizar la promoción: ${errUpd.message}`);
      return;
    }

    setEditandoPromoId(null);
    setMensaje(`Promoción actualizada para ${prod.nombre}.`);
    await cargarDatos();
  }

  async function actualizarCampo(
    id: string,
    cambios: Partial<Pick<ProductoAdmin, 'stock' | 'precio' | 'activo'>>
  ) {
    setError(null);
    const { error: errUpd } = await sb
      .from('products')
      .update({ ...cambios, actualizado_en: new Date().toISOString() })
      .eq('id', id);

    if (errUpd) {
      setError(`No se pudo actualizar: ${errUpd.message}`);
      return;
    }
    await cargarDatos();
  }

  if (!autorizado) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5EFE8] font-sans text-sm text-[#96644B]">
        Verificando permisos de administrador...
      </main>
    );
  }

  const inputClass =
    'w-full rounded-xl border border-[#B89274] bg-white px-3 py-2 text-sm text-[#96644B] outline-none focus:border-[#96644B]';

  return (
    <main className="min-h-screen bg-[#F5EFE8] p-6 font-sans text-[#96644B]">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5BEA5] pb-4">
          <div>
            <h1 className="font-serif text-3xl">AIMARA · Gestión de Tienda</h1>
            <p className="text-xs opacity-75">
              Administra letreros publicitarios, promociones, precios y stock
            </p>
          </div>
          <nav className="flex flex-wrap gap-2 text-sm">
            <a
              href="/admin/pedidos"
              className="rounded-full border border-[#96644B] px-4 py-2 hover:bg-[#EAE0D5]"
            >
              Ver Pedidos
            </a>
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
          </nav>
        </header>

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

        {/* SECCIÓN 1: Letrero deslizante y Propaganda modificables */}
        <section className="rounded-3xl bg-[#EAE0D5] p-6">
          <h2 className="font-serif text-2xl">Letrero de Contactos y Propaganda</h2>
          <p className="mt-1 text-xs opacity-80">
            Todo lo que edites aquí se actualiza al instante en la página principal de la tienda.
          </p>

          <form onSubmit={guardarPublicidad} className="mt-4 space-y-5">
            {/* Cinta deslizante hacia la izquierda */}
            <div className="rounded-2xl bg-[#F5EFE8] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">
                  1. Cinta deslizante superior (Contactos, correo y redes)
                </span>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.cinta_activa}
                    onChange={(e) => setConfig({ ...config, cinta_activa: e.target.checked })}
                  />
                  Mostrar cinta
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs">
                  Texto del letrero (se desplazará hacia la izquierda):
                </label>
                <input
                  value={config.cinta_texto}
                  onChange={(e) => setConfig({ ...config, cinta_texto: e.target.value })}
                  placeholder="WhatsApp: +57... · Correo: ... · Instagram: @..."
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
                    setConfig({ ...config, cinta_velocidad: Number(e.target.value) })
                  }
                  className={inputClass}
                />
              </div>
            </div>

            {/* Propaganda adicional modificable */}
            <div className="rounded-2xl bg-[#F5EFE8] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">
                  2. Banner de Propaganda adicional (Modificable)
                </span>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={config.propaganda_activa}
                    onChange={(e) =>
                      setConfig({ ...config, propaganda_activa: e.target.checked })
                    }
                  />
                  Mostrar propaganda
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs">Etiqueta corta (ej. NUEVO / PROMO)</label>
                  <input
                    value={config.propaganda_etiqueta}
                    onChange={(e) =>
                      setConfig({ ...config, propaganda_etiqueta: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs">Título principal del anuncio</label>
                  <input
                    value={config.propaganda_titulo}
                    onChange={(e) =>
                      setConfig({ ...config, propaganda_titulo: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs">Subtítulo o mensaje secundario</label>
                  <input
                    value={config.propaganda_subtitulo}
                    onChange={(e) =>
                      setConfig({ ...config, propaganda_subtitulo: e.target.value })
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
              {guardandoConfig ? 'Guardando cambios...' : 'Guardar publicidad y contactos'}
            </button>
          </form>
        </section>

        {/* SECCIÓN 2: Agregar nuevo producto */}
        <section className="rounded-3xl bg-[#EAE0D5] p-6">
          <h2 className="font-serif text-2xl">Agregar nuevo producto</h2>

          <form onSubmit={crearProducto} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Referencia / SKU *</label>
              <input
                required
                placeholder="Ej: MK-004"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Nombre del producto *</label>
              <input
                required
                placeholder="Ej: Rubor Líquido Peach Glow"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={inputClass}
              />
            </div>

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
              <label className="mb-1 block text-xs font-medium">O crear categoría nueva</label>
              <div className="flex gap-2">
                <input
                  placeholder="Ej: Skincare"
                  value={nuevaCategoria}
                  onChange={(e) => setNuevaCategoria(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={crearCategoria}
                  className="rounded-xl bg-[#96644B] px-4 text-xs text-white hover:bg-[#B89274]"
                >
                  Crear
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Precio normal (COP) *</label>
              <input
                required
                type="number"
                min={0}
                placeholder="Ej: 65000"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Stock inicial (unidades) *</label>
              <input
                required
                type="number"
                min={0}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={esPromocion}
                  onChange={(e) => setEsPromocion(e.target.checked)}
                />
                Activar precio de promoción con animación
              </label>
              {esPromocion && (
                <input
                  required
                  type="number"
                  min={0}
                  placeholder="Precio con descuento (menor al normal)"
                  value={precioPromocion}
                  onChange={(e) => setPrecioPromocion(e.target.value)}
                  className={`${inputClass} mt-2`}
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">URL de imagen (opcional)</label>
              <input
                type="url"
                placeholder="https://..."
                value={imagenUrl}
                onChange={(e) => setImagenUrl(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Descripción (opcional)</label>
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
                disabled={guardando}
                className="rounded-full bg-[#96644B] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#B89274] disabled:opacity-50"
              >
                {guardando ? 'Guardando producto...' : 'Guardar producto'}
              </button>
            </div>
          </form>
        </section>

        {/* SECCIÓN 3: Inventario actual y promociones */}
        <section className="space-y-3">
          <h2 className="font-serif text-2xl">Inventario y Promociones ({productos.length})</h2>
          {cargando ? (
            <p className="text-sm">Cargando inventario...</p>
          ) : (
            productos.map((p) => (
              <article key={p.id} className="rounded-2xl bg-[#EAE0D5] p-4 space-y-3">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{p.nombre}</strong>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs">
                        {p.sku_referencia}
                      </span>
                      <span className="text-xs opacity-75">· {p.categoria}</span>
                      {p.es_promocion && p.precio_promocion && (
                        <span className="animate-promo-badge rounded-full bg-[#96644B] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          EN PROMO
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm">
                      Precio: {cop(p.precio)}
                      {p.es_promocion && p.precio_promocion
                        ? ` → Promo: ${cop(p.precio_promocion)}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        if (editandoPromoId === p.id) {
                          setEditandoPromoId(null);
                        } else {
                          setEditandoPromoId(p.id);
                          setPromoActivaEdit(p.es_promocion);
                          setPromoPrecioEdit(
                            p.precio_promocion ? String(p.precio_promocion) : ''
                          );
                        }
                      }}
                      className="rounded-full border border-[#96644B] px-3 py-1 text-xs font-medium hover:bg-white"
                    >
                      {p.es_promocion ? 'Editar Promo' : '+ Poner Promo'}
                    </button>

                    <label className="flex items-center gap-1 text-xs">
                      Stock:
                      <input
                        type="number"
                        min={0}
                        defaultValue={p.stock}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isNaN(val) && val !== p.stock) {
                            actualizarCampo(p.id, { stock: val });
                          }
                        }}
                        className="w-20 rounded-lg border border-[#B89274] bg-white px-2 py-1 text-sm"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => actualizarCampo(p.id, { activo: !p.activo })}
                      className={`rounded-full px-3 py-1 text-xs text-white ${
                        p.activo ? 'bg-[#96644B]' : 'bg-gray-500'
                      }`}
                    >
                      {p.activo ? 'Visible' : 'Oculto'}
                    </button>
                  </div>
                </div>

                {/* Subpanel desplegable para configurar la promoción del producto */}
                {editandoPromoId === p.id && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#F5EFE8] p-3 text-xs">
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={promoActivaEdit}
                        onChange={(e) => setPromoActivaEdit(e.target.checked)}
                      />
                      Activar promoción
                    </label>

                    {promoActivaEdit && (
                      <input
                        type="number"
                        min={1}
                        placeholder={`Menor a ${p.precio}`}
                        value={promoPrecioEdit}
                        onChange={(e) => setPromoPrecioEdit(e.target.value)}
                        className="w-40 rounded-lg border border-[#B89274] bg-white px-2.5 py-1.5 text-sm"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => guardarPromocionProducto(p)}
                      className="rounded-full bg-[#96644B] px-4 py-1.5 font-medium text-white hover:bg-[#B89274]"
                    >
                      Aplicar
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}