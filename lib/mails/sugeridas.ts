// Plantillas que se ofrecen cargar de una (botón "Cargar plantillas
// sugeridas"). Son un punto de partida: cada una se edita después desde
// /mails. La clave evita cargarlas dos veces.

import type { ModuloMail } from "./variables";

export type PlantillaSugerida = {
  clave: string;
  modulo: ModuloMail;
  nombre: string;
  asunto: string;
  cuerpo: string;
};

export const PLANTILLAS_SUGERIDAS: PlantillaSugerida[] = [
  {
    clave: "seminario_inicio",
    modulo: "seminario",
    nombre: "Seminario: inicio de cursado",
    asunto: "Seminario de Ingreso: empieza el cursado",
    cuerpo: `Hola {{nombre}}:

Te escribimos desde la Secretaría de Asuntos Estudiantiles para contarte que empieza el Seminario de Ingreso.

**Modalidad:** {{tipo_seminario}}
{{#si comision}}**Comisión:** {{comision}}{{/si}}

Cualquier duda, respondé este mail.

Saludos,
Secretaría de Asuntos Estudiantiles
UTN Facultad Regional Villa María`,
  },
  {
    clave: "seminario_autogestion",
    modulo: "seminario",
    nombre: "Seminario: usuario de autogestión creado",
    asunto: "Ya tenés tu usuario de autogestión",
    cuerpo: `Hola {{nombre}}:

Ya creamos tu usuario de autogestión. Con él vas a poder pagar la inscripción y, más adelante, inscribirte a materias y cursados.

{{#si autogestion_usuario}}**Usuario:** {{autogestion_usuario}}{{/si}}

Saludos,
Secretaría de Asuntos Estudiantiles
UTN Facultad Regional Villa María`,
  },
  {
    clave: "seminario_resultados",
    modulo: "seminario",
    nombre: "Seminario: resultados",
    asunto: "Resultados del Seminario de Ingreso",
    cuerpo: `Hola {{nombre}}:

Te compartimos cómo te fue en el Seminario de Ingreso:

{{#cada materias}}
- **{{materia}}:** {{condicion}}
{{/cada}}

{{#si todas_aprobadas}}¡Felicitaciones! Aprobaste las tres materias del seminario.{{sino}}Tenés materias pendientes. Te vamos a avisar las fechas para recuperarlas.{{/si}}

Saludos,
Secretaría de Asuntos Estudiantiles
UTN Facultad Regional Villa María`,
  },
];
