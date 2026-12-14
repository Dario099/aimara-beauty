import 'server-only';

type Linea = {
  nombre_producto: string;
  sku_referencia: string;
  cantidad: number;
  precio_unitario: number;
};

type Cliente = {
  nombre_completo: string;
  cedula: string;
  telefono: string;
  email: string;
  departamento: string;
  ciudad: string;
  direccion: string;
};

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

/** Envía a las asesoras (ADMIN_EMAIL, separados por coma) el detalle del pedido.
 *  Nunca lanza error: el pedido ya quedó guardado. */
export async function notificarAsesoraNuevoPedido(p: {
  numeroOrden: string;
  cliente: Cliente;
  items: Linea[];
  total: number;
}): Promise<boolean> {
  const c = p.cliente;
  const productos = p.items
    .map((i) => `• ${i.cantidad} x ${i.nombre_producto} (Ref. ${i.sku_referencia}) - ${cop(i.precio_unitario * i.cantidad)}`)
    .join('\n');

  const texto = [
    `NUEVO PEDIDO PENDIENTE DE PAGO: ${p.numeroOrden}`,
    '',
    `Nombre: ${c.nombre_completo}`,
    `Cédula: ${c.cedula}`,
    `Teléfono/WhatsApp: ${c.telefono}`,
    `Correo: ${c.email}`,
    `Dirección: ${c.direccion}, ${c.ciudad}, ${c.departamento}`,
    '',
    'Productos:',
    productos,
    '',
    `TOTAL A COBRAR: ${cop(p.total)}`,
    '',
    `Contactar al cliente: https://wa.me/57${c.telefono}`,
  ].join('\n');

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: (process.env.ADMIN_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean),
        subject: `Nuevo pedido ${p.numeroOrden} · ${cop(p.total)}`,
        text: texto,
      }),
    });
    return res.ok;
  } catch (e) {
    console.error('notificarAsesoraNuevoPedido falló', e);
    return false;
  }
}
