import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { AvisoMotivo } from "@/components/features/aviso-motivo";
import {
  COOKIE_PREVIEW_NAVIDAD,
  esTemporadaNavidena,
  hoyEnArgentina,
} from "@/components/features/guirnalda-navidena";
import { LoginScreen } from "./login-screen";

// Sin sesión todavía — se consulta la única organización del sistema
// directamente para reflejar su logo/color, igual que hacía (auth)/layout.tsx.
// Next no detecta la query como razón para renderizar dinámico (no es fetch
// ni usa cookies()/headers()), así que se fuerza para no dejar el logo/color
// pegados al valor que tenía la organización al momento del build.
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ motivo?: string }>;
}) {
  const { motivo } = await searchParams;
  const [org] = await sql<{ logo_url: string | null; color_principal: string | null }[]>`
    select logo_url, color_principal from organizacion where slug = 'sae-frvm' limit 1
  `;

  // Mismo criterio que el resto del sistema (app/(app)/layout.tsx e
  // app/icon.tsx): del 8/12 al 6/1 en Argentina, siempre en los deploys de
  // preview, o con la cookie de /navidad-preview.
  const { dia, mes } = hoyEnArgentina();
  const navidad =
    !!(await cookies()).get(COOKIE_PREVIEW_NAVIDAD)?.value ||
    process.env.VERCEL_ENV === "preview" ||
    esTemporadaNavidena(dia, mes);

  return (
    <>
      <AvisoMotivo motivo={motivo} />
      <LoginScreen
        logoUrl={org?.logo_url}
        brandColor={org?.color_principal || "#e05b22"}
        navidad={navidad}
      />
    </>
  );
}
