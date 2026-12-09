#!/usr/bin/env bash
# Apaga el Observatorio Loja (los datos se quedan). Para borrarlos: docker compose --profile celulares down -v
cd "$(dirname "$0")" && docker compose --profile celulares down
