@echo off
rem Doble clic: enciende el Observatorio Loja en este computador (necesita Docker Desktop). Opciones: -SinTunel -DatosDePrueba
title Observatorio Loja
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\iniciar.ps1" %*
