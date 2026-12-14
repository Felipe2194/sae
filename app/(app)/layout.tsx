import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Settings, Sparkles } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import { auth } from '@/auth';
import { withUser } from '@/lib/db';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/features/theme-toggle";
import { PantallaNavidad } from "@/components/features/pantalla-navidad";
import { AppSidebar } from "@/components/features/app-sidebar";
import { MusicPlayer } from "@/components/features/music-player";
import { RecordarColorPrincipal } from "@/components/features/color-principal-guardado";
import { fondoVars } from "@/lib/fondos";
import { cookies } from "next/headers";
import {
  COOKIE_PREVIEW_NAVIDAD,
  DecoracionNavidena,
  FONDO_NAVIDAD,
  GuirnaldaNavidena,
  ROJO_NAVIDAD,
  esDiaDeNavidad,
  esTemporadaNavidena,
} from "@/components/features/guirnalda-navidena";
import type { SeccionOpcionalKey } from "@/lib/secciones";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  // Login con la cuenta genérica de oficina: todavía no se eligió con qué
  // integrante se está trabajando, así que no hay tareas/música propias que
  // mostrar acá — se manda directo al selector de perfil. Pero solo si hay
  // alguien a quien elegir: una organización recién creada desde /plataforma
  // no tiene todavía ningún otro integrante, y /cambiar-perfil no ofrece
  // ninguna salida en ese caso (no tiene header ni sidebar) — quedaba
  // trabada ahí sin poder llegar nunca a /configuracion a dar de alta al
  // equipo. Si no hay nadie más, se deja pasar directo: la cuenta genérica
  // sigue como administradora hasta que se cree el primer integrante real.
  if (session.user.esCuentaGenerica) {
    const hayOtrosPerfiles = await withUser(session.user.id, async (tx) => {
      const [fila] = await tx<[{ existe: boolean }]>`
        select exists(
          select 1 from usuario
          where organizacion_id = mi_organizacion_id()
            and estado = 'activo' and not oculto
            and es_cuenta_generica = false
            and id != mi_usuario_id()
        ) as existe
      `;
      return fila.existe;
    });
    if (hayOtrosPerfiles) redirect('/cambiar-perfil');
  }

  // Se consulta acá (no vía el JWT de la sesión) para que un cambio de color
  // en /perfil o de branding en /configuracion se vea reflejado al toque, sin
  // esperar a un nuevo login. El fondo es preferencia personal (usuario.*),
  // no de la organización — cada quien elige el suyo en /perfil.
  // Las dos queries son independientes entre sí (ninguna depende del
  // resultado de la otra) — van en Promise.all para que postgres.js las
  // pipelinee en un solo round-trip en vez de dos. Este layout corre en
  // cada navegación dentro de la app, así que cuenta doble.
  const { fila, playlists } = await withUser(session.user.id, async (tx) => {
    const [[fila], playlists] = await Promise.all([
      tx<{
        nombre: string;
        avatar_color: string | null;
        logo_url: string | null;
        color_principal_usuario: string | null;
        color_principal_org: string | null;
        fondo_tipo: 'gradiente' | 'imagen' | null;
        fondo_valor: string | null;
        calendario_habilitado: boolean;
        cronograma_habilitado: boolean;
        proyectos_habilitado: boolean;
        visitas_habilitado: boolean;
        tablero_habilitado: boolean;
        viajes_habilitado: boolean;
        becas_habilitado: boolean;
        frevi_habilitado: boolean;
        tiene_rol_frevi: boolean;
        secciones_solo_admin: string[];
        musica_mobile_habilitada: boolean;
        musica_habilitada: boolean;
        dia_hoy: number;
        mes_hoy: number;
      }[]>`
        select
          u.nombre, u.avatar_color, o.logo_url,
          u.color_principal as color_principal_usuario,
          o.color_principal as color_principal_org,
          u.fondo_tipo, u.fondo_valor,
          o.calendario_habilitado, o.cronograma_habilitado,
          o.proyectos_habilitado, o.visitas_habilitado, o.tablero_habilitado,
          o.viajes_habilitado, o.becas_habilitado, o.frevi_habilitado, o.secciones_solo_admin, u.musica_mobile_habilitada,
          u.musica_habilitada,
          exists (select 1 from frevi_roles r where r.usuario_id = u.id) as tiene_rol_frevi,
          -- Hoy en la zona horaria de la organización (withUser la fija):
          -- decide si va la decoración navideña.
          extract(day from current_date)::int as dia_hoy,
          extract(month from current_date)::int as mes_hoy
        from usuario u
        join organizacion o on o.id = u.organizacion_id
        where u.id = mi_usuario_id()
      `,
      // Playlists que la gente cargó en su perfil, para elegir en el
      // reproductor de música. Se consulta acá (y no en /hoy) porque el
      // reproductor ahora vive en el layout — así el audio sigue sonando al
      // navegar entre secciones en vez de cortarse y tener que volver a
      // darle play.
      tx<{ usuario_id: string; nombre: string; url: string }[]>`
        select id as usuario_id, nombre, playlist_url as url
        from usuario
        where organizacion_id = mi_organizacion_id()
          and estado = 'activo' and not oculto
          and playlist_url is not null
        order by nombre asc
      `,
    ]);

    return { fila, playlists: [...playlists] };
  });

  // Del 8/12 al 6/1 (o con la vista previa de /navidad-preview): fondo
  // navideño, nieve, gorros y guirnalda (ver guirnalda-navidena.tsx).
  // Los deploys de preview de Vercel la muestran siempre, para poder verla
  // antes de tiempo. La cookie vale "1" (decoración) o "25" (además simula
  // el día de Navidad).
  const previewNavidad = (await cookies()).get(COOKIE_PREVIEW_NAVIDAD)?.value;
  const navidad =
    !!previewNavidad ||
    process.env.VERCEL_ENV === "preview" ||
    (fila ? esTemporadaNavidena(fila.dia_hoy, fila.mes_hoy) : false);

  // El 25/12 no se entra al sistema: solo un saludo de Navidad.
  if (previewNavidad === "25" || (fila && esDiaDeNavidad(fila.dia_hoy, fila.mes_hoy))) {
    return (
      <PantallaNavidad nombre={(fila?.nombre ?? session.user.name ?? "").split(" ")[0]} />
    );
  }

  const fondo = navidad
    ? FONDO_NAVIDAD
    : fondoVars(fila?.fondo_tipo ?? null, fila?.fondo_valor ?? null);
  // Color del sistema: el de la persona (elegido en /perfil) manda si lo
  // hay, si no se usa el default de la organización (/configuracion) — así
  // el sistema tiene un color por defecto pero cada quien puede usar el suyo.
  // En Navidad, rojo de temporada para todos.
  const colorPrincipalCrudo = navidad
    ? ROJO_NAVIDAD
    : (fila?.color_principal_usuario ?? fila?.color_principal_org ?? null);
  // Solo un hex #rrggbb: el valor va dentro de un <style> (ver más abajo),
  // así que cualquier otra cosa se descarta en vez de inyectarse como CSS.
  const colorPrincipal =
    colorPrincipalCrudo && /^#[0-9a-fA-F]{6}$/.test(colorPrincipalCrudo) ? colorPrincipalCrudo : null;
  const rol = (session.user as { rol: string }).rol;
  // Secciones "solo administradores" (ver 046_secciones_solo_admin.sql): el
  // equipo no las ve en el menú; quien administra sí, marcadas con un candado.
  const soloAdmin = (fila?.secciones_solo_admin ?? []) as SeccionOpcionalKey[];
  const visible = (clave: SeccionOpcionalKey, habilitado: boolean | undefined) =>
    (habilitado ?? true) && (rol === "administrador" || !soloAdmin.includes(clave));

  return (
    <SidebarProvider
      style={{
        ...(colorPrincipal ? { "--primary": colorPrincipal } : {}),
        ...(fondo ? { "--fondo-light": fondo.light, "--fondo-dark": fondo.dark } : {}),
      } as React.CSSProperties}
    >
      {/* El --primary del style de arriba solo llega a lo que vive dentro de
          este wrapper; los diálogos, selects, popovers y toasts se portalean
          a <body> y quedaban con el naranja por defecto. Esto lo fija en
          <html> (html:root le gana en especificidad a .dark de globals.css),
          junto con los tokens que derivan de él (foco y sidebar). */}
      {colorPrincipal && (
        <style>{`html:root{--primary:${colorPrincipal};--ring:color-mix(in oklab,${colorPrincipal} 40%,transparent);--sidebar-primary:${colorPrincipal}}`}</style>
      )}
      {/* Para que las pantallas de error, que reemplazan este layout,
          también usen el color elegido. */}
      <RecordarColorPrincipal color={colorPrincipal} />
      <AppSidebar
        navidad={navidad}
        // Nombre de la base, no de la sesión: si se cambió en /perfil, la
        // sesión lo sigue teniendo viejo hasta que se revalide el token.
        user={{ name: fila?.nombre ?? session.user.name, email: session.user.email }}
        rol={rol}
        avatarColor={fila?.avatar_color ?? null}
        logoUrl={fila?.logo_url ?? null}
        puedeCambiarPerfil={session.user.puedeCambiarPerfil}
        esSuperadmin={session.user.esSuperadmin}
        secciones={{
          tablero: visible("tablero", fila?.tablero_habilitado),
          calendario: visible("calendario", fila?.calendario_habilitado),
          cronograma: visible("cronograma", fila?.cronograma_habilitado),
          proyectos: visible("proyectos", fila?.proyectos_habilitado),
          visitas: visible("visitas", fila?.visitas_habilitado),
          viajes: visible("viajes", fila?.viajes_habilitado),
          // Arranca desactivada (055_becas.sql): sin fila no se muestra.
          becas: visible("becas", fila?.becas_habilitado ?? false),
          // Arranca desactivada y solo para administradores (061_frevi.sql).
          // Mientras es una prueba, además, solo aparece en el menú de quien
          // tiene un rol de Frevi: los demás administradores no la ven.
          frevi: visible("frevi", fila?.frevi_habilitado ?? false) && (fila?.tiene_rol_frevi ?? false),
        }}
        soloAdmin={rol === "administrador" ? soloAdmin : []}
      />
      {navidad && (
        <DecoracionNavidena />
      )}
      <SidebarInset>
        <header className="relative flex h-14 shrink-0 items-center gap-2 border-b bg-card/80 backdrop-blur-sm px-4">
          <SidebarTrigger className="size-9" />
          <span className="text-muted-foreground text-sm font-medium">
            SAE · UTN FRVM
            {navidad && (
              <span aria-hidden className="ml-1.5" title="¡Felices fiestas!">
                🎄
              </span>
            )}
          </span>
          {navidad && <GuirnaldaNavidena />}
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            {rol === "administrador" && (
              <GlassButton size="sm" asChild className="!px-2.5">
                <Link href="/configuracion" aria-label="Configuración" title="Configuración">
                  <Settings className="size-4" />
                </Link>
              </GlassButton>
            )}
            {/* Preview Liquid Glass: acceso a la galería de componentes. */}
            <GlassButton
              size="sm"
              material="tinted"
              asChild
              className="bg-primary ml-1 text-white"
            >
              <Link href="/glass">
                <Sparkles className="size-3.5" />
                Galería glass
              </Link>
            </GlassButton>
          </div>
        </header>
        <div className="flex-1 p-4 md:p-6">{children}</div>
      </SidebarInset>
      {/* Desactivado desde /perfil (050_musica_habilitada.sql): no se
          monta, así tampoco se carga la API de YouTube ni el iframe. */}
      {(fila?.musica_habilitada ?? true) && (
        <MusicPlayer
          playlists={playlists.map((p) => ({ usuarioId: p.usuario_id, nombre: p.nombre, url: p.url }))}
          usuarioActualId={session.user.id}
          mostrarEnCelular={fila?.musica_mobile_habilitada ?? false}
        />
      )}
    </SidebarProvider>
  );
}
