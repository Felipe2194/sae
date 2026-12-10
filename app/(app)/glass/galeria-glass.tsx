"use client";

import { useState, type ReactNode } from "react";
import {
  Bell,
  BookOpen,
  Bus,
  CalendarDays,
  Copy,
  Ellipsis,
  Pencil,
  Plus,
  School,
  Search,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import {
  GlassActionButton,
  GlassBadge,
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassCard,
  GlassSlideToConfirm,
  GlassTabs,
} from "@/components/liquid-glass";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { GlassDateReel } from "@/components/liquid-glass/glass-date-reel";
import { GlassSearch } from "@/components/liquid-glass/glass-search";
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from "@/components/liquid-glass/glass-dropdown-menu";
import {
  GlassPopover,
  GlassPopoverClose,
  GlassPopoverContent,
  GlassPopoverDescription,
  GlassPopoverTitle,
  GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  GlassDialogTrigger,
} from "@/components/liquid-glass/glass-dialog";
import {
  GlassAccordion,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionTrigger,
} from "@/components/liquid-glass/glass-accordion";
import { GlassToaster, toast } from "@/components/liquid-glass/glass-toast";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Naranja SAE: los controles WebGL piden un color literal, no una variable CSS.
const NARANJA = "#e8701a";

// Fondo con color detrás de cada bloque: el vidrio solo luce si hay algo que
// curvar y esmerilar (gradientes, texto, imágenes).
function Escenario({
  titulo,
  descripcion,
  children,
  fondo = "a",
}: {
  titulo: string;
  descripcion: string;
  children: ReactNode;
  fondo?: "a" | "b" | "c";
}) {
  const fondos = {
    a: "bg-[radial-gradient(circle_at_15%_20%,#fb923c_0,transparent_45%),radial-gradient(circle_at_85%_30%,#38bdf8_0,transparent_40%),radial-gradient(circle_at_50%_100%,#a78bfa_0,transparent_50%),linear-gradient(135deg,#fff7ed,#eff6ff)] dark:bg-[radial-gradient(circle_at_15%_20%,#c2410c_0,transparent_45%),radial-gradient(circle_at_85%_30%,#0369a1_0,transparent_40%),radial-gradient(circle_at_50%_100%,#6d28d9_0,transparent_50%),linear-gradient(135deg,#1c1917,#0f172a)]",
    b: "bg-[radial-gradient(circle_at_80%_80%,#f472b6_0,transparent_45%),radial-gradient(circle_at_10%_70%,#34d399_0,transparent_40%),radial-gradient(circle_at_60%_0%,#fbbf24_0,transparent_45%),linear-gradient(160deg,#fefce8,#fdf2f8)] dark:bg-[radial-gradient(circle_at_80%_80%,#be185d_0,transparent_45%),radial-gradient(circle_at_10%_70%,#047857_0,transparent_40%),radial-gradient(circle_at_60%_0%,#b45309_0,transparent_45%),linear-gradient(160deg,#18181b,#1e1b4b)]",
    c: "bg-[linear-gradient(120deg,#e8701a,#f43f5e_40%,#8b5cf6_75%,#06b6d4)]",
  };
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{titulo}</h2>
        <p className="text-muted-foreground text-sm">{descripcion}</p>
      </div>
      <div className={`relative overflow-hidden rounded-3xl p-6 md:p-8 ${fondos[fondo]}`}>
        {/* Texto de fondo: el vidrio lo refracta y se ve el efecto lupa. */}
        <p
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[clamp(3rem,10vw,7rem)] leading-none font-black tracking-tighter text-black/10 select-none dark:text-white/10"
        >
          SAE · UTN
        </p>
        <div className="relative flex flex-wrap items-center gap-4">{children}</div>
      </div>
    </section>
  );
}

export function GaleriaGlass() {
  const [estado, setEstado] = useState<"pendiente" | "en_curso" | "hecha">("pendiente");
  const [vista, setVista] = useState<"lista" | "kanban" | "calendario">("kanban");
  const [telegram, setTelegram] = useState(true);
  const [calendar, setCalendar] = useState(false);
  const [checks, setChecks] = useState({ a: true, b: false, c: false });
  const [volumen, setVolumen] = useState(60);
  const [publicada, setPublicada] = useState(false);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 pb-16">
      <GlassToaster />

      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-sm">Vista previa · no está en producción</p>
        <h1 className="text-2xl font-semibold tracking-tight">Galería Liquid Glass</h1>
        <p className="text-muted-foreground max-w-2xl text-sm">
          Todos los componentes de la librería con contenido del sistema. Pasá el mouse por los
          botones, mantenelos apretados y arrastrá: el vidrio se estira como gel. Las tarjetas de
          todo el sistema (Hoy, Tablero, Visitas…) ya están en vidrio en esta preview.
        </p>
      </div>

      <Escenario
        titulo="Botones"
        descripcion="Vidrio transparente (curva lo que hay detrás) o teñido con el color del sistema."
      >
        <GlassButton material="tinted" className="bg-primary text-white" icon={<Plus />} iconPosition="start">
          Nueva tarea
        </GlassButton>
        <GlassButton icon={<CalendarDays />} iconPosition="start">
          Agendar visita
        </GlassButton>
        <GlassButton size="sm">Cancelar</GlassButton>
        <GlassButton size="lg" material="tinted" className="bg-sky-500 text-white" icon={<Bus />}>
          Nuevo viaje
        </GlassButton>
        <GlassButton size="xl">Guardar</GlassButton>
      </Escenario>

      <Escenario
        titulo="Botón con acción"
        descripcion="Queda pendiente mientras corre la acción y muestra el resultado. El segundo barre la pantalla con una ola de color al terminar."
        fondo="b"
      >
        <GlassActionButton
          material="tinted"
          className="bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
          pendingLabel="Guardando"
          successLabel="Bitácora guardada"
          resetAfter={2500}
          onAction={() => esperar(1400)}
        >
          Guardar bitácora
        </GlassActionButton>
        <GlassActionButton
          pendingLabel="Enviando"
          successLabel="Recordatorio enviado"
          errorLabel="No se pudo enviar"
          resetAfter={2500}
          onAction={async () => {
            await esperar(1200);
            if (Math.random() < 0.3) throw new Error("demo");
          }}
          icon={<Send />}
        >
          Enviar recordatorio
        </GlassActionButton>
        <GlassActionButton
          material="tinted"
          className="bg-primary text-white"
          pendingLabel="Publicando"
          successLabel="Publicada"
          resetAfter={3000}
          onAction={() => esperar(1000)}
          sweep={{ change: () => setPublicada((p) => !p) }}
        >
          Publicar novedad
        </GlassActionButton>
        {publicada && (
          <span className="rounded-full bg-white/70 px-3 py-1 text-sm font-medium text-neutral-900">
            ✓ Novedad publicada para el equipo
          </span>
        )}
      </Escenario>

      <Escenario
        titulo="Pestañas y grupos de botones"
        descripcion="La selección viaja como una lupa de vidrio. Los botones relacionados comparten un mismo cuerpo."
      >
        <GlassTabs
          aria-label="Estado de la tarea"
          value={estado}
          onValueChange={setEstado}
          options={[
            { value: "pendiente", label: "Pendiente" },
            { value: "en_curso", label: "En curso" },
            { value: "hecha", label: "Hecha" },
          ]}
        />
        <GlassTabs
          aria-label="Vista del tablero"
          size="sm"
          value={vista}
          onValueChange={setVista}
          options={[
            { value: "lista", label: "Lista" },
            { value: "kanban", label: "Kanban" },
            { value: "calendario", label: "Calendario" },
          ]}
        />
        <GlassDropdownMenu>
          <GlassButtonGroup aria-label="Acciones de la tarea">
            <GlassButtonGroupItem>
              <Pencil /> Editar
            </GlassButtonGroupItem>
            <GlassButtonGroupItem>
              <Copy /> Duplicar
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassDropdownMenuTrigger asChild>
              <GlassButtonGroupItem aria-label="Más acciones">
                <Ellipsis />
              </GlassButtonGroupItem>
            </GlassDropdownMenuTrigger>
          </GlassButtonGroup>
          <GlassDropdownMenuContent>
            <GlassDropdownMenuItem onClick={() => toast("Tarea movida a En curso")}>
              Mover a En curso
            </GlassDropdownMenuItem>
            <GlassDropdownMenuItem onClick={() => toast("Asignada a todo el equipo")}>
              Asignar a todos
            </GlassDropdownMenuItem>
            <GlassDropdownMenuSeparator />
            <GlassDropdownMenuItem destructive onClick={() => toast("Tarea eliminada")}>
              Eliminar
            </GlassDropdownMenuItem>
          </GlassDropdownMenuContent>
        </GlassDropdownMenu>
      </Escenario>

      <Escenario
        titulo="Tarjetas y badges"
        descripcion="Así se ven las tarjetas del sistema. El badge hace fluir el texto a través del vidrio."
        fondo="c"
      >
        <div className="relative">
          <GlassCard className="w-72 p-5">
            <p className="text-xs font-medium opacity-70">Mis tareas de hoy</p>
            <p className="mt-1 text-base font-semibold">Confirmar visita Instituto San Martín</p>
            <p className="mt-2 text-sm opacity-70">Vence hoy · Área Ingreso</p>
          </GlassCard>
          <GlassBadge className="absolute -top-3 -right-3" dotColor="#ef4444">
            Urgente
          </GlassBadge>
        </div>
        <div className="relative">
          <GlassCard className="w-72 p-5" tint={0.35}>
            <p className="text-xs font-medium opacity-70">En la oficina</p>
            <div className="mt-2 flex items-center gap-2">
              <Users className="size-4" />
              <p className="text-sm font-semibold">Lucía, Martín y 2 más</p>
            </div>
            <p className="mt-2 text-sm opacity-70">Vidrio más transparente (tint 0.35)</p>
          </GlassCard>
          <GlassBadge className="absolute -top-3 -right-3" dotColor="#22c55e">
            Nuevo
          </GlassBadge>
        </div>
      </Escenario>

      <Escenario
        titulo="Deslizar para confirmar"
        descripcion="Para acciones que conviene no hacer de un clic: cerrar el turno, borrar datos de inscriptos."
        fondo="b"
      >
        <GlassSlideToConfirm
          pendingLabel="Cerrando turno"
          successLabel="Turno cerrado"
          resetAfter={2500}
          onConfirm={() => esperar(1200)}
        >
          Deslizá para cerrar el turno
        </GlassSlideToConfirm>
      </Escenario>

      <Escenario
        titulo="Controles"
        descripcion="Interruptor, casillas y deslizador: al mantenerlos apretados se abre una lupa de vidrio."
      >
        <div className="flex flex-col gap-4 rounded-2xl bg-white/40 p-4 dark:bg-black/30">
          <Switch
            label="Recordatorios por Telegram"
            description="Aviso de tareas vencidas"
            checked={telegram}
            onChange={setTelegram}
            color={NARANJA}
          />
          <Switch
            label="Sincronizar con Google Calendar"
            checked={calendar}
            onChange={setCalendar}
            color={NARANJA}
          />
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-white/40 p-4 dark:bg-black/30">
          <Checkbox
            label="Llamar al colegio"
            checked={checks.a}
            onChange={(v) => setChecks((c) => ({ ...c, a: v }))}
            color={NARANJA}
          />
          <Checkbox
            label="Preparar folletería"
            checked={checks.b}
            onChange={(v) => setChecks((c) => ({ ...c, b: v }))}
            color={NARANJA}
          />
          <Checkbox
            label="Reservar el micro"
            shape="circle"
            checked={checks.c}
            onChange={(v) => setChecks((c) => ({ ...c, c: v }))}
            color={NARANJA}
          />
        </div>
        <div className="w-72 rounded-2xl bg-white/40 p-4 dark:bg-black/30">
          <RangeSlider
            label="Volumen de la música"
            value={volumen}
            onChange={setVolumen}
            min={0}
            max={100}
            showValue
            color={NARANJA}
          />
        </div>
      </Escenario>

      <Escenario
        titulo="Formularios"
        descripcion="Selector con animación de cuello que se estira, campo de texto y selector de fecha tipo rueda."
        fondo="b"
      >
        <GlassSelect
          label="Área"
          placeholder="Elegí un área"
          className="w-64"
          options={[
            { value: "ingreso", label: "Ingreso" },
            { value: "extension", label: "Extensión" },
            { value: "becas", label: "Becas" },
            { value: "comunicacion", label: "Comunicación" },
          ]}
        />
        <GlassInput
          className="w-72"
          type="email"
          placeholder="nombre@frvm.utn.edu.ar"
          aria-label="Email"
          clearLabel="Borrar email"
        />
        <GlassDateReel aria-label="Fecha de la visita" mode="date" defaultValue="2026-12-15" />
      </Escenario>

      <Escenario
        titulo="Buscador"
        descripcion="Dejalo enfocado un momento vacío: las categorías salen como gotas. Probá escribir “san” o “ingreso”."
        fondo="c"
      >
        <GlassSearch
          label="Buscar en el sistema"
          placeholder="Buscar colegios, tareas o personas"
          className="w-full max-w-xl"
          layers={[
            {
              value: "colegios",
              label: "Colegios",
              icon: <School />,
              items: [
                { value: "1", label: "Instituto San Martín", description: "Villa María" },
                { value: "2", label: "Colegio Nacional", description: "Villa Nueva" },
                { value: "3", label: "IPEM 147", description: "Arroyo Cabral" },
                { value: "4", label: "Escuela San José", description: "Villa María" },
              ],
            },
            {
              value: "tareas",
              label: "Tareas",
              icon: <BookOpen />,
              items: [
                { value: "t1", label: "Charla de ingreso 2027" },
                { value: "t2", label: "Actualizar padrón de becas" },
                { value: "t3", label: "Armar cronograma de visitas" },
              ],
            },
            {
              value: "personas",
              label: "Personas",
              icon: <Users />,
              items: [
                { value: "p1", label: "Lucía Fernández" },
                { value: "p2", label: "Martín Gómez" },
              ],
            },
          ]}
          onAction={(item) => {
            toast(`Abrir: ${item.label}`);
          }}
        />
      </Escenario>

      <Escenario
        titulo="Diálogos, popovers y avisos"
        descripcion="Todo lo que se abre sobre la página es del mismo vidrio. Los avisos inclinan la página antes de aparecer."
      >
        <GlassDialog alert>
          <GlassDialogTrigger icon={<Trash2 />} iconPosition="start">
            Eliminar tarea
          </GlassDialogTrigger>
          <GlassDialogContent>
            <GlassDialogTitle>¿Eliminar la tarea?</GlassDialogTitle>
            <GlassDialogDescription>
              “Confirmar visita Instituto San Martín” se va a borrar para todo el equipo.
            </GlassDialogDescription>
            <GlassDialogFooter>
              <GlassDialogClose>Cancelar</GlassDialogClose>
              <GlassDialogClose variant="solid" onClick={() => toast("Tarea eliminada")}>
                Eliminar
              </GlassDialogClose>
            </GlassDialogFooter>
          </GlassDialogContent>
        </GlassDialog>

        <GlassPopover>
          <GlassPopoverTrigger>
            <Bell className="size-4" /> Notificaciones
          </GlassPopoverTrigger>
          <GlassPopoverContent className="w-72">
            <GlassPopoverTitle>3 novedades</GlassPopoverTitle>
            <GlassPopoverDescription>
              Martín comentó en “Charla de ingreso 2027” y tenés 2 tareas que vencen hoy.
            </GlassPopoverDescription>
            <GlassPopoverClose>Listo</GlassPopoverClose>
          </GlassPopoverContent>
        </GlassPopover>

        <GlassButton onClick={() => toast("Tarea creada")}>Aviso simple</GlassButton>
        <GlassButton
          onClick={() =>
            toast.success("Visita agendada", { description: "Lunes 15/12 a las 10:00" })
          }
        >
          Aviso con detalle
        </GlassButton>
        <GlassButton
          onClick={() =>
            toast.promise(esperar(1500), {
              loading: "Guardando cambios…",
              success: "Cambios guardados",
              error: "No se pudo guardar",
            })
          }
        >
          Aviso con espera
        </GlassButton>
      </Escenario>

      <Escenario
        titulo="Acordeón"
        descripcion="Mosaicos de vidrio que se separan para abrir uno, por ejemplo para preguntas frecuentes de la inscripción."
        fondo="b"
      >
        <GlassAccordion variant="tiles" defaultValue={["horario"]} className="w-full max-w-xl">
          <GlassAccordionItem value="horario">
            <GlassAccordionTrigger>¿En qué horario atiende la secretaría?</GlassAccordionTrigger>
            <GlassAccordionContent>De lunes a viernes de 8 a 22 h.</GlassAccordionContent>
          </GlassAccordionItem>
          <GlassAccordionItem value="viaje">
            <GlassAccordionTrigger>¿Cómo inscribo a mi curso a un viaje?</GlassAccordionTrigger>
            <GlassAccordionContent>
              Desde el link de inscripción que te mandamos por correo.
            </GlassAccordionContent>
          </GlassAccordionItem>
          <GlassAccordionItem value="becas">
            <GlassAccordionTrigger>¿Cuándo se publican las becas?</GlassAccordionTrigger>
            <GlassAccordionContent>En marzo, en la sección Becas.</GlassAccordionContent>
          </GlassAccordionItem>
        </GlassAccordion>
      </Escenario>

      <p className="text-muted-foreground flex items-center gap-2 text-xs">
        <Search className="size-3.5" />
        Librería: Liquid Glass (MIT) · WebGL2 · sin WebGL2 cae a un estilo CSS esmerilado.
      </p>
    </div>
  );
}
