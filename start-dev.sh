#!/usr/bin/env bash
set -e

# MiClase no tiene backend: la app es local y el servidor de desarrollo de
# Vite la sirve entera (currículo empaquetado y, si está la carpeta
# `traductor/`, el modelo del traductor como ficheros fijos).
echo "Iniciando EDUmind MiClase en modo desarrollo…"
echo "http://127.0.0.1:5173"
echo ""

cd frontend && exec npm run dev
