"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, MapPin } from "lucide-react";
import { registrarAsistencia, type ResultadoAsistencia, type UbicacionEnviada } from "./actions";

// Pide la ubicación al navegador. Devuelve null si la persona no la da, el
// celular no la consigue o tarda demasiado: el servidor decide qué hacer.
function leerUbicacion(): Promise<UbicacionEnviada> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

export function AsistenciaForm() {
  const [dni, setDni] = useState("");
  const [codigo, setCodigo] = useState("");
  const [paso, setPaso] = useState<"form" | "ubicando" | "enviando">("form");
  const [resultado, setResultado] = useState<ResultadoAsistencia | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setResultado(null);
    setPaso("ubicando");
    const ubicacion = await leerUbicacion();
    setPaso("enviando");
    try {
      setResultado(await registrarAsistencia(dni, codigo, ubicacion));
    } catch {
      setResultado({ ok: false, error: "No se pudo registrar. Probá de nuevo en un momento." });
    }
    setPaso("form");
  }

  if (resultado?.ok) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2 className="size-14 text-green-600" />
        <p className="text-lg font-semibold text-neutral-900">
          {resultado.yaEstaba ? "Ya estabas registrado/a" : "¡Asistencia registrada!"}
        </p>
        <p className="text-sm text-neutral-600">
          {resultado.nombre} · {resultado.actividad}
        </p>
      </div>
    );
  }

  const ocupado = paso !== "form";
  const claseInput =
    "h-12 w-full rounded-lg border border-neutral-300 bg-white px-3 text-lg text-neutral-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200";

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4 pt-2">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
        DNI (sin puntos)
        <input
          value={dni}
          onChange={(e) => setDni(e.target.value.replace(/\D/g, "").slice(0, 9))}
          inputMode="numeric"
          autoComplete="off"
          required
          minLength={6}
          className={claseInput}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
        Código de la actividad
        <input
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase().slice(0, 20))}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="Ej: TIGRE 482"
          required
          className={`${claseInput} tracking-wider uppercase`}
        />
      </label>

      {resultado && !resultado.ok && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{resultado.error}</p>
      )}

      <button
        type="submit"
        disabled={ocupado}
        className="flex h-12 items-center justify-center gap-2 rounded-lg bg-orange-500 font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-60"
      >
        {ocupado ? <Loader2 className="size-5 animate-spin" /> : <MapPin className="size-5" />}
        {paso === "ubicando" ? "Leyendo tu ubicación…" : paso === "enviando" ? "Registrando…" : "Dar el presente"}
      </button>
      <p className="text-center text-xs text-neutral-400">
        Si el celular te pregunta, permití el acceso a la ubicación. Solo se usa para esta asistencia.
      </p>
    </form>
  );
}
