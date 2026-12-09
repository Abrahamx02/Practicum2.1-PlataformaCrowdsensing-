@echo off
rem Apaga el Urbanica en este computador. Los datos se quedan guardados (para borrarlos: docker compose --profile celulares down -v)
title Urbanica
cd /d "%~dp0"
docker compose --profile celulares down
echo Apagado. Los datos siguen guardados en Docker.
pause
