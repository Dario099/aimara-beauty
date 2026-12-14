// Número en formato internacional sin signos, p. ej. 573001234567
const NUMERO = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '';

export function linkWhatsappAsesora(texto: string) {
  return `https://wa.me/${NUMERO}?text=${encodeURIComponent(texto)}`;
}

/** Botón flotante general de la tienda. */
export const linkAsesoraGeneral = linkWhatsappAsesora(
  'Hola AIMARA BEAUTY 🤍, quisiera recibir asesoría.'
);

/** Botón individual de cada producto: incluye nombre y referencia exacta. */
export function linkAsesoraProducto(nombre: string, sku: string) {
  return linkWhatsappAsesora(
    `Hola AIMARA BEAUTY, quisiera consultar la disponibilidad del producto *${nombre}* (Ref. ${sku}).`
  );
}
