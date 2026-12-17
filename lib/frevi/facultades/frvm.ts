// Perfil inicial de la UTN FRVM (ver lib/frevi/perfil.ts).
//
// Confirmado: solo lo que Frevi ya usaba en sus respuestas fijas (contacto de
// la SAE y conmutador) y su cuenta de Instagram. El resto sale del directorio
// que dio la cuenta de Instagram de la SAE en sus respuestas a alumnos
// (relevamiento de 12/2026, ítems C-08, C-17, C-18 y deportes): queda SIN
// CONFIRMAR y no se publica hasta que la SAE lo confirme (en la tabla
// frevi_facultad_perfil o acá, con confirmado: true).

import type { PerfilFacultad } from "../perfil";

const IG = "Respuestas de la cuenta de Instagram de la SAE (relevamiento 12/2026)";

export const PERFIL_FRVM: PerfilFacultad = {
  codigo: "frvm",
  nombre: "Facultad Regional Villa María",
  siglas: "UTN FRVM",
  ciudad: "Villa María, Córdoba",
  autogestion: "https://autogestion.frvm.utn.edu.ar",
  logo: "/frevi/frevi-128.png",
  conmutador: "(353) 453-7500",
  sae: {
    nombre: "Secretaría de Asuntos Estudiantiles",
    sigla: "SAE",
    temas: "becas, deportes, bienestar y consultas generales de alumnos",
    email: "sae@frvm.utn.edu.ar",
    interno: "301",
    instagram: "@sae.utn.frvm",
    confirmado: true,
    fuente: "Contacto que ya usaban las respuestas fijas de Frevi",
  },
  secretarias: [
    {
      nombre: "Secretaría Académica / Dirección Académica (Bedelía)",
      temas: "inscripciones, correlativas, mesas de examen, certificados y planes de estudio",
      email: "diracademica@frvm.utn.edu.ar",
      interno: "129",
      confirmado: false,
      fuente: IG,
    },
    { nombre: "Secretaría de Extensión Universitaria", sigla: "SEU", temas: "cursos", email: "s_extension@frvm.utn.edu.ar", instagram: "@seu.utn.villamaria", confirmado: false, fuente: IG },
    { nombre: "Secretaría de Ciencia y Técnica", temas: "becas de investigación", email: "stecnica@frvm.utn.edu.ar", confirmado: false, fuente: IG },
    { nombre: "Posgrado", email: "posgrado@frvm.utn.edu.ar", telefono: "(353) 508-1600", confirmado: false, fuente: IG },
  ],
  departamentos: [
    { nombre: "Departamento Sistemas", email: "sistemas@frvm.utn.edu.ar", confirmado: false, fuente: IG },
    { nombre: "Tecnicaturas", email: "tecnicaturas@frvm.utn.edu.ar", interno: "206", confirmado: false, fuente: IG },
    { nombre: "Logística (licenciatura y tecnicatura)", email: "logistica@frvm.utn.edu.ar", interno: "310", horario: "después de las 17 h", confirmado: false, fuente: IG },
  ],
  otras: [
    { nombre: "Cooperadora", temas: "cuotas y aportes", email: "cooperadora@frvm.utn.edu.ar", interno: "120", whatsapp: "353 477-0391", confirmado: false, fuente: IG },
    { nombre: "Becas", email: "becas@frvm.utn.edu.ar", confirmado: false, fuente: IG },
    { nombre: "CICOM", temas: "mail institucional y cuentas", email: "cicom@frvm.utn.edu.ar", confirmado: false, fuente: IG },
    { nombre: "Planeamiento", email: "planeamiento@frvm.utn.edu.ar", interno: "114", confirmado: false, fuente: IG },
    { nombre: "Graduados", email: "graduados@frvm.utn.edu.ar", confirmado: false, fuente: IG },
  ],
  deportes: {
    inscripcion: "Con el formulario de Google que publica la SAE; después cada deporte tiene su grupo de WhatsApp",
    requisitos: "Apto o ficha médica",
    actividades: [{ nombre: "Básquet", detalle: "martes y jueves en el Salón de los Deportes" }],
    confirmado: false,
    fuente: IG,
  },
};
