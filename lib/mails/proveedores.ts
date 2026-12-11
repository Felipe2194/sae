// Proveedores de envío intercambiables. Se elige con MAIL_PROVEEDOR:
//
//   prueba (por defecto)  no manda nada: marca el envío como "simulado".
//   graph                 Microsoft 365 vía Microsoft Graph (sendMail), desde
//                         la casilla MAIL_REMITENTE. Necesita una app
//                         registrada en Entra ID con el permiso de
//                         aplicación Mail.Send (ver docs/mails-microsoft-graph.md):
//                         MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET.
//   smtp                  cualquier servidor SMTP (respaldo): SMTP_HOST,
//                         SMTP_PORT, SMTP_USER, SMTP_PASS.
//
// MAIL_DESVIAR_A (opcional): manda TODO a esa dirección, con el
// destinatario real en el asunto. Para probar con el proveedor real en una
// preview sin escribirle a alumnos.
//
// Solo servidor: lee secretos del entorno.

export type MailSaliente = {
  // id del envío en mail_envio: va como encabezado X-SAE-Envio para poder
  // encontrar el mail en la casilla.
  envioId: string;
  para: string;
  asunto: string;
  html: string;
  texto: string;
};

export type ResultadoEnvio = { mensajeId: string | null; simulado: boolean };

// Error que vale la pena reintentar (límite de la API, caída, red).
export class ErrorTemporal extends Error {
  constructor(
    mensaje: string,
    readonly reintentarEnSeg?: number,
  ) {
    super(mensaje);
    this.name = "ErrorTemporal";
  }
}

// Error que no se arregla reintentando (dirección inválida, sin permiso).
export class ErrorPermanente extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorPermanente";
  }
}

export interface Proveedor {
  nombre: "prueba" | "graph" | "smtp";
  enviar(mail: MailSaliente): Promise<ResultadoEnvio>;
}

function desviar(mail: MailSaliente): MailSaliente {
  const a = process.env.MAIL_DESVIAR_A?.trim();
  if (!a) return mail;
  return { ...mail, para: a, asunto: `[prueba → ${mail.para}] ${mail.asunto}` };
}

// ── prueba ───────────────────────────────────────────────────────────────────

const prueba: Proveedor = {
  nombre: "prueba",
  async enviar(mail) {
    return { mensajeId: `prueba:${mail.envioId}`, simulado: true };
  },
};

// ── Microsoft Graph ──────────────────────────────────────────────────────────

let tokenGraph: { valor: string; vence: number } | null = null;

async function obtenerTokenGraph(): Promise<string> {
  if (tokenGraph && tokenGraph.vence > Date.now() + 60_000) return tokenGraph.valor;
  const tenant = process.env.MS_TENANT_ID;
  const clientId = process.env.MS_CLIENT_ID;
  const secret = process.env.MS_CLIENT_SECRET;
  if (!tenant || !clientId || !secret) {
    throw new ErrorPermanente("Falta configurar MS_TENANT_ID, MS_CLIENT_ID o MS_CLIENT_SECRET.");
  }
  let res: Response;
  try {
    res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
    });
  } catch (e) {
    throw new ErrorTemporal(`Sin conexión con Microsoft: ${(e as Error).message}`);
  }
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => "");
    const msg = `Microsoft rechazó las credenciales de la app (${res.status}). ${cuerpo.slice(0, 200)}`;
    if (res.status >= 500) throw new ErrorTemporal(msg);
    throw new ErrorPermanente(msg);
  }
  const j = (await res.json()) as { access_token: string; expires_in: number };
  tokenGraph = { valor: j.access_token, vence: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

const graph: Proveedor = {
  nombre: "graph",
  async enviar(original) {
    const mail = desviar(original);
    const remitente = process.env.MAIL_REMITENTE;
    if (!remitente) throw new ErrorPermanente("Falta configurar MAIL_REMITENTE.");
    const token = await obtenerTokenGraph();
    let res: Response;
    try {
      res = await fetch(
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(remitente)}/sendMail`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            message: {
              subject: mail.asunto,
              body: { contentType: "HTML", content: mail.html },
              toRecipients: [{ emailAddress: { address: mail.para } }],
              internetMessageHeaders: [{ name: "X-SAE-Envio", value: mail.envioId }],
            },
            // Queda en "Enviados" de la casilla: el equipo lo ve en Outlook.
            saveToSentItems: true,
          }),
        },
      );
    } catch (e) {
      throw new ErrorTemporal(`Sin conexión con Microsoft: ${(e as Error).message}`);
    }
    if (res.status === 202) return { mensajeId: `graph:${mail.envioId}`, simulado: false };

    const cuerpo = await res.text().catch(() => "");
    const detalle = `Microsoft Graph respondió ${res.status}: ${cuerpo.slice(0, 300)}`;
    if (res.status === 401) tokenGraph = null;
    if (res.status === 429 || res.status >= 500 || res.status === 401) {
      const espera = Number(res.headers.get("retry-after"));
      throw new ErrorTemporal(detalle, Number.isFinite(espera) && espera > 0 ? espera : undefined);
    }
    throw new ErrorPermanente(detalle);
  },
};

// ── SMTP ─────────────────────────────────────────────────────────────────────

const smtp: Proveedor = {
  nombre: "smtp",
  async enviar(original) {
    const mail = desviar(original);
    const { createTransport } = await import("nodemailer");
    const host = process.env.SMTP_HOST;
    const remitente = process.env.MAIL_REMITENTE;
    if (!host || !remitente) throw new ErrorPermanente("Falta configurar SMTP_HOST o MAIL_REMITENTE.");
    const puerto = Number(process.env.SMTP_PORT ?? 587);
    const transporte = createTransport({
      host,
      port: puerto,
      secure: puerto === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
    try {
      const info = await transporte.sendMail({
        from: remitente,
        to: mail.para,
        subject: mail.asunto,
        html: mail.html,
        text: mail.texto,
        headers: { "X-SAE-Envio": mail.envioId },
      });
      return { mensajeId: info.messageId ?? null, simulado: false };
    } catch (e) {
      const err = e as { responseCode?: number; message: string };
      // 5xx de SMTP = rechazo definitivo (casilla inexistente, etc.).
      if (err.responseCode && err.responseCode >= 500) throw new ErrorPermanente(err.message);
      throw new ErrorTemporal(err.message);
    }
  },
};

export function proveedorActual(): Proveedor {
  switch (process.env.MAIL_PROVEEDOR) {
    case "graph":
      return graph;
    case "smtp":
      return smtp;
    default:
      return prueba;
  }
}

// Cuántos mails por minuto como máximo (Exchange Online admite 30 por
// minuto por casilla; se deja margen).
export function limitePorMinuto(): number {
  const n = Number(process.env.MAIL_POR_MINUTO);
  return Number.isInteger(n) && n > 0 && n <= 30 ? n : 20;
}
