// Corre el set de pruebas contra Frevi y deja un informe.
//
// Sin base de datos (sirve desde hoy, antes de integrar en SAE):
//   ANTHROPIC_API_KEY=... npx tsx scripts/frevi-pruebas.ts --archivos <carpeta del asistente>
// Contra la base de SAE (lo publicado o el borrador de una organización):
//   ANTHROPIC_API_KEY=... DATABASE_URL=... npx tsx scripts/frevi-pruebas.ts --org <uuid> [--modo borrador]
//
// Opciones: --hoy AAAA-MM-DD (por defecto 2026-12-14, la fecha con la que se armaron las
// preguntas) · --solo P-001,P-005 · --sin-juez · --salida <carpeta para el informe>
// Cada corrida completa cuesta centavos de dólar; el total sale al final del informe.

// frevi-comun va primero: carga .env.local, y lib/frevi/modelo.ts lee FREVI_MODELO,
// FREVI_ESFUERZO y FREVI_VIA_GATEWAY al importarse.
import { argumento, conectar, enOrganizacion, leerCarpeta, tieneOpcion } from "./frevi-comun";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { armarBaseMd } from "../lib/frevi/base";
import { clienteAnthropic, responderFrevi } from "../lib/frevi/chat";
import { armarPedido } from "../lib/frevi/pedido";
import { cargarContenido, type Modo } from "../lib/frevi/repo";
import { informeMarkdown, juzgar, type FilaResultado } from "../lib/frevi/pruebas";
import type { PruebaArchivo } from "../lib/frevi/archivos";

async function main() {
  const carpeta = argumento("archivos");
  const org = argumento("org");
  const modo: Modo = argumento("modo") === "borrador" ? "borrador" : "publicada";
  const hoy = argumento("hoy") ?? "2026-12-14";
  const solo = argumento("solo")?.split(",").map((s) => s.trim());
  const sinJuez = tieneOpcion("sin-juez");
  if (!carpeta && !org) {
    console.error("Uso: --archivos <carpeta> | --org <uuid> [--modo borrador]");
    process.exit(1);
  }

  let instrucciones: string;
  let baseMd: string;
  let pruebas: PruebaArchivo[];
  const sql = org ? conectar("frevi-pruebas") : null;

  if (carpeta) {
    const c = leerCarpeta(carpeta);
    instrucciones = c.instrucciones;
    baseMd = armarBaseMd(
      c.documentos.map((d) => ({ ...d, estado: "borrador" })),
      c.faqs,
    );
    pruebas = c.pruebas;
  } else {
    const r = await enOrganizacion(sql!, org!, async (tx) => {
      const contenido = await cargarContenido(tx, modo);
      const filas = await tx<{ codigo: string; tema: string; pregunta: string; debe_decir: string; no_debe: string }[]>`
        select codigo, tema, pregunta, debe_decir, no_debe from frevi_pruebas where activa order by codigo`;
      return { contenido, filas };
    });
    if (!r.contenido) throw new Error(`No hay contenido en modo ${modo} para esa organización.`);
    instrucciones = r.contenido.instrucciones;
    baseMd = r.contenido.baseMd;
    pruebas = r.filas.map((f) => {
      const [tema, subtema = ""] = f.tema.split("·").map((s) => s.trim());
      return { ...f, tema, subtema };
    });
  }
  if (solo) pruebas = pruebas.filter((p) => solo.includes(p.codigo));

  const cliente = clienteAnthropic(); // directo o por el AI Gateway, según FREVI_VIA_GATEWAY
  const filas: FilaResultado[] = [];
  let cacheLeido = 0;
  for (const prueba of pruebas) {
    process.stdout.write(`${prueba.codigo}… `);
    const pedido = armarPedido({ instrucciones, baseMd, historial: [], pregunta: prueba.pregunta, hoy });
    const r = await responderFrevi(pedido, undefined, cliente);
    cacheLeido += r.uso.cache_read_input_tokens ?? 0;
    const juicio = sinJuez ? null : await juzgar(cliente, prueba, r.texto);
    filas.push({
      prueba,
      respuesta: r.texto,
      veredicto: juicio?.veredicto ?? "sin juez",
      nota: juicio?.nota ?? "",
      costoUsd: r.costoUsd + (juicio?.costoUsd ?? 0),
    });
    console.log(juicio?.veredicto ?? "ok");
  }
  if (pruebas.length > 1 && cacheLeido === 0) {
    console.warn("Aviso: ninguna respuesta leyó del caché. Revisar que la base no cambie entre pedidos.");
  }

  const fecha = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const salida = argumento("salida") ?? (carpeta ? join(carpeta, "pruebas", "resultados") : "frevi-resultados");
  mkdirSync(salida, { recursive: true });
  const titulo = `Pruebas de Frevi · ${fecha} · ${carpeta ? "archivos" : `base, modo ${modo}`} · fecha de referencia ${hoy}`;
  writeFileSync(join(salida, `${fecha}.md`), informeMarkdown(filas, titulo));
  writeFileSync(join(salida, `${fecha}.json`), JSON.stringify(filas, null, 2));
  console.log(`Informe en ${join(salida, `${fecha}.md`)}`);

  if (sql && org) {
    await enOrganizacion(sql, org, async (tx) => {
      const [c] = await tx<{ id: string }[]>`
        insert into frevi_corridas (organizacion_id, modo, resumen)
        values (frevi_org_actual(), ${modo}, ${tx.json({
          total: filas.length,
          pasan: filas.filter((f) => f.veredicto === "pasa").length,
          costo_usd: filas.reduce((s, f) => s + f.costoUsd, 0),
        })})
        returning id`;
      for (const f of filas) {
        await tx`
          insert into frevi_resultados (organizacion_id, corrida_id, prueba_id, respuesta, veredicto, nota, costo_usd)
          select frevi_org_actual(), ${c.id}, p.id, ${f.respuesta},
                 ${f.veredicto === "sin juez" ? "revisar" : f.veredicto}, ${f.nota}, ${f.costoUsd}
          from frevi_pruebas p where p.codigo = ${f.prueba.codigo}`;
      }
    });
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
