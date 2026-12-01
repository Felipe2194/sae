// Accesos rápidos que toda organización arranca teniendo en /hoy: los
// sistemas de la facultad que usa cualquier secretaría. Se cargan como filas
// comunes de acceso_rapido (cada organización los puede reordenar o borrar
// después), al crear la organización en /plataforma.
//
// Si se agrega uno acá, sumarlo también con una migración para las
// organizaciones que ya existen (ver 056_accesos_default.sql).
export const ACCESOS_DEFAULT: { etiqueta: string; url: string }[] = [
  {
    etiqueta: "Blanqueo Autogestión / Sistema de inscripción",
    url: "https://tic.frvm.utn.edu.ar",
  },
  {
    etiqueta: "Residencias",
    url: "https://residencias.frvm.utn.edu.ar",
  },
];
