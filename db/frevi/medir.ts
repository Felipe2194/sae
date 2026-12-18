// Mide a Frevi: cuánto tarda, de dónde salen las respuestas, cuánto se repiten
// las preguntas y cuál fue el minuto más cargado. Sirve para ver el antes y el
// después de la caché de respuestas y de las fichas relevantes.
//
// Solo lee: no cambia nada. Necesita la migración 008 (columnas de tiempos).
// Uso: npx tsx db/frevi/medir.ts [días]   (por defecto, 7)

import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";

async function medir() {
  const url = process.env.FREVI_DATABASE_URL;
  if (!url) {
    console.error("Falta FREVI_DATABASE_URL (la cadena de conexión de Supabase).");
    process.exit(1);
  }
  const dias = Math.max(1, Math.min(90, Number(process.argv[2]) || 7));
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    console.log(`Frevi · últimos ${dias} días\n`);

    const tiempos = await sql<
      { n: number; p50_primer: number | null; p95_primer: number | null; p50_total: number | null; p95_total: number | null }[]
    >`
      select count(*)::int as n,
             percentile_cont(0.5) within group (order by ms_primer_texto)::int as p50_primer,
             percentile_cont(0.95) within group (order by ms_primer_texto)::int as p95_primer,
             percentile_cont(0.5) within group (order by ms_total)::int as p50_total,
             percentile_cont(0.95) within group (order by ms_total)::int as p95_total
      from frevi_mensajes
      where rol = 'frevi' and origen = 'modelo' and ms_total is not null
        and creado_el > now() - make_interval(days => ${dias})`;
    const t = tiempos[0];
    console.log("Tiempo de las respuestas del modelo (milisegundos)");
    console.log(`  medidas: ${t.n}`);
    console.log(`  hasta el primer texto: mitad en ${t.p50_primer ?? "-"} · 95 % en ${t.p95_primer ?? "-"}`);
    console.log(`  total:                 mitad en ${t.p50_total ?? "-"} · 95 % en ${t.p95_total ?? "-"}\n`);

    const origenes = await sql<{ origen: string; n: number; costo: string }[]>`
      select origen, count(*)::int as n, coalesce(sum(costo_usd), 0)::text as costo
      from frevi_mensajes
      where rol = 'frevi' and creado_el > now() - make_interval(days => ${dias})
      group by origen order by n desc`;
    console.log("De dónde salieron las respuestas");
    for (const o of origenes) console.log(`  ${o.origen.padEnd(9)} ${String(o.n).padStart(6)}   US$ ${Number(o.costo).toFixed(4)}`);
    console.log();

    const [rep] = await sql<{ primeras: number; repetidas: number }[]>`
      with primeras as (
        select m.clave, date_trunc('day', m.creado_el at time zone 'America/Argentina/Cordoba') as dia, count(*) as n
        from frevi_mensajes m
        where m.rol = 'estudiante' and m.clave is not null
          and m.creado_el > now() - make_interval(days => ${dias})
          and not exists (
            select 1 from frevi_mensajes e
            where e.conversacion_id = m.conversacion_id and e.rol = 'estudiante' and e.creado_el < m.creado_el)
        group by 1, 2
      )
      select coalesce(sum(n), 0)::int as primeras, coalesce(sum(n - 1), 0)::int as repetidas from primeras`;
    const pct = rep.primeras ? Math.round((100 * rep.repetidas) / rep.primeras) : 0;
    console.log("Primeras preguntas de cada conversación");
    console.log(`  total: ${rep.primeras} · repetidas el mismo día: ${rep.repetidas} (${pct} %)`);
    console.log("  Ese porcentaje es, más o menos, lo que la caché de respuestas puede contestar sin modelo.\n");

    const top = await sql<{ clave: string; n: number }[]>`
      select clave, count(*)::int as n
      from frevi_mensajes
      where rol = 'estudiante' and clave is not null and creado_el > now() - make_interval(days => ${dias})
      group by clave having count(*) > 1 order by n desc limit 10`;
    console.log("Las 10 preguntas más repetidas (clave)");
    for (const r of top) console.log(`  ${String(r.n).padStart(5)}  ${r.clave.slice(0, 80)}`);
    console.log();

    const pico = await sql<{ minuto: Date; preguntas: number; modelo: number }[]>`
      select date_trunc('minute', creado_el) as minuto,
             count(*) filter (where rol = 'estudiante')::int as preguntas,
             count(*) filter (where rol = 'frevi' and origen = 'modelo')::int as modelo
      from frevi_mensajes
      where creado_el > now() - make_interval(days => ${dias})
      group by 1 order by preguntas desc limit 1`;
    if (pico[0]) {
      const p = pico[0];
      console.log(`Minuto más cargado: ${p.minuto.toISOString()} · ${p.preguntas} preguntas, ${p.modelo} al modelo`);
      console.log("  Compará con FREVI_GLOBAL_POR_MINUTO (300) y FREVI_MODELO_POR_MINUTO (120).");
    }
  } finally {
    await sql.end();
  }
}

medir().catch((e) => {
  console.error(e);
  process.exit(1);
});
