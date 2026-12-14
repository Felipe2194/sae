import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { autenticarApi, errorApi, type ContextoApi } from "./autenticar";

// Envoltorio de cada GET de /api/v1: autentica el token, corre el handler y
// convierte cualquier excepción en un 500 en JSON (sin el detalle interno).
export function rutaApi(
  handler: (
    ctx: ContextoApi,
    params: URLSearchParams,
  ) => Promise<NextResponse | Record<string, unknown>>,
) {
  return async function GET(req: Request) {
    try {
      const ctx = await autenticarApi(req);
      if (ctx instanceof NextResponse) return ctx;
      const resultado = await handler(ctx, new URL(req.url).searchParams);
      if (resultado instanceof NextResponse) return resultado;
      return NextResponse.json(resultado, {
        headers: { "cache-control": "no-store" },
      });
    } catch (e) {
      logger.error("api_v1_error", {
        ruta: new URL(req.url).pathname,
        error: e instanceof Error ? e.message : String(e),
      });
      return errorApi(500, "error_interno", "Ocurrió un error inesperado.");
    }
  };
}

export { errorApi };
