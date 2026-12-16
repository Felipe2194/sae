// Enmascara datos personales antes de mandar un mensaje al modelo y antes de guardarlo.
// Frevi no los necesita para nada (ver instrucciones, "Datos personales").

const REGLAS: Array<[RegExp, string]> = [
  // Contraseñas escritas en el chat ("mi contraseña del sysacad es ..."): se tapa lo que sigue.
  // El `(?!\[)` evita volver a tapar algo ya enmascarado (la pregunta se enmascara
  // en la ruta y de nuevo al armar el pedido con el historial): así no queda
  // "[contraseña oculta] oculta]".
  [/\b(contrase(ñ|n)a|password|clave del? sysacad)\b([^\n:]{0,25}?)(\s+es\s+|\s*:\s*)(?!\[)\S+/gi, "$1$3$4[contraseña oculta]"],
  // Tarjetas: 13 a 19 dígitos, en grupos de 4 o seguidos. Van antes que el teléfono.
  [/\b(?:\d{4}[\s-]){3}\d{1,7}\b|\b\d{13,19}\b/g, "[tarjeta oculta]"],
  // CBU / CVU: 22 dígitos.
  [/\b\d{22}\b/g, "[CBU oculto]"],
  // CUIL / CUIT: 20-12345678-3 (con o sin guiones).
  [/\b(20|23|24|27|30|33|34)-?\d{8}-?\d\b/g, "[CUIL oculto]"],
  // Mails (contacto)
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[mail oculto]"],
  // Legajo, aunque lleve "es", "nro", "número" o ":" en el medio
  // ("legajo 12345", "mi legajo es 12345", "legajo nro: 12345", "leg. 12345").
  [/\b(legajo|leg\.?)\b[\s:]*(n(ro|°|º|o)?\.?|numero|número|es)?[\s:]*\d{3,7}\b/gi, "[legajo oculto]"],
  // Teléfonos (contacto): 10 a 13 dígitos con espacios, guiones o paréntesis, opcional +54
  [/(\+?54[\s-]?)?(\(?\d{2,4}\)?[\s-]?)\d{3,4}[\s-]?\d{4}\b/g, "[teléfono oculto]"],
  // DNI: 7 u 8 dígitos, con puntos, con espacios o seguidos
  // (40.123.456 / 40 123 456 / 40123456 / 5.123.456 / 5 123 456).
  [/\b\d{1,2}[.\s]\d{3}[.\s]\d{3}\b|\b\d{7,8}\b/g, "[DNI oculto]"],
];

const ES_CONTACTO = new Set(["[mail oculto]", "[teléfono oculto]"]);

/**
 * `contactos: false` deja mails y teléfonos: sirve para lo que escribe el
 * equipo de la SAE (correcciones y preguntas frecuentes), que suele llevar el
 * mail o el teléfono de un área de la facultad. Lo que escribe un estudiante
 * se enmascara siempre completo.
 *
 * Primero pasa el texto por NFKC para que un dígito "de ancho completo" (０１２…)
 * o una variante tipográfica no esquive las reglas de arriba.
 */
export function enmascararDatosPersonales(texto: string, opciones: { contactos?: boolean } = {}): string {
  const contactos = opciones.contactos ?? true;
  return REGLAS.reduce(
    (t, [re, reemplazo]) => (contactos || !ES_CONTACTO.has(reemplazo) ? t.replace(re, reemplazo) : t),
    texto.normalize("NFKC"),
  );
}
