-- =====================================================================
-- AIMARA BEAUTY · schema.sql (PostgreSQL / Supabase)
-- Pegar completo en Supabase → SQL Editor → Run.
-- =====================================================================

-- ---------- CATEGORÍAS (escalables desde /admin) ----------
create table categories (
  nombre     text primary key,
  creado_en  timestamptz not null default now()
);
insert into categories (nombre) values ('Makeup'), ('Beauty');

-- ---------- PRODUCTOS ----------
create table products (
  id                uuid primary key default gen_random_uuid(),
  sku_referencia    text not null unique,
  nombre            text not null,
  descripcion       text,
  categoria         text not null references categories(nombre) on update cascade,
  precio            numeric(12,0) not null check (precio >= 0),          -- COP sin decimales
  precio_promocion  numeric(12,0) check (precio_promocion >= 0),
  es_promocion      boolean not null default false,
  stock             integer not null default 0 check (stock >= 0),       -- PRIVADO: nunca sale al público
  imagen_url        text,
  activo            boolean not null default true,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint promo_valida check (
    not es_promocion or (precio_promocion is not null and precio_promocion < precio)
  )
);
create index products_categoria_idx on products (categoria) where activo;
create index products_activo_idx    on products (activo);

-- Vista pública: solo columnas seguras. El stock exacto NUNCA sale; solo `disponible`.
-- Corre con permisos del dueño (salta RLS de products) pero expone únicamente estas columnas.
create view catalogo_publico as
select id, sku_referencia, nombre, descripcion, categoria, precio,
       case when es_promocion then precio_promocion end as precio_promocion,
       es_promocion, imagen_url, (stock > 0) as disponible
from products
where activo;
grant select on catalogo_publico to anon, authenticated;

-- ---------- ANALÍTICA (una vez por sesión y por día: evita inflar métricas) ----------
create table product_views (
  id           bigint generated always as identity primary key,
  product_id   uuid not null references products(id) on delete cascade,
  session_hash text not null,
  dia          date not null default current_date,
  creado_en    timestamptz not null default now(),
  unique (product_id, session_hash, dia)
);
create index product_views_product_idx on product_views (product_id);

create table page_views (
  id           bigint generated always as identity primary key,
  ruta         text not null,
  session_hash text not null,
  dia          date not null default current_date,
  creado_en    timestamptz not null default now(),
  unique (ruta, session_hash, dia)
);
create index page_views_dia_idx on page_views (dia);

-- ---------- CLIENTES ----------
create table customers (
  id              uuid primary key default gen_random_uuid(),
  cedula          text not null unique check (cedula ~ '^[0-9]{6,10}$'),
  nombre_completo text not null,
  email           text not null,
  telefono        text not null,
  departamento    text not null,
  ciudad          text not null,
  direccion       text not null,
  creado_en       timestamptz not null default now()
);

-- ---------- PEDIDOS ----------
create table orders (
  id                        uuid primary key default gen_random_uuid(),
  numero_orden              text not null unique,                 -- también es la referencia enviada a Wompi
  customer_id               uuid not null references customers(id),
  subtotal                  numeric(12,0) not null,
  envio                     numeric(12,0) not null default 0,
  total                     numeric(12,0) not null check (total > 0),
  metodo_pago               text,
  referencia_pago_pasarela  text unique,                          -- ID de transacción Wompi
  estado_pago               text not null default 'PENDIENTE'
                            check (estado_pago in ('PENDIENTE','APPROVED','DECLINED','REEMBOLSADO')),
  requiere_revision         boolean not null default false,       -- pagado pero sin stock suficiente al confirmar
  creado_en                 timestamptz not null default now(),
  actualizado_en            timestamptz not null default now()
);
create index orders_customer_idx on orders (customer_id);
create index orders_estado_idx   on orders (estado_pago);

create table order_items (
  id               bigint generated always as identity primary key,
  order_id         uuid not null references orders(id) on delete cascade,
  product_id       uuid references products(id) on delete set null,
  sku_referencia   text not null,
  nombre_producto  text not null,
  cantidad         integer not null check (cantidad > 0),
  precio_unitario  numeric(12,0) not null check (precio_unitario >= 0)
);
create index order_items_order_idx   on order_items (order_id);
create index order_items_product_idx on order_items (product_id);

-- ---------- FACTURAS ----------
create sequence factura_seq start 1;

create table invoices (
  id                  uuid primary key default gen_random_uuid(),
  numero_factura      text not null unique,                       -- FAC-AIM-0001
  order_id            uuid not null unique references orders(id),
  customer_cedula     text not null,
  customer_nombre     text not null,
  codigo_verificacion text not null unique,
  url_pdf             text,
  estado              text not null default 'ACTIVA'
                      check (estado in ('ACTIVA','ANULADA','REEMPLAZO')),
  emitida_en          timestamptz not null default now()
);
create index invoices_cedula_idx on invoices (customer_cedula);

-- ---------- ENVÍOS ----------
create table shipments (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null unique references orders(id) on delete cascade,
  estado_envio  text not null default 'POR_DESPACHAR'
                check (estado_envio in ('POR_DESPACHAR','EN_CAMINO','ENTREGADO')),
  transportadora text,
  numero_guia   text,
  notas         text,
  actualizado_en timestamptz not null default now()
);

-- ---------- ADMINISTRADORES ----------
create table admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admin_users where user_id = auth.uid());
$$;

-- ---------- FUNCIÓN ATÓMICA DE APROBACIÓN ----------
-- Solo la llama el webhook con SERVICE_ROLE, tras verificar firma y transacción en Wompi.
create or replace function aprobar_pedido(
  p_reference text, p_tx_id text, p_metodo text, p_monto_centavos bigint
) returns text
language plpgsql security definer set search_path = public as $$
declare
  o         orders%rowtype;
  it        record;
  faltante  boolean := false;
  v_codigo  text;
begin
  select * into o from orders where numero_orden = p_reference for update;   -- bloqueo anti-carreras
  if not found then return 'NO_ENCONTRADO'; end if;
  if o.estado_pago = 'APPROVED' then return 'YA_APROBADO'; end if;           -- idempotencia (Wompi reintenta)
  if o.total * 100 <> p_monto_centavos then return 'MONTO_NO_COINCIDE'; end if;

  for it in select * from order_items where order_id = o.id loop
    update products
       set stock = stock - it.cantidad, actualizado_en = now()
     where id = it.product_id and stock >= it.cantidad;
    if not found then faltante := true; end if;                              -- pagado sin stock: revisión manual
  end loop;

  update orders
     set estado_pago = 'APPROVED',
         referencia_pago_pasarela = p_tx_id,
         metodo_pago = p_metodo,
         requiere_revision = faltante,
         actualizado_en = now()
   where id = o.id;

  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into invoices (numero_factura, order_id, customer_cedula, customer_nombre, codigo_verificacion)
  select 'FAC-AIM-' || lpad(nextval('factura_seq')::text, 4, '0'),
         o.id, c.cedula, c.nombre_completo, v_codigo
    from customers c
   where c.id = o.customer_id
  on conflict (order_id) do nothing;

  return case when faltante then 'APROBADO_CON_REVISION' else 'APROBADO' end;
end $$;

revoke execute on function aprobar_pedido(text, text, text, bigint) from public, anon, authenticated;
grant  execute on function aprobar_pedido(text, text, text, bigint) to service_role;

-- ---------- ROW LEVEL SECURITY ----------
-- anon/authenticated sin política = sin acceso. El servidor usa SERVICE_ROLE (salta RLS).
alter table categories enable row level security;
alter table admin_users enable row level security;

create policy "categorias_lectura_publica" on categories for select using (true);
create policy "admin_categorias" on categories for all using (es_admin()) with check (es_admin());
create policy "admin_users_propio" on admin_users for select using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['products','customers','orders','order_items','invoices',
                           'shipments','product_views','page_views']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "admin_total" on %I for all using (es_admin()) with check (es_admin())', t);
  end loop;
end $$;

-- ---------- DATOS DE PRUEBA ----------
insert into products (sku_referencia, nombre, descripcion, categoria, precio, precio_promocion, es_promocion, stock) values
  ('MK-001', 'Base Líquida Velvet Nude 30ml', 'Cobertura media, acabado mate aterciopelado.', 'Makeup', 89000, null, false, 25),
  ('MK-002', 'Labial Satín Rose Gold', 'Color cálido de larga duración.', 'Makeup', 65000, 48000, true, 12),
  ('MK-003', 'Paleta de Sombras Champagne', '12 tonos neutros y brillos.', 'Makeup', 120000, 96000, true, 0),
  ('BT-001', 'Sérum Iluminador Vitamina C', 'Luminosidad y uniformidad del tono.', 'Beauty', 98000, null, false, 18),
  ('BT-002', 'Crema Hidratante Nude Glow', 'Hidratación 24 h, textura ligera.', 'Beauty', 75000, 59000, true, 4),
  ('BT-003', 'Aceite Capilar Bronce Nutritivo', 'Brillo y reparación de puntas.', 'Beauty', 54000, null, false, 30);
