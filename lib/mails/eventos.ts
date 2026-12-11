// Eventos que pueden mandar un mail solo (tabla mail_disparador). Los
// dispara el código del módulo cuando cambia algo (ej. Seminario, al tildar
// "autogestión creada"). En /mails se elige qué plantilla va con cada uno
// y se prende o apaga.

import type { ModuloMail } from "./variables";

export type EventoMail = "seminario.autogestion_creada";

export const EVENTOS_MAIL: {
  evento: EventoMail;
  modulo: ModuloMail;
  label: string;
  descripcion: string;
  plantillaSugerida: string;
}[] = [
  {
    evento: "seminario.autogestion_creada",
    modulo: "seminario",
    label: "Autogestión creada",
    descripcion: "Cuando en Seminario se marca que al ingresante ya se le creó el usuario de autogestión.",
    plantillaSugerida: "seminario_autogestion",
  },
];

export function esEventoMail(e: string): e is EventoMail {
  return EVENTOS_MAIL.some((x) => x.evento === e);
}
