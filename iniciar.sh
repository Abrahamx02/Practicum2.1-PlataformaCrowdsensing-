#!/usr/bin/env bash
# Enciende el Observatorio Loja en este computador (Mac o Linux, con Docker). Opciones: --sin-tunel --datos-de-prueba
set -euo pipefail
cd "$(dirname "$0")"
tunel=1; prueba=0
for a in "$@"; do case "$a" in --sin-tunel) tunel=0 ;; --datos-de-prueba) prueba=1 ;; esac; done
command -v docker >/dev/null || { echo "Instala Docker (https://www.docker.com/products/docker-desktop/) y vuelve a intentar."; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker no está encendido. Ábrelo y vuelve a intentar."; exit 1; }
if [ ! -f .env ]; then
  azar() { LC_ALL=C tr -dc 'A-HJ-NP-Za-km-z2-9' </dev/urandom | head -c "$1"; }
  base=$(azar 24); inicial="Loja-$(azar 4)-$(azar 4)-$(azar 4)"
  cat > .env <<FIN
# Archivo local de este computador: NO se sube a Git. Creado el $(date '+%Y-%m-%d %H:%M').
CLAVE_BASE=$base
DATABASE_URL=postgresql://mcs:$base@127.0.0.1:5433/mcs
SECRETO_APP=$(azar 48)
ADMIN_USUARIO=admin
ADMIN_CLAVE_INICIAL=$inicial
CARTO_API_KEY=
MAPA_RESPALDO_OSM=1
CONFIAR_EN_PROXY=1
FIN
  echo "Listo: .env creado con claves nuevas."
fi
perfil=(); [ "$tunel" = 1 ] && perfil=(--profile celulares)
docker compose "${perfil[@]}" up -d --build
echo "Esperando a que el servidor responda..."
for _ in $(seq 90); do curl -fs "http://127.0.0.1:8000/api/v1/salud?base=1" | grep -q '"ok"' && break; sleep 2; done
[ "$prueba" = 1 ] && docker compose exec -T servidor python scripts/datos_de_prueba.py
enlace=""
if [ "$tunel" = 1 ]; then
  for _ in $(seq 25); do enlace=$(docker compose logs tunel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | grep -v '//api\.' | tail -1 || true); [ -n "$enlace" ] && break; sleep 2; done
fi
echo
echo "App del ciudadano:  http://localhost:8000"
echo "Panel del equipo:   http://localhost:8000/panel/"
[ -n "$enlace" ] && echo "Para celulares:     $enlace   (botón 'Celulares' en el panel: QR)"
inicial=$(grep '^ADMIN_CLAVE_INICIAL=' .env | cut -d= -f2-)
[ -n "$inicial" ] && echo "Primera cuenta:     usuario $(grep '^ADMIN_USUARIO=' .env | cut -d= -f2-)  /  clave temporal $inicial"
echo "Para apagar: ./detener.sh"
