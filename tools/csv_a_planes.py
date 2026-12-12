#!/usr/bin/env python3
"""Convierte planes.csv en planes.js.   Uso:  python3 tools/csv_a_planes.py

Columnas de planes.csv (con encabezado):
  modelo    tec21 | tec26
  codigo    siglas de la carrera (ITC, IQ, MC ...)
  carrera   nombre completo
  periodo   1, 2, 3 ... (semestre), T1, T2 ... (trimestre) o PI (periodo intensivo)
  clave     clave de la materia (opcional, puede ir vacía)
  materia   nombre de la materia / bloque
  creditos  créditos académicos (acepta decimales)
  tipo      bloque | optativa | materia
"""
import csv, json, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
TIPOS = {"bloque", "optativa", "materia"}
NOMBRES = {"tec21": "Modelo Tec 21 (plan 2019)", "tec26": "Modelo Tec 26 (plan 2026)"}

planes = {m: {"nombre": n, "carreras": {}} for m, n in NOMBRES.items()}
errores = []
with open(RAIZ / "planes.csv", encoding="utf-8-sig", newline="") as f:
    for i, fila in enumerate(csv.DictReader(f), start=2):
        modelo, tipo = fila["modelo"].strip().lower(), fila["tipo"].strip().lower()
        periodo = fila["periodo"].strip().upper()
        if modelo not in planes: errores.append(f"Línea {i}: modelo '{modelo}' inválido"); continue
        if tipo not in TIPOS: errores.append(f"Línea {i}: tipo '{tipo}' inválido"); continue
        if not (periodo.isdigit() or periodo == "PI" or (periodo[:1] == "T" and periodo[1:].isdigit())):
            errores.append(f"Línea {i}: periodo '{periodo}' inválido"); continue
        try: cr = float(fila["creditos"]); cr = int(cr) if cr == int(cr) else cr
        except ValueError: errores.append(f"Línea {i}: créditos inválidos"); continue
        codigo = fila["codigo"].strip()
        c = planes[modelo]["carreras"].setdefault(codigo, {"nombre": fila["carrera"].strip(), "periodos": {}})
        c["periodos"].setdefault(periodo, []).append(
            {"c": fila["clave"].strip(), "n": fila["materia"].strip(), "cr": cr, "t": tipo})

if errores:
    print("\n".join(errores)); sys.exit(1)

cab = (RAIZ / "planes.js").read_text(encoding="utf-8").split("const PLANES")[0]
(RAIZ / "planes.js").write_text(
    cab + "const PLANES = " + json.dumps(planes, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
for m, d in planes.items():
    print(f"{m}: {len(d['carreras'])} carrera(s)")
