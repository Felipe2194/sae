import { afterEach, describe, expect, it, vi } from "vitest";

// FREVI_VIA_GATEWAY se lee al importar: cada caso carga los módulos de cero.
async function cargar(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const modelo = await import("../../lib/frevi/modelo");
  const chat = await import("../../lib/frevi/chat");
  const pruebas = await import("../../lib/frevi/pruebas");
  return { modelo, chat, pruebas };
}

afterEach(() => vi.unstubAllEnvs());

describe("camino a Claude", () => {
  it("por defecto va directo a Anthropic con el nombre de modelo de Anthropic", async () => {
    const { modelo, chat, pruebas } = await cargar({ FREVI_VIA_GATEWAY: "", FREVI_MODELO: "", FREVI_MODELO_JUEZ: "", ANTHROPIC_API_KEY: "sk-ant-prueba" });
    expect(modelo.MODELO_FREVI).toBe("claude-haiku-5-5");
    expect(pruebas.MODELO_JUEZ).toBe("claude-haiku-5-5");
    expect(chat.clienteAnthropic().baseURL).not.toContain("ai-gateway");
  });

  it("con FREVI_VIA_GATEWAY=1 usa el AI Gateway y el nombre proveedor/modelo", async () => {
    const { modelo, chat, pruebas } = await cargar({ FREVI_VIA_GATEWAY: "1", FREVI_MODELO: "", FREVI_MODELO_JUEZ: "", AI_GATEWAY_API_KEY: "clave-prueba" });
    expect(modelo.MODELO_FREVI).toBe("anthropic/claude-haiku-5.5");
    expect(pruebas.MODELO_JUEZ).toBe("anthropic/claude-haiku-5.5");
    expect(chat.clienteAnthropic().baseURL).toBe("https://ai-gateway.vercel.sh");
  });

  it("con el gateway y sin AI_GATEWAY_API_KEY avisa qué falta", async () => {
    const { chat } = await cargar({ FREVI_VIA_GATEWAY: "1", AI_GATEWAY_API_KEY: "" });
    expect(() => chat.clienteAnthropic()).toThrow(/AI_GATEWAY_API_KEY/);
  });
});
