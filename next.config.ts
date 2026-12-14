import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Sin nonces (ver docs/credenciales-pendientes.md si se quiere endurecer más
// adelante): 'unsafe-inline' es necesario porque Next.js inyecta el payload
// de RSC como <script> inline y esta app usa estilos inline dinámicos
// (colores de área/usuario calculados en runtime). Igual bloquea la carga de
// scripts/objetos/frames de terceros, que es el riesgo real para una app
// interna sin CDN de anuncios ni contenido de usuarios no confiable.
// frame-src abre youtube-nocookie.com y open.spotify.com para el embed de música
// (components/features/music-player.tsx), y drive/docs.google.com para el
// selector y la vista previa de Drive (app/(app)/tablero/drive-picker-button.tsx,
// tarea-modal.tsx) — frame-ancestors sigue en 'none' porque eso controla lo
// contrario (quién puede embeber ESTA app). script-src suma youtube.com para
// el loader de la IFrame Player API (obligatorio para setShuffle — no hay
// parámetro de URL que baraje una playlist) y los hosts de Google Identity
// Services / Picker API, que también se cargan como <script> dinámico (no
// npm) y hacen sus propios fetch a googleapis.com vía connect-src.
// worker-src suma blob: para el importador de Excel de Becas
// (app/(app)/becas/importar-dialog.tsx): read-excel-file descomprime y parsea
// el .xlsx en Web Workers que crea desde un blob. Solo habilita workers
// armados por el propio código de la app; no abre scripts de terceros.
const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com https://www.youtube.com${isDev ? " 'unsafe-eval'" : ""};
  style-src 'self' 'unsafe-inline';
  img-src 'self' blob: data:;
  font-src 'self';
  frame-src https://www.youtube-nocookie.com https://open.spotify.com https://drive.google.com https://docs.google.com;
  connect-src 'self' https://www.googleapis.com https://content.googleapis.com;
  worker-src 'self' blob:;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none';${isDev ? "" : "\n  upgrade-insecure-requests;"}
`
  .replace(/\s{2,}/g, " ")
  .trim();

const nextConfig: NextConfig = {
  // "standalone" arma un bundle self-contained en .next/standalone — lo usa
  // el Dockerfile para self-hosting (ver docs/migracion-servidores-propios.md).
  // En Vercel rompe el build (ENOENT de next-server.js.nft.json: su pipeline
  // ya hace su propio output file tracing y no espera este modo), así que
  // se desactiva cuando corre ahí.
  output: process.env.VERCEL ? undefined : "standalone",
  // "Áreas" pasó a llamarse "Proyectos" (ver db/migrations/026_proyectos.sql) —
  // no permanent para no cachear el redirect a fuego en el navegador mientras
  // el rename todavía es reciente.
  // Descubrimiento OAuth del conector MCP (RFC 9728 y RFC 8414): los
  // clientes buscan estos paths fijos bajo /.well-known.
  async rewrites() {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/metadata-recurso" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/metadata-recurso" },
      { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/metadata-servidor" },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/metadata-servidor" },
    ];
  },
  async redirects() {
    return [
      { source: "/areas", destination: "/proyectos", permanent: false },
      {
        source: "/areas/:path*",
        destination: "/proyectos/:path*",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: cspHeader },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          ...(isDev
            ? []
            : [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains; preload",
                },
              ]),
        ],
      },
    ];
  },
};

export default nextConfig;
