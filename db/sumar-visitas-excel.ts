// Suma al sistema las visitas que el equipo siguió cargando en el Excel viejo
// ("SAE_UTN_Sistema_v5.xlsx", hoja "📍 Visitas Colegios") y que todavía no
// están en la base. A diferencia de db/cargar-sae-2026.ts (que reemplazó todo
// el 2026-09-23), este no borra ni modifica visitas existentes: se puede
// correr cada vez que llegue un Excel nuevo.
//
// Una visita del Excel se considera ya cargada si hay otra del mismo colegio
// (nombre sin mayúsculas/acentos) en la misma fecha. Las que difieren en
// detalles (integrantes, alumnos) se listan como aviso, no se tocan.
//
// Uso:
//   npx tsx db/sumar-visitas-excel.ts --excel=<ruta.xlsx>            (simula)
//   npx tsx db/sumar-visitas-excel.ts --excel=<ruta.xlsx> --apply    (escribe, en una transacción)
//
// Antes de --apply contra producción: npm run db:backup.

import { config } from "dotenv";
config({ path: ".env.local" });

import fs from "node:fs";
import postgres from "postgres";
import readExcelFile from "read-excel-file/node";

const HOJA_VISITAS = "📍 Visitas Colegios";

// Apodo del Excel → nombre del usuario en el sistema (usuario.nombre).
// Mili dejó el equipo y su cuenta ya no existe: sus visitas quedan sin ella.
const APODO_A_NOMBRE: Record<string, string> = {
  cande: "Cande",
  edu: "Edu",
  juli: "Julian",
  agus: "Agus",
  feli: "Felipe",
  joaco: "Joaco",
  leo: "Leo",
  viky: "Viki",
  viki: "Viki",
  luchi: "Luchi",
  cami: "Cami",
};
const APODOS_SIN_CUENTA = new Set(["mili"]);

const TIPO: Record<string, string> = {
  "visita a colegio": "visita_colegio",
  "nos visitan": "nos_visitan",
  "feria/expo": "feria_expo",
  "charla/taller": "charla_taller",
  virtual: "virtual",
};
const ESTADOS = new Set(["pendiente", "confirmado", "realizado", "cancelado", "reprogramado"]);
const PROVINCIA: Record<string, string> = {
  cordoba: "Córdoba",
  "santa fe": "Santa Fe",
  "buenos aires": "Buenos Aires",
};
// Mismo colegio escrito distinto (ver db/cargar-sae-2026.ts).
const MISMO_COLEGIO: Record<string, string> = {
  "instituto astrada": "instituto andrada secundario",
};

type Celda = string | number | boolean | Date | null;

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const texto = (v: Celda | undefined): string | null => {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s || null;
};
const clave = (nombre: string) => {
  const k = sinAcentos(nombre.replace(/\s+/g, " ").trim().toLowerCase());
  return MISMO_COLEGIO[k] ?? k;
};

// read-excel-file devuelve fechas y horas como Date (UTC); por si alguna
// celda quedó como número de serie de Excel, se aceptan las dos formas.
const EPOCA_EXCEL = Date.UTC(1899, 11, 30);
const serial = (v: Celda | undefined): number | null => {
  if (v instanceof Date) return (v.getTime() - EPOCA_EXCEL) / 86400000;
  const n = typeof v === "number" ? v : Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? n : null;
};
function fecha(v: Celda | undefined): string | null {
  const n = serial(v);
  return n == null ? null : new Date(EPOCA_EXCEL + Math.floor(n + 1e-9) * 86400000).toISOString().slice(0, 10);
}
function hora(v: Celda | undefined): string | null {
  const n = serial(v);
  if (n == null) return null;
  const min = Math.round((n - Math.floor(n + 1e-9)) * 24 * 60);
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
function telefono(v: Celda | undefined): string | null {
  const s = texto(v);
  if (!s) return null;
  return /^[\d.]+e\+?\d+$/i.test(s) ? String(Math.round(Number(s))) : s;
}
const provincia = (v: Celda | undefined) => {
  const s = texto(v);
  return s ? (PROVINCIA[sinAcentos(s.toLowerCase())] ?? null) : null;
};

type Visita = {
  fila: number;
  colegio: string;
  ciudad: string | null;
  provincia: string | null;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  tipo: string;
  estado: string;
  cant_alumnos: number | null;
  contacto_nombre: string | null;
  contacto_cargo: string | null;
  contacto_email: string | null;
  contacto_telefono: string | null;
  observaciones: string | null;
  google_event_id: string | null;
  apodos: string[];
};

async function leerExcel(ruta: string) {
  const hojas = (await readExcelFile(fs.createReadStream(ruta))) as { sheet: string; data: Celda[][] }[];
  const hoja = hojas.find((h) => h.sheet === HOJA_VISITAS);
  if (!hoja) throw new Error(`El Excel no tiene la hoja "${HOJA_VISITAS}"`);
  const avisos: string[] = [];
  const visitas: Visita[] = [];

  hoja.data.forEach((c, i) => {
    const fila = i + 1;
    if (fila <= 3) return; // título, instrucciones y encabezados
    const colegio = texto(c[5]);
    const f = fecha(c[1]);
    if (!colegio || !f) return;
    const estado = (texto(c[9]) ?? "pendiente").toLowerCase();
    const v: Visita = {
      fila,
      colegio,
      ciudad: texto(c[6]),
      provincia: provincia(c[7]),
      fecha: f,
      hora_inicio: hora(c[2]),
      hora_fin: hora(c[3]),
      tipo: TIPO[(texto(c[8]) ?? "").toLowerCase()] ?? "otro",
      estado: ESTADOS.has(estado) ? estado : "pendiente",
      cant_alumnos: serial(c[11]) == null ? null : Math.round(serial(c[11])!),
      contacto_nombre: texto(c[12]),
      contacto_cargo: texto(c[13]),
      contacto_email: texto(c[14]),
      contacto_telefono: telefono(c[15]),
      observaciones: texto(c[16]),
      google_event_id: texto(c[18]),
      // Separados por coma; a veces se tipeó un punto ("Feli. Agus").
      apodos: (texto(c[10]) ?? "").split(/[,.;]/).map((a) => a.trim().toLowerCase()).filter(Boolean),
    };
    if (!ESTADOS.has(estado)) avisos.push(`Fila ${fila}: estado "${texto(c[9])}" desconocido — queda pendiente.`);
    if (v.hora_inicio && v.hora_fin && v.hora_fin <= v.hora_inicio) {
      avisos.push(`Fila ${fila}: hora fin ${v.hora_fin} no es posterior a ${v.hora_inicio} — se descarta.`);
      v.hora_fin = null;
    }
    visitas.push(v);
  });
  return { visitas, avisos };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const ruta = args.find((a) => a.startsWith("--excel="))?.slice("--excel=".length);
  if (!ruta) throw new Error("Falta --excel=<ruta.xlsx>");
  const { visitas, avisos } = await leerExcel(ruta);

  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [org] = await sql<{ id: string; nombre: string }[]>`select id, nombre from organizacion where slug = 'sae-frvm'`;
    if (!org) throw new Error("No existe la organización sae-frvm");
    const usuarios = await sql<{ id: string; nombre: string; email: string }[]>`
      select id, nombre, email from usuario where organizacion_id = ${org.id}
    `;
    const porNombre = new Map(usuarios.map((u) => [u.nombre, u]));
    const creador = usuarios.find((u) => u.email === "felipegiovanardi19@gmail.com");
    if (!creador) throw new Error("No está el usuario de Felipe Giovanardi para creada_por");

    const colegios = await sql<{ id: string; nombre: string; estado_relacion: string }[]>`
      select id, nombre, estado_relacion from colegio where organizacion_id = ${org.id}
    `;
    const colegioPorClave = new Map(colegios.map((c) => [clave(c.nombre), c]));
    const existentes = await sql<{ colegio_id: string; fecha: string }[]>`
      select colegio_id, fecha::text from visita_colegio where organizacion_id = ${org.id}
    `;
    const yaCargada = new Set(existentes.map((e) => `${e.colegio_id}|${e.fecha}`));

    const nuevas = visitas.filter((v) => {
      const col = colegioPorClave.get(clave(v.colegio));
      return !col || !yaCargada.has(`${col.id}|${v.fecha}`);
    });
    const colegiosNuevos = new Map<string, Visita>();
    for (const v of nuevas) if (!colegioPorClave.has(clave(v.colegio)) && !colegiosNuevos.has(clave(v.colegio))) colegiosNuevos.set(clave(v.colegio), v);

    const sinCuenta = new Set<string>();
    for (const v of nuevas) {
      for (const a of v.apodos) {
        if (APODOS_SIN_CUENTA.has(a)) continue;
        if (!porNombre.has(APODO_A_NOMBRE[a] ?? "")) sinCuenta.add(a);
      }
    }

    console.log(`Organización: ${org.nombre}  ·  base: ${new URL(process.env.DATABASE_URL!).host}`);
    console.log(`Visitas en el Excel: ${visitas.length} · ya cargadas: ${visitas.length - nuevas.length} · nuevas: ${nuevas.length}\n`);
    for (const v of nuevas) {
      const integrantes = v.apodos.map((a) => APODO_A_NOMBRE[a] ?? `¿${a}?`).join(", ") || "sin integrantes";
      console.log(`  + fila ${v.fila}: ${v.fecha} ${v.hora_inicio ?? "--:--"}  ${v.estado.padEnd(10)} ${v.tipo.padEnd(14)} ${v.colegio} — ${v.cant_alumnos ?? "?"} alumnos — ${integrantes}`);
    }
    console.log(`\nColegios nuevos: ${colegiosNuevos.size}`);
    for (const v of colegiosNuevos.values()) {
      console.log(`  + ${v.colegio} — ${v.ciudad ?? "¿ciudad?"}, ${v.provincia ?? "¿provincia?"}${v.contacto_nombre ? ` · ${v.contacto_nombre}` : ""}`);
    }
    if (sinCuenta.size) avisos.push(`Apodos sin usuario (no se asignan): ${[...sinCuenta].join(", ")}`);
    if (avisos.length) {
      console.log(`\nAvisos (${avisos.length}):`);
      for (const a of avisos) console.log(`  - ${a}`);
    }

    if (!apply) {
      console.log("\nSimulación: no se escribió nada. Con --apply se suman las visitas nuevas.");
      return;
    }
    if (nuevas.length === 0) return;

    await sql.begin(async (tx) => {
      for (const v of nuevas) {
        const k = clave(v.colegio);
        let col = colegioPorClave.get(k);
        if (!col) {
          const [creado] = await tx<{ id: string; nombre: string; estado_relacion: string }[]>`
            insert into colegio (organizacion_id, nombre, ciudad, provincia, contacto_nombre,
              contacto_cargo, contacto_email, contacto_telefono, estado_relacion)
            values (${org.id}, ${v.colegio}, ${v.ciudad}, ${v.provincia}, ${v.contacto_nombre},
              ${v.contacto_cargo}, ${v.contacto_email}, ${v.contacto_telefono},
              ${v.estado === "realizado" ? "activo" : "nuevo"}::estado_relacion_colegio)
            returning id, nombre, estado_relacion
          `;
          col = creado;
          colegioPorClave.set(k, col);
        } else if (v.estado === "realizado" && col.estado_relacion === "nuevo") {
          // Mismo criterio que la carga inicial: con una visita realizada el
          // colegio pasa a "activo".
          await tx`update colegio set estado_relacion = 'activo' where id = ${col.id}`;
          col.estado_relacion = "activo";
        }

        const [{ id }] = await tx<{ id: string }[]>`
          insert into visita_colegio (organizacion_id, colegio_id, fecha, hora_inicio, hora_fin,
            tipo, estado, cant_alumnos, contacto_nombre, contacto_cargo, contacto_email,
            contacto_telefono, observaciones, google_event_id, creada_por)
          values (${org.id}, ${col.id}, ${v.fecha}, ${v.hora_inicio}, ${v.hora_fin},
            ${v.tipo}::tipo_visita, ${v.estado}::estado_visita, ${v.cant_alumnos},
            ${v.contacto_nombre}, ${v.contacto_cargo}, ${v.contacto_email}, ${v.contacto_telefono},
            ${v.observaciones}, ${v.google_event_id}, ${creador.id})
          returning id
        `;
        for (const a of new Set(v.apodos)) {
          const u = porNombre.get(APODO_A_NOMBRE[a] ?? "");
          if (u) await tx`insert into visita_integrante (visita_id, usuario_id) values (${id}, ${u.id}) on conflict do nothing`;
        }
      }
    });
    console.log(`\n✅ Sumadas ${nuevas.length} visitas y ${colegiosNuevos.size} colegios.`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
