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
    const [{ data: prods }, { data: cats }] = await Promise.all([
      sb.from('products').select('*').order('creado_en', { ascending: false }),
      sb.from('categories').select('nombre').order('nombre', { ascending: true }),
    ]);
    setProductos((prods as ProductoAdmin[]) ?? []);
    if (cats && cats.length > 0) {
      const lista = cats.map((c: { nombre: string }) => c.nombre);
      setCategorias(lista);
      if (!lista.includes(categoria)) setCategoria(lista[0]);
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
        {/* Navegación Admin */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5BEA5] pb-4">
          <div>
            <h1 className="font-serif text-3xl">AIMARA · Gestión de Productos</h1>
            <p className="text-xs opacity-75">Agrega productos nuevos o actualiza precios y stock</p>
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

        {/* Formulario de nuevo producto */}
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
                Activar precio de promoción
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

            {error && <p className="text-sm text-red-700 sm:col-span-2">{error}</p>}
            {mensaje && <p className="text-sm font-medium text-green-800 sm:col-span-2">{mensaje}</p>}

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

        {/* Listado de inventario */}
        <section className="space-y-3">
          <h2 className="font-serif text-2xl">Inventario actual ({productos.length})</h2>
          {cargando ? (
            <p className="text-sm">Cargando inventario...</p>
          ) : (
            productos.map((p) => (
              <article
                key={p.id}
                className="flex flex-col justify-between gap-4 rounded-2xl bg-[#EAE0D5] p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <strong>{p.nombre}</strong>
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs">
                      {p.sku_referencia}
                    </span>
                    <span className="text-xs opacity-75">· {p.categoria}</span>
                  </div>
                  <p className="mt-1 text-sm">
                    Precio: {cop(p.precio)}
                    {p.es_promocion && p.precio_promocion
                      ? ` (Promo: ${cop(p.precio_promocion)})`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-sm">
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
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}