"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  Bold,
  Check,
  Heading,
  List,
  ListChecks,
  ListOrdered,
  Pencil,
  StickyNote,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownSimple, alternarCasilla } from "@/lib/markdown-simple";
import { guardarBlocNotas, leerBlocNotas } from "./actions";

type Props = { contenido: string; usuarioId: string };

type Estado = "quieto" | "pendiente" | "guardando" | "guardado" | "error";

// Cuánto esperar sin teclear antes de guardar solo.
const ESPERA_GUARDADO_MS = 1200;

// Prefijos de línea que se continúan solos al apretar Enter.
const RE_PREFIJO_LISTA = /^(\s*)([-*+]\s+\[[ xX]\]\s|[-*+]\s|\d+[.)]\s)/;

// Copia local de lo que todavía no llegó a guardarse (se borra al guardar).
// Si se corta la conexión o se cierra la pestaña a mitad de un guardado, la
// próxima vez que se abra /hoy se recupera y se manda.
function claveBorrador(usuarioId: string) {
  return `sae:bloc-notas:${usuarioId}`;
}

function leerBorrador(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribirBorrador(clave: string, texto: string | null) {
  try {
    if (texto === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, texto);
  } catch {
    // Modo privado / sin espacio: el guardado en el servidor sigue igual.
  }
}

// Bloc de notas de los administradores (en lugar de la "Bitácora del día",
// ver 058_bloc_notas_admin.sql): una sola nota personal para pendientes y
// recordatorios, que queda guardada de un día para el otro. Solo la ve su
// dueño.
//
// Se escribe en markdown (títulos con #, listas con -, casillas con - [ ])
// y se muestra formateado; las casillas se tildan con un clic. Atajos al
// editar: "[]" + espacio arma una casilla, Ctrl+Enter la tilda/destilda (o
// convierte la línea en casilla) y Enter continúa la lista.
//
// Guardado automático con el mismo esquema que bitacora-card.tsx: el último
// valor y si hay cambios sin guardar viven en refs, para que un guardado que
// termina sepa si tiene que mandar otro sin desordenar los pedidos.
export function BlocNotasCard({ contenido: inicial, usuarioId }: Props) {
  const [texto, setTexto] = useState(inicial);
  const [editando, setEditando] = useState(inicial.trim() === "");
  const [estado, setEstado] = useState<Estado>("quieto");
  const [error, setError] = useState<string | null>(null);

  const clave = claveBorrador(usuarioId);
  const valor = useRef(inicial);
  const sucio = useRef(false);
  const enCurso = useRef(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  async function guardar() {
    if (temporizador.current) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
    if (!sucio.current || enCurso.current) return;
    sucio.current = false;
    enCurso.current = true;
    setEstado("guardando");
    setError(null);
    const resultado = await guardarBlocNotas(valor.current).catch(() => ({
      error: "No se pudo guardar la nota. Probá de nuevo.",
    }));
    enCurso.current = false;
    if (resultado.error) {
      // Queda marcada para reintentar con el próximo cambio o al salir; el
      // borrador local sigue guardado por si se cierra la página.
      sucio.current = true;
      setEstado("error");
      setError(resultado.error);
      return;
    }
    if (sucio.current) void guardar();
    else {
      escribirBorrador(clave, null);
      setEstado("guardado");
    }
  }

  function cambiar(nuevo: string, { inmediato = false } = {}) {
    setTexto(nuevo);
    valor.current = nuevo;
    sucio.current = true;
    escribirBorrador(clave, nuevo);
    setEstado("pendiente");
    if (temporizador.current) clearTimeout(temporizador.current);
    if (inmediato) void guardar();
    else temporizador.current = setTimeout(() => void guardar(), ESPERA_GUARDADO_MS);
  }

  useEffect(() => {
    // 1) Si quedó algo sin guardar de otra vez, eso es lo más nuevo.
    const borrador = leerBorrador(clave);
    if (borrador !== null && borrador !== valor.current) {
      cambiar(borrador, { inmediato: true });
    } else {
      if (borrador !== null) escribirBorrador(clave, null);
      // 2) Si no, traer lo último guardado: la página pudo venir del caché.
      void leerBlocNotas().then(({ contenido }) => {
        if (contenido === null || sucio.current || enCurso.current) return;
        if (contenido !== valor.current) {
          valor.current = contenido;
          setTexto(contenido);
        }
      });
    }

    // Si cambia de pestaña o cierra la página con algo sin guardar, se manda
    // en el momento en vez de esperar el temporizador.
    function alOcultar() {
      if (document.visibilityState === "hidden") void guardar();
    }
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      if (temporizador.current) clearTimeout(temporizador.current);
    };
    // guardar/cambiar solo leen refs: no hace falta re-suscribir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Edición ------------------------------------------------------------

  // Reemplaza [desde, hasta) del textarea por `nuevo` usando insertText
  // cuando se puede, así Ctrl+Z sigue funcionando.
  function reemplazar(desde: number, hasta: number, nuevo: string, cursor?: number) {
    const el = area.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(desde, hasta);
    if (desde === hasta && nuevo === "") return;
    const ok =
      typeof document.execCommand === "function" &&
      (nuevo === ""
        ? document.execCommand("delete")
        : document.execCommand("insertText", false, nuevo));
    if (!ok) {
      el.setRangeText(nuevo, desde, hasta, "end");
      cambiar(el.value);
    }
    if (cursor !== undefined) el.setSelectionRange(cursor, cursor);
  }

  function lineaActual(el: HTMLTextAreaElement) {
    const inicio = el.value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    let fin = el.value.indexOf("\n", el.selectionStart);
    if (fin === -1) fin = el.value.length;
    return { inicio, fin, linea: el.value.slice(inicio, fin) };
  }

  // Pone (o saca, si ya está) un prefijo al principio de la línea actual.
  function alternarPrefijo(prefijo: string, patron: RegExp) {
    const el = area.current;
    if (!el) return;
    const { inicio, fin, linea } = lineaActual(el);
    const cursor = el.selectionStart - inicio;
    const m = linea.match(patron);
    if (m) {
      const sin = linea.slice(m[0].length);
      reemplazar(inicio, fin, sin, inicio + Math.max(0, cursor - m[0].length));
    } else {
      const limpia = linea.replace(RE_PREFIJO_LISTA, "$1").replace(/^#{1,3}\s+/, "");
      const nueva = prefijo + limpia;
      reemplazar(inicio, fin, nueva, inicio + nueva.length);
    }
  }

  function casilla() {
    const el = area.current;
    if (!el) return;
    const { inicio, fin, linea } = lineaActual(el);
    // Si ya es casilla, Ctrl+Enter la tilda/destilda.
    if (/^\s*[-*+]\s+\[[ xX]\]/.test(linea)) {
      const nueva = alternarCasilla(linea, 0);
      reemplazar(inicio, fin, nueva, el.selectionStart);
      return;
    }
    alternarPrefijo("- [ ] ", /^\s*[-*+]\s+\[[ xX]\]\s?/);
  }

  function teclas(e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      casilla();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      negrita();
      return;
    }
    if (el.selectionStart !== el.selectionEnd) return;

    // "[]" + espacio al principio de la línea → casilla.
    if (e.key === " ") {
      const { inicio, linea } = lineaActual(el);
      const antes = linea.slice(0, el.selectionStart - inicio);
      const m = antes.match(/^(\s*)(?:[-*+]\s*)?\[\s?\]$/);
      if (m) {
        e.preventDefault();
        const nuevo = `${m[1]}- [ ] `;
        reemplazar(inicio, el.selectionStart, nuevo, inicio + nuevo.length);
      }
      return;
    }

    // Enter en una lista: sigue la lista; en un ítem vacío, la corta.
    if (e.key === "Enter" && !e.shiftKey) {
      const { inicio, linea } = lineaActual(el);
      const m = linea.match(RE_PREFIJO_LISTA);
      if (!m) return;
      e.preventDefault();
      if (linea.trim() === m[0].trim()) {
        reemplazar(inicio, inicio + linea.length, "", inicio);
        return;
      }
      let prefijo = m[1] + m[2].replace(/\[[xX]\]/, "[ ]");
      const num = m[2].match(/^(\d+)([.)])/);
      if (num) prefijo = `${m[1]}${Number(num[1]) + 1}${num[2]} `;
      const pos = el.selectionStart;
      reemplazar(pos, pos, `\n${prefijo}`, pos + 1 + prefijo.length);
    }
  }

  function negrita() {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const sel = value.slice(a, b);
    if (sel) reemplazar(a, b, `**${sel}**`, b + 4);
    else reemplazar(a, a, "****", a + 2);
  }

  function empezarAEditar() {
    setEditando(true);
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }

  let estadoTexto: string | null = null;
  if (estado === "pendiente" || estado === "guardando") estadoTexto = "Guardando…";
  else if (estado === "guardado") estadoTexto = "Guardado ✓";

  const herramientas = [
    { icono: Heading, etiqueta: "Título", accion: () => alternarPrefijo("## ", /^#{1,3}\s+/) },
    { icono: List, etiqueta: "Lista", accion: () => alternarPrefijo("- ", /^\s*[-*+]\s+(?!\[[ xX]\])/) },
    { icono: ListOrdered, etiqueta: "Lista numerada", accion: () => alternarPrefijo("1. ", /^\s*\d+[.)]\s+/) },
    { icono: ListChecks, etiqueta: "Casilla (Ctrl+Enter)", accion: casilla },
    { icono: Bold, etiqueta: "Negrita (Ctrl+B)", accion: negrita },
  ];

  return (
    <Card className="border-amber-200/70 bg-amber-50/60 dark:border-amber-900/40 dark:bg-amber-950/20">
      <CardHeader className="px-4 pt-4 pb-2">
        <CardTitle className="flex items-center gap-2 font-semibold">
          <StickyNote className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          Bloc de notas
          <span className="ml-auto flex items-center gap-2">
            {estadoTexto && (
              <span className="text-muted-foreground text-xs font-normal" aria-live="polite">
                {estadoTexto}
              </span>
            )}
            {editando ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  void guardar();
                  setEditando(false);
                }}
              >
                <Check className="size-3.5" />
                Listo
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={empezarAEditar}
              >
                <Pencil className="size-3.5" />
                Editar
              </Button>
            )}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 px-4 pb-4 pt-1">
        {editando ? (
          <>
            <div
              role="toolbar"
              aria-label="Formato"
              className="flex flex-wrap items-center gap-1"
            >
              {herramientas.map(({ icono: Icono, etiqueta, accion }) => (
                <Button
                  key={etiqueta}
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  title={etiqueta}
                  aria-label={etiqueta}
                  // Que el textarea no pierda el foco ni el cursor.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={accion}
                >
                  <Icono className="size-4" />
                </Button>
              ))}
            </div>
            <Textarea
              ref={area}
              value={texto}
              onChange={(e) => cambiar(e.target.value)}
              onKeyDown={teclas}
              onBlur={() => void guardar()}
              aria-label="Bloc de notas"
              maxLength={20000}
              className="min-h-48 resize-y bg-background/70 font-mono text-sm leading-relaxed"
              placeholder={"## Pendientes\n- [ ] Llamar a…\n- Revisar…"}
            />
            <p className="text-muted-foreground text-xs">
              <code>#</code> título · <code>-</code> lista · <code>[]</code> + espacio
              casilla · Ctrl+Enter tilda la casilla. Solo lo ves vos; se guarda
              solo y queda guardado hasta que lo borres.
            </p>
          </>
        ) : (
          <div
            className="min-h-24 cursor-text rounded-md px-1 py-1"
            onClick={(e) => {
              // Los enlaces y las casillas hacen lo suyo; el resto abre la edición.
              if ((e.target as HTMLElement).closest("a, input")) return;
              empezarAEditar();
            }}
          >
            {texto.trim() ? (
              <MarkdownSimple
                texto={texto}
                onAlternarCasilla={(linea) =>
                  cambiar(alternarCasilla(valor.current, linea), { inmediato: true })
                }
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                Nada anotado todavía. Tocá para escribir.
              </p>
            )}
          </div>
        )}
        {error && <p className="text-destructive text-sm">{error}</p>}
      </CardContent>
    </Card>
  );
}
