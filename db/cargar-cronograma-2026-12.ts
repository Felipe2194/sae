// Carga la nueva división de horarios de la oficina (grilla "Horarios de la
// oficina", diciembre 2026; actualizada el 4/12) en el cronograma de sae-frvm.
//
// No borra el historial: los turnos vigentes se cierran el día anterior a
// --desde (vigente_hasta) y los nuevos arrancan ese día. Las horas seguidas
// de una misma persona en un mismo día se juntan en un solo turno.
//
// Uso:
//   npx tsx db/cargar-cronograma-2026-12.ts                  (solo muestra el plan)
//   npx tsx db/cargar-cronograma-2026-12.ts --aplicar        (lo carga)
//   ... --desde 2026-12-01                                   (default: hoy en Argentina)
//
// Ojo: sin DATABASE_URL explícita usa la de .env.local (producción).

import { config } from 'dotenv';
config({ path: '.env.local' });

import postgres from 'postgres';

const ORG_SLUG = 'sae-frvm';

// Nombre en la grilla → nombre en el sistema, cuando difieren.
const ALIAS: Record<string, string> = { Vicki: 'Viki' };

// Una fila por franja horaria: [inicio, fin, lunes, martes, miércoles, jueves, viernes]
// Versión del 2026-12-04 (reemplaza la del 1/12). "" = franja sin nadie
// asignado todavía (en la grilla figura como "Pendiente").
const GRILLA: [number, number, string, string, string, string, string][] = [
  [8, 12, 'Joaco - Cande', 'Joaco - Agus', 'Joaco - Vicki', 'Joaco - Agus', 'Joaco - Agus'],
  [14, 15, 'Agus - Leo', 'Cande - Leo', 'Felipe', 'Vicki - Cande', 'Luchi'],
  [15, 16, 'Agus - Leo', 'Luchi', 'Felipe - Luchi', 'Vicki - Cande', 'Luchi - Felipe'],
  [16, 17, 'Agus - Leo', 'Cande - Leo', 'Felipe - Luchi', 'Vicki', 'Luchi - Felipe'],
  [17, 18, 'Leo - Felipe', 'Cande', 'Luchi', 'Luchi - Felipe', 'Felipe'],
  [18, 19, 'Felipe - Luchi', 'Luchi - Leo', 'Cande - Agus', 'Luchi - Felipe', 'Cande'],
  [19, 20, 'Felipe - Luchi', 'Felipe', 'Cande - Agus', 'Luchi - Felipe', 'Cande'],
  [20, 21, 'Luchi', 'Felipe', 'Cande - Agus', '', 'Cande'],
];

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

type Turno = { nombre: string; dia: number; inicio: number; fin: number };

// Junta las franjas seguidas de cada persona en cada día.
function armarTurnos(): Turno[] {
  const turnos: Turno[] = [];
  for (let dia = 0; dia < 5; dia++) {
    const abiertos = new Map<string, Turno>();
    for (const fila of GRILLA) {
      const [inicio, fin] = fila;
      const nombres = (fila[2 + dia] as string)
        .split('-')
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => ALIAS[n] ?? n);
      for (const nombre of nombres) {
        const t = abiertos.get(nombre);
        if (t && t.fin === inicio) {
          t.fin = fin;
        } else {
          const nuevo = { nombre, dia, inicio, fin };
          turnos.push(nuevo);
          abiertos.set(nombre, nuevo);
        }
      }
    }
  }
  return turnos;
}

function hoyArgentina(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

async function main() {
  const args = process.argv.slice(2);
  const aplicar = args.includes('--aplicar');
  const iDesde = args.indexOf('--desde');
  const desde = iDesde >= 0 ? args[iDesde + 1] : hoyArgentina();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde ?? '')) throw new Error('--desde tiene que ser AAAA-MM-DD');

  const turnos = armarTurnos();
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  console.log(`Base: ${new URL(process.env.DATABASE_URL!).hostname} · vigente desde ${desde} · ${aplicar ? 'APLICANDO' : 'solo plan (usar --aplicar)'}\n`);

  try {
    await sql.begin(async (tx) => {
      const [org] = await tx<{ id: string }[]>`select id from organizacion where slug = ${ORG_SLUG}`;
      if (!org) throw new Error(`No existe la organización ${ORG_SLUG}`);

      // Cada nombre de la grilla tiene que corresponder a exactamente un
      // usuario activo (por nombre completo o por primer nombre).
      const usuarios = await tx<{ id: string; nombre: string }[]>`
        select id, nombre from usuario
        where organizacion_id = ${org.id} and estado = 'activo' and not es_cuenta_generica
      `;
      const ids = new Map<string, string>();
      for (const nombre of new Set(turnos.map((t) => t.nombre))) {
        // Sin emojis ni símbolos: el nombre del perfil puede ser "Felipe🐯".
        const limpio = (t: string) => t.replace(/[^\p{L}\s]/gu, '').trim().toLowerCase();
        const exactos = usuarios.filter((u) => limpio(u.nombre) === limpio(nombre));
        const candidatos = exactos.length
          ? exactos
          : usuarios.filter((u) => limpio(u.nombre).split(/\s+/)[0] === limpio(nombre));
        if (candidatos.length !== 1) {
          throw new Error(
            `"${nombre}" coincide con ${candidatos.length} usuarios activos` +
              (candidatos.length ? `: ${candidatos.map((c) => c.nombre).join(', ')}` : ''),
          );
        }
        ids.set(nombre, candidatos[0].id);
        console.log(`  ${nombre.padEnd(8)} → ${candidatos[0].nombre}`);
      }

      const [{ cerrar }] = await tx<{ cerrar: number }[]>`
        select count(*)::int as cerrar from turno
        where organizacion_id = ${org.id}
          and (vigente_hasta is null or vigente_hasta >= ${desde}::date)
      `;
      console.log(`\nTurnos vigentes que se cierran el ${desde} - 1 día: ${cerrar}`);
      console.log(`Turnos nuevos: ${turnos.length}\n`);
      for (const t of turnos) {
        console.log(`  ${DIAS[t.dia].padEnd(10)} ${hh(t.inicio)}–${hh(t.fin)}  ${t.nombre}`);
      }

      if (!aplicar) return;

      // Los que todavía no habían empezado se borran (cerrarlos antes de su
      // inicio violaría el check de vigencia); el resto se cierra ayer.
      await tx`
        delete from turno
        where organizacion_id = ${org.id} and vigente_desde >= ${desde}::date
      `;
      await tx`
        update turno set vigente_hasta = ${desde}::date - 1
        where organizacion_id = ${org.id}
          and (vigente_hasta is null or vigente_hasta >= ${desde}::date)
      `;
      for (const t of turnos) {
        await tx`
          insert into turno (organizacion_id, usuario_id, dia_semana, hora_inicio, hora_fin, vigente_desde)
          values (${org.id}, ${ids.get(t.nombre)!}, ${t.dia}, ${hh(t.inicio)}, ${hh(t.fin)}, ${desde})
        `;
      }
      console.log('\nListo.');
    });
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
