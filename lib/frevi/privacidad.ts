// Enmascara datos personales antes de mandar un mensaje al modelo y antes de guardarlo.
// Frevi no los necesita para nada (ver instrucciones, "Datos personales").

const REGLAS: Array<[RegExp, string]> = [
  // Mails
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[mail oculto]"],
  // "legajo 12345", "legajo nro: 12345", "leg. 12345"
  [/\b(legajo|leg\.)\s*(n(ro|°|º|o)?\.?\s*)?:?\s*\d{3,7}\b/gi, "[legajo oculto]"],
  // Teléfonos: 10 a 13 dígitos con espacios, guiones o paréntesis, opcional +54
  [/(\+?54[\s-]?)?(\(?\d{2,4}\)?[\s-]?)\d{3,4}[\s-]?\d{4}\b/g, "[teléfono oculto]"],
  // DNI: 7 u 8 dígitos, con o sin puntos (40.123.456 / 40123456 / 5.123.456)
  [/\b\d{1,2}\.\d{3}\.\d{3}\b|\b\d{7,8}\b/g, "[DNI oculto]"],
];

export function enmascararDatosPersonales(texto: string): string {
  return REGLAS.reduce((t, [re, reemplazo]) => t.replace(re, reemplazo), texto);
}
