"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MODULOS_CON_PERMISO,
  SECCIONES_OPCIONALES,
  type ModuloConPermiso,
  type NivelPermiso,
} from "@/lib/secciones";
import { guardarPermisoModulo } from "./actions";

export type PermisoFila = { usuario_id: string; modulo: ModuloConPermiso; nivel: NivelPermiso };
type Usuario = { id: string; nombre: string; email: string };

const SIN_ACCESO = "_sin";
type Valor = NivelPermiso | typeof SIN_ACCESO;
const ITEMS: Record<Valor, string> = {
  [SIN_ACCESO]: "Sin acceso",
  lector: "Ver",
  editor: "Ver y editar",
};

const LABEL_MODULO = Object.fromEntries(
  SECCIONES_OPCIONALES.map((s) => [s.key, s.label]),
) as Record<string, string>;

// Grilla integrante × módulo. Los administradores no aparecen: ven y editan
// todo sin necesidad de permiso.
export function PermisosModulos({
  usuarios,
  permisos,
}: {
  usuarios: Usuario[];
  permisos: PermisoFila[];
}) {
  if (usuarios.length === 0) {
    return (
      <p className="text-muted-foreground p-4 text-sm">
        No hay integrantes activos sin rol de administrador.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left">
            <th className="bg-card sticky left-0 z-10 px-4 py-2 font-medium">Integrante</th>
            {MODULOS_CON_PERMISO.map((m) => (
              <th key={m} className="px-2 py-2 font-medium">
                {LABEL_MODULO[m]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {usuarios.map((u) => (
            <tr key={u.id} className="border-b last:border-0">
              <td className="bg-card sticky left-0 z-10 px-4 py-2">
                <div className="font-medium">{u.nombre}</div>
                <div className="text-muted-foreground text-xs">{u.email}</div>
              </td>
              {MODULOS_CON_PERMISO.map((m) => (
                <td key={m} className="px-2 py-2">
                  <CeldaPermiso
                    usuario={u}
                    modulo={m}
                    inicial={
                      permisos.find((p) => p.usuario_id === u.id && p.modulo === m)?.nivel ??
                      SIN_ACCESO
                    }
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CeldaPermiso({
  usuario,
  modulo,
  inicial,
}: {
  usuario: Usuario;
  modulo: ModuloConPermiso;
  inicial: Valor;
}) {
  const [valor, setValor] = useState<Valor>(inicial);
  const [isPending, startTransition] = useTransition();

  function cambiar(v: string | null) {
    const nuevo = (v ?? SIN_ACCESO) as Valor;
    const anterior = valor;
    setValor(nuevo);
    startTransition(async () => {
      const r = await guardarPermisoModulo(usuario.id, modulo, nuevo === SIN_ACCESO ? null : nuevo);
      if (r?.error) {
        setValor(anterior);
        toast.error(r.error);
      }
    });
  }

  return (
    <Select value={valor} onValueChange={cambiar} items={ITEMS} disabled={isPending}>
      <SelectTrigger
        className="h-8 w-[140px] text-sm"
        aria-label={`${LABEL_MODULO[modulo]}: permiso de ${usuario.nombre}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(ITEMS) as Valor[]).map((k) => (
          <SelectItem key={k} value={k}>
            {ITEMS[k]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
