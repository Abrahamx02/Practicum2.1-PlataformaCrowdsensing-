@echo off
rem Doble clic: enciende el Urbanica en este computador (necesita Docker Desktop). Opciones: -SinTunel -DatosDePrueba
title Urbanica
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\iniciar.ps1" %*
