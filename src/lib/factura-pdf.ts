import 'server-only';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { getAdminClient } from '@/lib/supabase';

const BRONCE = rgb(0.588, 0.392, 0.294); // #96644B
const TEXTO = rgb(0.2, 0.2, 0.2);
const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

type FacturaDatos = {
  numero_factura: string;
  codigo_verificacion: string;
  emitida_en: string;
  customer_nombre: string;
  customer_cedula: string;
  url_pdf: string | null;
  orders: {
    numero_orden: string;
    subtotal: number;
    envio: number;
    total: number;
    metodo_pago: string;
    order_items: {
      sku_referencia: string;
      nombre_producto: string;
      cantidad: number;
      precio_unitario: number;
    }[];
  };
};

/**
 * Genera la factura en PDF, la guarda en el bucket privado "facturas" y registra
 * la ruta en invoices.url_pdf. Si ya existe, la devuelve sin regenerarla.
 */
export async function asegurarFacturaPdf(orderId: string): Promise<string> {
  const supa = getAdminClient();

  const { data, error } = await supa
    .from('invoices')
    .select(
      'numero_factura, codigo_verificacion, emitida_en, customer_nombre, customer_cedula, url_pdf, ' +
        'orders(numero_orden, subtotal, envio, total, metodo_pago, ' +
        'order_items(sku_referencia, nombre_producto, cantidad, precio_unitario))'
    )
    .eq('order_id', orderId)
    .single();
  if (error || !data) throw new Error('Factura no encontrada');

  const f = data as unknown as FacturaDatos;
  if (f.url_pdf) return f.url_pdf;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 790;
  const linea = (texto: string, x = 50, size = 10, font: PDFFont = reg, color = TEXTO) => {
    page.drawText(texto, { x, y, size, font, color });
  };
  const salto = (n = 16) => {
    y -= n;
  };

  linea('AIMARA BEAUTY', 50, 22, bold, BRONCE); salto(20);
  linea('Tu belleza, tu esencia', 50, 10, reg, BRONCE); salto(34);
  linea(`FACTURA ${f.numero_factura}`, 50, 14, bold); salto(18);
  linea(`Fecha: ${new Date(f.emitida_en).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`); salto();
  linea(`Pedido: ${f.orders.numero_orden}`); salto();
  linea(`Código de verificación: ${f.codigo_verificacion}`); salto(28);

  linea('DATOS DEL COMPRADOR', 50, 11, bold, BRONCE); salto();
  linea(`Nombre: ${f.customer_nombre}`); salto();
  linea(`Cédula de ciudadanía: ${f.customer_cedula}`); salto(28);

  linea('PRODUCTOS', 50, 11, bold, BRONCE); salto();
  linea('Referencia', 50, 9, bold);
  linea('Producto', 150, 9, bold);
  linea('Cant.', 420, 9, bold);
  linea('Valor', 480, 9, bold);
  salto(14);
  for (const it of f.orders.order_items) {
    linea(it.sku_referencia, 50);
    linea(it.nombre_producto.slice(0, 45), 150);
    linea(String(it.cantidad), 420);
    linea(cop(it.precio_unitario * it.cantidad), 480);
    salto();
  }
  salto(10);
  linea(`Subtotal: ${cop(f.orders.subtotal)}`, 380); salto();
  linea(`Envío: ${f.orders.envio === 0 ? 'Gratis' : cop(f.orders.envio)}`, 380); salto();
  linea(`TOTAL PAGADO: ${cop(f.orders.total)} COP`, 380, 11, bold, BRONCE); salto(28);
  linea(`Método de pago: ${f.orders.metodo_pago}`); salto();
  linea('Pago coordinado con una asesora de AIMARA BEAUTY.');

  const path = `${f.numero_factura}.pdf`;
  const { error: upErr } = await supa.storage
    .from('facturas')
    .upload(path, await pdf.save(), { contentType: 'application/pdf', upsert: true });
  if (upErr) throw upErr;

  await supa.from('invoices').update({ url_pdf: path }).eq('order_id', orderId);
  return path;
}
