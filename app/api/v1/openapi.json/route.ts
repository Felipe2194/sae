import { NextResponse } from "next/server";

// Descripción OpenAPI 3.1 de la API, pública (no lleva datos): es lo que se
// pega en un GPT personalizado ("Actions"), en n8n o en cualquier agente que
// importe herramientas desde OpenAPI. Los textos están pensados para que un
// modelo entienda cuándo usar cada operación.

const error = {
  description: "Error",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/Error" },
    },
  },
};

const respuestas = (ref: string) => ({
  "200": {
    description: "OK",
    content: { "application/json": { schema: { $ref: ref } } },
  },
  "400": error,
  "401": error,
  "403": error,
  "429": error,
});

const parametroDia = {
  name: "dia",
  in: "query",
  required: false,
  description: "Qué día consultar: hoy, manana o ambos (por defecto ambos).",
  schema: { type: "string", enum: ["hoy", "manana", "ambos"], default: "ambos" },
};

const parametroDias = (descripcion: string) => ({
  name: "dias",
  in: "query",
  required: false,
  description: descripcion,
  schema: { type: "integer", minimum: 1, maximum: 90, default: 7 },
});

function spec(origen: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "SAE — API para agentes",
      version: "1.0.0",
      description:
        "API de solo lectura del sistema SAE. Cada pedido se responde con los datos que ve la persona dueña del token: sus tareas, las novedades de los proyectos de su organización, la bitácora del equipo, las visitas a colegios y la agenda de Google Calendar de hoy y mañana. Las fechas están en la zona horaria de la organización (campo zona_horaria). Si hay que responder '¿qué tengo hoy?', usar /resumen.",
    },
    servers: [{ url: `${origen}/api/v1` }],
    security: [{ token: [] }],
    paths: {
      "/resumen": {
        get: {
          operationId: "obtenerResumen",
          summary: "Resumen de hoy y mañana",
          description:
            "Todo en un pedido: novedades de los últimos 7 días, mis tareas (vencidas, para hoy, próximas y completadas en la última semana), la bitácora del equipo, visitas de hoy y mañana y eventos del calendario de hoy y mañana. Usar primero para preguntas generales del día.",
          responses: respuestas("#/components/schemas/Resumen"),
        },
      },
      "/novedades": {
        get: {
          operationId: "listarNovedades",
          summary: "Novedades de los proyectos",
          description: "Notas que el equipo cargó en los proyectos/áreas, de la más nueva a la más vieja.",
          parameters: [
            parametroDias("Cuántos días hacia atrás (1–90, por defecto 7)."),
            {
              name: "limite",
              in: "query",
              required: false,
              description: "Máximo de novedades (1–100, por defecto 20).",
              schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
            },
          ],
          responses: respuestas("#/components/schemas/RespuestaNovedades"),
        },
      },
      "/tareas": {
        get: {
          operationId: "listarTareas",
          summary: "Mis tareas",
          description:
            "Tareas donde soy responsable, asignada o 'para todos'. Abiertas clasificadas en vencidas, para_hoy y proximas; además las completadas en los últimos `dias`.",
          parameters: [parametroDias("Ventana para completadas_recientes (1–90, por defecto 7).")],
          responses: respuestas("#/components/schemas/RespuestaTareas"),
        },
      },
      "/bitacora": {
        get: {
          operationId: "leerBitacora",
          summary: "Bitácora del equipo",
          description:
            "Qué hizo cada integrante, qué dejó pendiente y sus observaciones. Sin fecha: lo mismo que la pantalla Hoy (mi bitácora de hoy y la del resto del equipo de hoy, más el turno anterior mientras no arrancó el siguiente) — sirve para saber qué quedó pendiente del turno anterior. Con fecha: todas las de ese día.",
          parameters: [
            {
              name: "fecha",
              in: "query",
              required: false,
              description: "Día a consultar (YYYY-MM-DD), desde hace 90 días hasta hoy.",
              schema: { type: "string", format: "date" },
            },
          ],
          responses: respuestas("#/components/schemas/RespuestaBitacora"),
        },
      },
      "/visitas": {
        get: {
          operationId: "listarVisitas",
          summary: "Visitas a colegios",
          description: "Visitas a colegios (o de colegios que nos visitan) de hoy y/o mañana, con horario, estado e integrantes del equipo que van.",
          parameters: [parametroDia],
          responses: respuestas("#/components/schemas/RespuestaVisitas"),
        },
      },
      "/calendario": {
        get: {
          operationId: "listarEventosCalendario",
          summary: "Agenda del Google Calendar",
          description: "Eventos del Google Calendar de la organización para hoy y/o mañana. Si no está disponible, `calendario.disponible` es false y `motivo` explica por qué.",
          parameters: [parametroDia],
          responses: respuestas("#/components/schemas/RespuestaCalendario"),
        },
      },
      "/yo": {
        get: {
          operationId: "quienSoy",
          summary: "Dueño del token",
          description: "A quién pertenece el token, la fecha de hoy en la organización y qué secciones están habilitadas.",
          responses: respuestas("#/components/schemas/Yo"),
        },
      },
    },
    components: {
      securitySchemes: {
        token: {
          type: "http",
          scheme: "bearer",
          description: "Token personal (sae_...) generado en Perfil → Acceso por API.",
        },
      },
      schemas: {
        Error: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                codigo: { type: "string" },
                mensaje: { type: "string" },
              },
            },
          },
        },
        Encabezado: {
          type: "object",
          properties: {
            usuario: {
              type: "object",
              properties: { nombre: { type: "string" }, rol: { type: "string" } },
            },
            organizacion: { type: "string" },
            zona_horaria: { type: "string", example: "America/Argentina/Buenos_Aires" },
            hoy: { type: "string", format: "date" },
            manana: { type: "string", format: "date" },
            hora_local: { type: "string", description: "Fecha y hora actual en la zona de la organización." },
          },
        },
        Novedad: {
          type: "object",
          properties: {
            id: { type: "string" },
            contenido: { type: "string" },
            tipo: { type: "string", enum: ["nota", "idea", "actividad", "progreso"] },
            area: { type: "string", description: "Proyecto/área donde se cargó." },
            autor: { type: "string" },
            creada_en: { type: "string" },
          },
        },
        Tarea: {
          type: "object",
          properties: {
            id: { type: "string" },
            titulo: { type: "string" },
            descripcion: { type: ["string", "null"], description: "Primeros 500 caracteres." },
            estado: { type: "string", enum: ["por_hacer", "en_progreso", "hecha"] },
            prioridad: { type: "string", enum: ["baja", "media", "alta"] },
            tipo: { type: "string", enum: ["tarea", "evento", "entrega", "reunion"] },
            fecha_vencimiento: { type: ["string", "null"], format: "date" },
            hora_inicio: { type: ["string", "null"], example: "14:30" },
            area: { type: ["string", "null"] },
            para_todos: { type: "boolean" },
            creada_por: { type: ["string", "null"] },
            creada_en: { type: "string" },
            completada_en: { type: ["string", "null"] },
          },
        },
        Tareas: {
          type: "object",
          properties: {
            vencidas: { type: "array", items: { $ref: "#/components/schemas/Tarea" } },
            para_hoy: { type: "array", items: { $ref: "#/components/schemas/Tarea" } },
            proximas: { type: "array", items: { $ref: "#/components/schemas/Tarea" } },
            completadas_recientes: { type: "array", items: { $ref: "#/components/schemas/Tarea" } },
          },
        },
        EntradaBitacora: {
          type: "object",
          properties: {
            autor: { type: "string" },
            fecha: { type: "string", format: "date" },
            hecho: { type: ["string", "null"] },
            pendiente: { type: ["string", "null"] },
            observaciones: { type: ["string", "null"] },
            guardada_en: { type: "string" },
            guardada_automaticamente: {
              type: "boolean",
              description: "true si la guardó el sistema al cerrar el turno, armada con las tareas y comentarios del día.",
            },
          },
        },
        Bitacora: {
          type: "object",
          properties: {
            mia: { anyOf: [{ $ref: "#/components/schemas/EntradaBitacora" }, { type: "null" }] },
            equipo: { type: "array", items: { $ref: "#/components/schemas/EntradaBitacora" } },
          },
        },
        RespuestaBitacora: {
          allOf: [
            { $ref: "#/components/schemas/Encabezado" },
            {
              type: "object",
              properties: {
                fecha: { type: "string", format: "date" },
                bitacora: { $ref: "#/components/schemas/Bitacora" },
              },
            },
          ],
        },
        Visita: {
          type: "object",
          properties: {
            id: { type: "string" },
            fecha: { type: "string", format: "date" },
            hora_inicio: { type: ["string", "null"] },
            hora_fin: { type: ["string", "null"] },
            colegio: { type: "string" },
            ciudad: { type: ["string", "null"] },
            tipo: {
              type: "string",
              enum: ["visita_colegio", "nos_visitan", "feria_expo", "charla_taller", "virtual", "otro"],
            },
            estado: {
              type: "string",
              enum: ["pendiente", "confirmado", "realizado", "cancelado", "reprogramado"],
            },
            cant_alumnos: { type: ["integer", "null"] },
            contacto: { type: ["string", "null"], description: "Nombre del contacto en el colegio." },
            observaciones: { type: ["string", "null"] },
            integrantes: { type: "array", items: { type: "string" }, description: "Quiénes del equipo van." },
          },
        },
        Calendario: {
          type: "object",
          properties: {
            disponible: { type: "boolean" },
            motivo: { type: "string", description: "Solo si disponible es false." },
            eventos: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  titulo: { type: "string" },
                  inicio: { type: "string", description: "Fecha (todo el día) o fecha y hora ISO." },
                  fin: { type: "string" },
                  todo_el_dia: { type: "boolean" },
                },
              },
            },
          },
        },
        Resumen: {
          allOf: [
            { $ref: "#/components/schemas/Encabezado" },
            {
              type: "object",
              properties: {
                novedades: { type: "array", items: { $ref: "#/components/schemas/Novedad" } },
                tareas: { $ref: "#/components/schemas/Tareas" },
                bitacora: { $ref: "#/components/schemas/Bitacora" },
                visitas: {
                  type: "object",
                  properties: {
                    disponible: { type: "boolean" },
                    motivo: { type: "string" },
                    hoy: { type: "array", items: { $ref: "#/components/schemas/Visita" } },
                    manana: { type: "array", items: { $ref: "#/components/schemas/Visita" } },
                  },
                },
                calendario: { $ref: "#/components/schemas/Calendario" },
              },
            },
          ],
        },
        RespuestaNovedades: {
          allOf: [
            { $ref: "#/components/schemas/Encabezado" },
            {
              type: "object",
              properties: {
                dias: { type: "integer" },
                novedades: { type: "array", items: { $ref: "#/components/schemas/Novedad" } },
              },
            },
          ],
        },
        RespuestaTareas: {
          allOf: [{ $ref: "#/components/schemas/Encabezado" }, { $ref: "#/components/schemas/Tareas" }],
        },
        RespuestaVisitas: {
          allOf: [
            { $ref: "#/components/schemas/Encabezado" },
            {
              type: "object",
              properties: {
                dia: { type: "string" },
                visitas: { type: "array", items: { $ref: "#/components/schemas/Visita" } },
              },
            },
          ],
        },
        RespuestaCalendario: {
          allOf: [
            { $ref: "#/components/schemas/Encabezado" },
            {
              type: "object",
              properties: {
                dia: { type: "string" },
                calendario: { $ref: "#/components/schemas/Calendario" },
              },
            },
          ],
        },
        Yo: {
          allOf: [
            { $ref: "#/components/schemas/Encabezado" },
            {
              type: "object",
              properties: {
                secciones: {
                  type: "object",
                  properties: {
                    calendario: { type: "boolean" },
                    visitas: { type: "boolean" },
                  },
                },
              },
            },
          ],
        },
      },
    },
  };
}

export function GET(req: Request) {
  return NextResponse.json(spec(new URL(req.url).origin), {
    headers: { "cache-control": "public, max-age=3600" },
  });
}
