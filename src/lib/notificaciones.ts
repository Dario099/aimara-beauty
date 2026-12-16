type DatosNotificacionPedido = {
  numeroOrden: string;
  cliente: {
    nombre_completo: string;
    cedula: string;
    telefono: string;
    email: string;
    departamento: string;
    ciudad: string;
    direccion: string;
  };
  items: {
    sku_referencia: string;
    nombre_producto: string;
    cantidad: number;
    precio_unitario: number;
  }[];
  total: number;
};

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

export async function notificarAsesoraNuevoPedido({
  numeroOrden,
  cliente,
  items,
  total,
}: DatosNotificacionPedido) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;

  const destino =
    process.env.ASESORA_EMAIL || process.env.ADMIN_EMAIL || 'aimarabeautysm@gmail.com';
  const remitente = process.env.RESEND_FROM || 'AIMARA BEAUTY <onboarding@resend.dev>';

  const telLimpio = cliente.telefono.replace(/\D/g, '');
  const telWa = telLimpio.startsWith('57') ? telLimpio : `57${telLimpio}`;

  const resumenBolsaTexto = items
    .map(
      (i) =>
        `• ${i.cantidad} x ${i.nombre_producto} (Ref. ${i.sku_referencia}) — ${cop(
          i.precio_unitario * i.cantidad
        )}`
    )
    .join('\n');

  const mensajeWhatsapp = [
    `¡Hola *${cliente.nombre_completo}*! ✨ Te escribimos de *AIMARA BEAUTY* sobre tu pedido pendiente *${numeroOrden}*.`,
    '',
    '🛍️ *Resumen de tu bolsa:*',
    resumenBolsaTexto,
    '',
    `💰 *Total del pedido:* ${cop(total)}`,
    `🪪 *Cédula:* ${cliente.cedula}`,
    `📍 *Dirección:* ${cliente.direccion}, ${cliente.ciudad}, ${cliente.departamento}`,
    `📧 *Correo:* ${cliente.email}`,
    '',
    'Por favor confírmanos por este medio si deseas continuar con tu pedido para enviarte los datos de pago y coordinar el envío. 💖',
  ].join('\n');

  const urlWhatsapp = `https://wa.me/${telWa}?text=${encodeURIComponent(mensajeWhatsapp)}`;

  const filasHtml = items
    .map(
      (i) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #E5D7C8;">${escaparHtml(i.nombre_producto)} <small>(Ref. ${escaparHtml(i.sku_referencia)})</small></td>
          <td style="padding:8px;border-bottom:1px solid #E5D7C8;text-align:center;">${i.cantidad}</td>
          <td style="padding:8px;border-bottom:1px solid #E5D7C8;text-align:right;">${cop(i.precio_unitario * i.cantidad)}</td>
        </tr>
      `
    )
    .join('');

  const respuesta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: remitente,
      to: [destino],
      subject: `Nuevo pedido ${numeroOrden} · ${cliente.nombre_completo} (${cop(total)})`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#FAF7F4;color:#96644B;padding:24px;border-radius:16px;border:1px solid #D5BEA5;">
          <h2 style="margin-top:0;">Nuevo pedido pendiente: ${escaparHtml(numeroOrden)}</h2>
          <p style="font-size:14px;line-height:1.5;">
            <strong>Cliente:</strong> ${escaparHtml(cliente.nombre_completo)}<br/>
            <strong>Cédula:</strong> ${escaparHtml(cliente.cedula)}<br/>
            <strong>Celular / WhatsApp:</strong> ${escaparHtml(cliente.telefono)}<br/>
            <strong>Correo:</strong> ${escaparHtml(cliente.email)}<br/>
            <strong>Dirección de entrega:</strong> ${escaparHtml(cliente.direccion)}, ${escaparHtml(cliente.ciudad)}, ${escaparHtml(cliente.departamento)}
          </p>

          <table style="width:100%;border-collapse:collapse;background:#FFFFFF;border-radius:12px;overflow:hidden;font-size:13px;margin:16px 0;">
            <thead>
              <tr style="background:#EAE0D5;text-align:left;">
                <th style="padding:8px;">Producto</th>
                <th style="padding:8px;text-align:center;">Cant.</th>
                <th style="padding:8px;text-align:right;">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${filasHtml}
            </tbody>
          </table>

          <p style="font-size:16px;font-weight:bold;text-align:right;">
            Total del pedido: ${cop(total)}
          </p>

          <div style="text-align:center;margin-top:24px;">
            <a href="${urlWhatsapp}" style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px;font-size:14px;">
              Responder por WhatsApp con el pedido completo
            </a>
          </div>
        </div>
      `,
    }),
  });

  if (!respuesta.ok) {
    const detalleError = await respuesta.text().catch(() => '');
    console.error('Error enviando correo con Resend:', respuesta.status, detalleError);
  }
}
