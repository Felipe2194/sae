#!/usr/bin/env bash
# Chequeos obligatorios cuando Claude quiere terminar un turno.
#   exit 0 -> pasó (o no hay nada nuevo que revisar): Claude puede parar.
#   exit 2 -> falló: Claude lee stderr y sigue trabajando.
# Corre lo mismo que CI (.github/workflows/ci.yml) menos el build:
# lint, tipos y tests. Los tests usan SIEMPRE la base local de Docker
# (localhost:5433), nunca la de .env.local, que puede ser producción.

cd "${CLAUDE_PROJECT_DIR:-.}" || { echo "No encuentro la carpeta del proyecto" >&2; exit 2; }

ESTADO=".claude/hooks/.estado"
mkdir -p "$ESTADO"
entrada=$(cat)
sesion=$(printf '%s' "$entrada" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{process.stdout.write(String(JSON.parse(d).session_id||"sin-sesion").replace(/[^A-Za-z0-9_-]/g,""))}catch{process.stdout.write("sin-sesion")}})')

# Huella del código: commit actual + cambios sin commitear + archivos nuevos.
huella=$(
  {
    git rev-parse HEAD 2>/dev/null
    git diff HEAD 2>/dev/null
    git ls-files --others --exclude-standard 2>/dev/null | while IFS= read -r f; do
      printf '%s %s\n' "$f" "$(git hash-object "$f" 2>/dev/null)"
    done
  } | git hash-object --stdin
)

# Si este mismo código ya pasó, no hay nada que volver a correr.
if [ -f "$ESTADO/ultimo-verde" ] && [ "$(cat "$ESTADO/ultimo-verde")" = "$huella" ]; then
  rm -f "$ESTADO/intentos-$sesion"
  exit 0
fi
# Mismo código que ya pasó lint y tipos con la base apagada: no repetir,
# salvo que ahora la base esté prendida y se puedan correr los tests.
base_prendida() {
  node -e 'const s=require("net").connect(5433,"127.0.0.1");s.on("connect",()=>{s.end();process.exit(0)});s.on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),2000)'
}
if [ -f "$ESTADO/verde-sin-tests" ] && [ "$(cat "$ESTADO/verde-sin-tests")" = "$huella" ] && ! base_prendida; then
  rm -f "$ESTADO/intentos-$sesion"
  exit 0
fi

fallo=""
salida=""
correr() {
  local nombre="$1"; shift
  local out
  if ! out=$("$@" 2>&1); then
    fallo="$fallo $nombre"
    salida="$salida"$'\n'"=== $nombre falló ==="$'\n'"$(printf '%s' "$out" | tail -n 80)"
  fi
}

correr "lint" npm run lint --silent
correr "tipos" npx tsc --noEmit

aviso=""
if base_prendida; then
  correr "tests" env DATABASE_URL=postgresql://postgres:postgres@localhost:5433/sae npm test --silent
else
  aviso="Los tests no corrieron: la base local de Docker está apagada (docker compose up -d db). CI los corre en cada PR."
fi

if [ -z "$fallo" ]; then
  rm -f "$ESTADO/intentos-$sesion"
  # Solo se marca verde si los tests corrieron de verdad.
  if [ -z "$aviso" ]; then
    printf '%s' "$huella" > "$ESTADO/ultimo-verde"
  else
    printf '%s' "$huella" > "$ESTADO/verde-sin-tests"
    printf '{"systemMessage": "%s"}\n' "$aviso"
  fi
  exit 0
fi

# Tope de tres intentos por sesión, para que un chequeo roto no la trabe.
intentos=$(( $(cat "$ESTADO/intentos-$sesion" 2>/dev/null || echo 0) + 1 ))
printf '%s' "$intentos" > "$ESTADO/intentos-$sesion"
if [ "$intentos" -gt 3 ]; then
  rm -f "$ESTADO/intentos-$sesion"
  printf '{"systemMessage": "Los chequeos siguen fallando (%s) después de 3 intentos. Claude terminó igual: no mergees sin revisar y sin CI en verde."}\n' "${fallo# }"
  exit 0
fi

printf '%s\n' "$salida" >&2
echo "Chequeos fallados:$fallo (intento $intentos de 3). Arreglalos antes de terminar." >&2
echo "Chequeos fallados:$fallo"
exit 2
