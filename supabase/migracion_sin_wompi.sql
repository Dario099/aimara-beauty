-- =====================================================================
-- MIGRACIÓN · Quitar Wompi y pasar a pago coordinado por asesoras
-- Ejecutar UNA vez en Supabase → SQL Editor.
-- Bases nuevas: primero schema.sql y luego este archivo.
-- =====================================================================
begin;

-- 1) Nuevos estados de pedido
alter table orders drop constraint if exists orders_estado_pago_check;

update orders set estado_pago = case estado_pago
  when 'PENDIENTE' then 'PENDIENTE_PAGO'
  when 'APPROVED'  then 'PAGADO'
  when 'DECLINED'  then 'CANCELADO'
  else estado_pago
end;

alter table orders alter column estado_pago set default 'PENDIENTE_PAGO';
alter table orders add constraint orders_estado_pago_check
  check (estado_pago in ('PENDIENTE_PAGO', 'PAGADO', 'CANCELADO', 'REEMBOLSADO'));

-- 2) Se elimina la función de aprobación automática de Wompi
drop function if exists aprobar_pedido(text, text, text, bigint);

-- 3) Confirmación manual: la llama solo el servidor (service role) desde /admin.
--    Todo corre en una sola transacción: estado, inventario y factura.
create or replace function confirmar_pago_manual(p_numero_orden text, p_metodo text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o         orders%rowtype;
  it        record;
  faltante  boolean := false;
  v_numero  text;
  v_codigo  text;
begin
  if p_metodo not in ('NEQUI', 'BANCOLOMBIA', 'DAVIVIENDA', 'EFECTIVO') then
    raise exception 'METODO_INVALIDO';
  end if;

  select * into o from orders where numero_orden = p_numero_orden for update;
  if not found then
    raise exception 'NO_ENCONTRADO';
  end if;

  -- Idempotencia: un doble clic no descuenta ni factura dos veces
  if o.estado_pago <> 'PENDIENTE_PAGO' then
    return jsonb_build_object('resultado', 'YA_PROCESADO', 'estado', o.estado_pago, 'order_id', o.id);
  end if;

  -- Aquí, y solo aquí, se descuenta el inventario real
  for it in select * from order_items where order_id = o.id loop
    update products
       set stock = stock - it.cantidad, actualizado_en = now()
     where id = it.product_id and stock >= it.cantidad;
    if not found then faltante := true; end if;   -- stock insuficiente: queda para revisión
  end loop;

  update orders
     set estado_pago = 'PAGADO',
         metodo_pago = p_metodo,
         requiere_revision = faltante,
         actualizado_en = now()
   where id = o.id;

  v_numero := 'FAC-AIM-' || lpad(nextval('factura_seq')::text, 4, '0');
  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  insert into invoices (numero_factura, order_id, customer_cedula, customer_nombre, codigo_verificacion)
  select v_numero, o.id, c.cedula, c.nombre_completo, v_codigo
    from customers c
   where c.id = o.customer_id;

  return jsonb_build_object(
    'resultado', case when faltante then 'PAGADO_CON_REVISION' else 'PAGADO' end,
    'numero_factura', v_numero,
    'order_id', o.id
  );
end $$;

revoke execute on function confirmar_pago_manual(text, text) from public, anon, authenticated;
grant  execute on function confirmar_pago_manual(text, text) to service_role;

-- 4) Bucket privado para las facturas en PDF
insert into storage.buckets (id, name, public)
values ('facturas', 'facturas', false)
on conflict (id) do nothing;

commit;
