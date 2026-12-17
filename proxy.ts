import { auth } from '@/auth';
import { NextResponse } from 'next/server';

// /invitacion/ es pública porque quien la abre todavía no tiene sesión: la
// página valida el token contra la base (y vence a los 7 días). Sin esto el
// link de invitación terminaba siempre en /login.
const RUTAS_PUBLICAS = [
  '/login',
  '/registro',
  '/pendiente-de-aprobacion',
  '/inscripcion-viaje',
  // Asistencia a actividades de becas: los estudiantes no tienen cuenta.
  '/asistencia',
  '/invitacion/',
];

export const proxy = auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth;

  // Uso interno, sin landing pública: '/' va a /hoy con sesión y a /login
  // sin ella. No se agrega '/' a RUTAS_PUBLICAS con startsWith porque
  // CUALQUIER path empieza con '/' — eso volvería pública toda la app.
  if (pathname === '/') {
    return NextResponse.redirect(new URL(isLoggedIn ? '/hoy' : '/login', req.url));
  }

  // /icon es el ícono de la pestaña (app/icon.tsx): sin punto en el path,
  // así que el matcher no lo deja afuera como al resto de los archivos, y
  // sin esto en /login (sin sesión) la pestaña quedaba sin ícono.
  const isPublica =
    pathname === '/icon' || RUTAS_PUBLICAS.some((r) => pathname.startsWith(r));

  if (!isLoggedIn && !isPublica) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  if (isLoggedIn && (pathname === '/login' || pathname === '/registro')) {
    return NextResponse.redirect(new URL('/hoy', req.url));
  }
});

export const config = {
  // api/health queda afuera a propósito: lo pegan monitores externos sin
  // sesión (uptime checks, balanceadores de carga). El patrón final excluye
  // cualquier archivo de /public (contiene un punto: logo.png, icon.jpg,
  // etc.) — antes solo favicon.ico estaba exceptuado, así que el resto de
  // los assets públicos (p. ej. mascota-tigre.png en /login) quedaban
  // atrapados por el redirect a /login para visitantes sin sesión.
  // api/cron también: la llama un cron sin sesión y se protege sola con
  // CRON_SECRET (app/api/cron/*).
  matcher: ['/((?!api/auth|api/health|api/cron|_next/static|_next/image|.*\\..*).*)'],
};
