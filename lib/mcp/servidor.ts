import {
  apiBitacora,
  apiCalendario,
  apiNovedades,
  apiResumen,
  apiTareas,
  apiVisitas,
  leerDia,
  leerEntero,
} from "./consultas";

// Servidor MCP sin estado (transporte "Streamable HTTP", respuestas JSON).
// Cada POST trae un mensaje JSON-RPC; no hay sesiones ni streaming porque
// todas las herramientas son consultas cortas de solo lectura.

const VERSIONES = ["2025-11-25", "2025-06-18", "2025-03-26"];

type Mensaje = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

type Args = Record<string, unknown>;

const soloLectura = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const propDia = {
  type: "string",
  enum: ["hoy", "manana", "ambos"],
  description: "Qué día consultar: hoy, manana o ambos (por defecto ambos).",
};

const HERRAMIENTAS = [
  {
    name: "resumen_del_dia",
    title: "Resumen de hoy y mañana",
    description:
      "Todo lo del día en una consulta: novedades de los últimos 7 días, mis tareas (vencidas, para hoy, próximas y completadas en la semana), la bitácora del equipo, visitas a colegios y eventos del Google Calendar de hoy y mañana. Usar primero para preguntas generales como '¿qué tengo hoy?'.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: soloLectura,
  },
  {
    name: "mis_tareas",
    title: "Mis tareas",
    description:
      "Tareas donde soy responsable, asignada o 'para todos': abiertas clasificadas en vencidas, para_hoy y proximas, más las completadas en los últimos `dias`.",
    inputSchema: {
      type: "object",
      properties: {
        dias: { type: "integer", minimum: 1, maximum: 90, description: "Ventana para completadas_recientes (por defecto 7)." },
      },
      additionalProperties: false,
    },
    annotations: soloLectura,
  },
  {
    name: "novedades",
    title: "Novedades de los proyectos",
    description: "Notas que el equipo cargó en los proyectos/áreas, de la más nueva a la más vieja.",
    inputSchema: {
      type: "object",
      properties: {
        dias: { type: "integer", minimum: 1, maximum: 90, description: "Cuántos días hacia atrás (por defecto 7)." },
        limite: { type: "integer", minimum: 1, maximum: 100, description: "Máximo de novedades (por defecto 20)." },
      },
      additionalProperties: false,
    },
    annotations: soloLectura,
  },
  {
    name: "bitacora",
    title: "Bitácora del equipo",
    description:
      "Qué hizo cada integrante, qué dejó pendiente y observaciones. Sin fecha: lo mismo que la pantalla Hoy (mi bitácora de hoy, la del resto del equipo y la del turno anterior mientras no arrancó el siguiente); sirve para '¿qué quedó pendiente del turno anterior?'. Con fecha: todas las de ese día.",
    inputSchema: {
      type: "object",
      properties: {
        fecha: { type: "string", format: "date", description: "Día a consultar (YYYY-MM-DD), desde hace 90 días hasta hoy." },
      },
      additionalProperties: false,
    },
    annotations: soloLectura,
  },
  {
    name: "visitas",
    title: "Visitas a colegios",
    description: "Visitas a colegios (o de colegios que nos visitan) de hoy y/o mañana, con horario, estado e integrantes del equipo que van.",
    inputSchema: { type: "object", properties: { dia: propDia }, additionalProperties: false },
    annotations: soloLectura,
  },
  {
    name: "calendario",
    title: "Agenda del Google Calendar",
    description: "Eventos del Google Calendar de la organización para hoy y/o mañana.",
    inputSchema: { type: "object", properties: { dia: propDia }, additionalProperties: false },
    annotations: soloLectura,
  },
];

class ErrorHerramienta extends Error {}

function texto(v: unknown): string | null {
  return v === undefined || v === null ? null : String(v);
}

function fechaValida(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(fecha + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

async function ejecutar(nombre: string, args: Args, usuarioId: string): Promise<unknown> {
  switch (nombre) {
    case "resumen_del_dia":
      return apiResumen(usuarioId);
    case "mis_tareas": {
      const dias = leerEntero(texto(args.dias), 7, 1, 90);
      if (dias === null) throw new ErrorHerramienta("`dias` debe ser un entero entre 1 y 90.");
      return apiTareas(usuarioId, dias);
    }
    case "novedades": {
      const dias = leerEntero(texto(args.dias), 7, 1, 90);
      const limite = leerEntero(texto(args.limite), 20, 1, 100);
      if (dias === null) throw new ErrorHerramienta("`dias` debe ser un entero entre 1 y 90.");
      if (limite === null) throw new ErrorHerramienta("`limite` debe ser un entero entre 1 y 100.");
      return apiNovedades(usuarioId, dias, limite);
    }
    case "bitacora": {
      const fecha = texto(args.fecha) || null;
      if (fecha !== null && !fechaValida(fecha)) {
        throw new ErrorHerramienta("`fecha` debe ser una fecha válida con formato YYYY-MM-DD.");
      }
      const r = await apiBitacora(usuarioId, fecha);
      if ("fechaFueraDeRango" in r) {
        throw new ErrorHerramienta("`fecha` tiene que estar entre hace 90 días y hoy.");
      }
      return r;
    }
    case "visitas": {
      const dia = leerDia(texto(args.dia), "ambos");
      if (dia === null) throw new ErrorHerramienta("`dia` debe ser hoy, manana o ambos.");
      const r = await apiVisitas(usuarioId, dia);
      if ("seccionDeshabilitada" in r) {
        throw new ErrorHerramienta("La sección Visitas no está habilitada para tu cuenta.");
      }
      return r;
    }
    case "calendario": {
      const dia = leerDia(texto(args.dia), "ambos");
      if (dia === null) throw new ErrorHerramienta("`dia` debe ser hoy, manana o ambos.");
      return apiCalendario(usuarioId, dia);
    }
    default:
      throw new ErrorHerramienta(`Herramienta desconocida: ${nombre}`);
  }
}

function respuesta(id: Mensaje["id"], result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function errorRpc(id: Mensaje["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

// Procesa un mensaje. Devuelve null para notificaciones (sin id), que se
// contestan con 202 vacío.
export async function procesarMensaje(msg: Mensaje, usuarioId: string): Promise<object | null> {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return errorRpc(msg?.id, -32600, "Pedido JSON-RPC inválido.");
  }
  const esNotificacion = msg.id === undefined || msg.id === null;
  if (esNotificacion) return null;

  switch (msg.method) {
    case "initialize": {
      const pedida = String(msg.params?.protocolVersion ?? "");
      return respuesta(msg.id, {
        protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "sae", title: "SAE", version: "1.0.0" },
        instructions:
          "Datos de solo lectura del sistema SAE de la persona conectada: tareas, novedades de los proyectos, bitácora del equipo, visitas a colegios y agenda. Las fechas están en la zona horaria de la organización (campo zona_horaria). Para preguntas generales del día usar resumen_del_dia.",
      });
    }
    case "ping":
      return respuesta(msg.id, {});
    case "tools/list":
      return respuesta(msg.id, { tools: HERRAMIENTAS });
    case "tools/call": {
      const nombre = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Args;
      if (!HERRAMIENTAS.some((h) => h.name === nombre)) {
        return errorRpc(msg.id, -32602, `Herramienta desconocida: ${nombre}`);
      }
      try {
        const datos = await ejecutar(nombre, args, usuarioId);
        return respuesta(msg.id, {
          content: [{ type: "text", text: JSON.stringify(datos, null, 2) }],
          structuredContent: datos,
          isError: false,
        });
      } catch (e) {
        if (e instanceof ErrorHerramienta) {
          return respuesta(msg.id, {
            content: [{ type: "text", text: e.message }],
            isError: true,
          });
        }
        throw e;
      }
    }
    default:
      return errorRpc(msg.id, -32601, `Método no soportado: ${msg.method}`);
  }
}
