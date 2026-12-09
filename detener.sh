#!/usr/bin/env bash
# Apaga el Urbánica (los datos se quedan). Para borrarlos: docker compose --profile celulares down -v
cd "$(dirname "$0")" && docker compose --profile celulares down
