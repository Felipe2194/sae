// Iniciales para los avatares: primera letra del primer y del último nombre
// ("Ana María Pérez" → "AP"; un solo nombre → sus dos primeras letras).
//
// Antes cada pantalla tenía su copia con `palabra[0]`, que toma una unidad
// UTF-16: con un emoji ("Viki 🌸", "🌸 Viki") quedaba medio emoji suelto,
// que se ve como "�" y hace que el HTML del servidor no coincida con lo que
// arma el navegador (error de hidratación). Acá se recorren letras y
// números de verdad (\p{L}, \p{N}) y los emojis se ignoran; si el nombre no
// tiene ninguna letra (solo emojis), el avatar muestra el primer emoji.
const LETRA = /[\p{L}\p{N}]/u;

function letras(palabra: string): string[] {
  return Array.from(palabra).filter((c) => LETRA.test(c));
}

export function iniciales(nombre: string): string {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .map(letras)
    .filter((l) => l.length > 0);

  if (palabras.length === 0) {
    const segmentos = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
      nombre.trim(),
    );
    for (const { segment } of segmentos) return segment;
    return "?";
  }
  if (palabras.length === 1) return palabras[0].slice(0, 2).join("").toUpperCase();
  return (palabras[0][0] + palabras[palabras.length - 1][0]).toUpperCase();
}
