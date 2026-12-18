import Link from "next/link";

// Pestañas de la bandeja de revisión. Son enlaces (?vista=), así cada vista se
// carga del servidor con solo lo que necesita.

export const VISTAS = {
  marcas: "Marcas del equipo",
  senales: "Señales",
  semana: "Ranking de la semana",
  pruebas: "Pruebas",
  guardadas: "Guardadas",
} as const;

export type Vista = keyof typeof VISTAS;

export function vistaDesde(v: unknown): Vista {
  return typeof v === "string" && v in VISTAS ? (v as Vista) : "marcas";
}

export function Pestanas({ actual, cuentas }: { actual: Vista; cuentas: Partial<Record<Vista, number>> }) {
  return (
    <nav className="flex gap-1 border-b text-sm" aria-label="Vistas de la bandeja">
      {(Object.keys(VISTAS) as Vista[]).map((v) => {
        const activa = v === actual;
        const n = cuentas[v];
        return (
          <Link
            key={v}
            href={v === "marcas" ? "/frevi/revision" : `/frevi/revision?vista=${v}`}
            aria-current={activa ? "page" : undefined}
            className={
              activa
                ? "border-primary -mb-px border-b-2 px-3 py-2 font-medium"
                : "text-muted-foreground hover:text-foreground px-3 py-2"
            }
          >
            {VISTAS[v]}
            {n ? <span className="bg-muted ml-1.5 rounded-full px-1.5 py-0.5 text-xs">{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
