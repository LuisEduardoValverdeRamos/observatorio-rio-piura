"""Lo que pasó en cada zona: data/impactos.json (D70) y su tabla en CSV."""

from __future__ import annotations

import csv
import io
import json
import re

from pipeline import build_site
from pipeline.settings import IMPACTS_PATH

RESULTS = {"Desborde", "Desborde y roturas", "Desborde aguas abajo", "Sin desborde", "Referencia"}
QUALITY = {"medido", "estimado", "media diaria", "sin confirmar"}
ZONE_FIELDS = {"id", "nombre", "distritos", "titulo", "estacion_referencia", "nota_referencia", "nota", "falta_saber", "filas"}
ROW_FIELDS = {"caudal", "caudal_aprox", "anio", "fecha", "tipo", "estimado", "resultado", "calidad_cifra", "resumen", "relato",
              "cifras", "donde_se_midio", "confianza", "fuentes"}
# Números escritos con letras en el relato.
WORDS = {"5": "cinco"}


def impacts() -> dict:
    return json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))


def words(text: str) -> set[str]:
    return set(re.findall(r"[\wáéíóúñü³²]+", text.lower()))


def test_every_zone_and_row_has_its_fields_and_allowed_values():
    data = impacts()
    assert [z["id"] for z in data["zonas"]] == ["bajo-piura", "ciudad", "tambogrande", "bajo-chira"]
    anchors = []
    for z in data["zonas"]:
        assert set(z) == ZONE_FIELDS, z["id"]
        # La nota de referencia tiene como mucho dos oraciones, sacadas de la nota de antes.
        sentences = [x for x in re.split(r"(?<=\.)\s+", z["nota_referencia"]) if x]
        assert 1 <= len(sentences) <= 2 and all(x in z["nota"] for x in sentences), z["id"]
        for r in z["filas"]:
            assert set(r) == ROW_FIELDS, (z["id"], r["caudal"])
            # Vacío = no se puede llenar con lo que está escrito (D70).
            assert r["resultado"] in RESULTS | {""} and r["calidad_cifra"] in QUALITY | {""}
            assert r["fuentes"] and all(s["texto"] and s["url"].startswith("https://") for s in r["fuentes"])
            anchors.append(build_site.row_anchor(z, r))
    assert len(anchors) == len(set(anchors)) == 17


def test_summaries_and_figures_come_only_from_the_story():
    for z in impacts()["zonas"]:
        for r in z["filas"]:
            assert len(r["resumen"]) <= 90, (z["id"], r["caudal"])
            assert not words(r["resumen"]) - words(r["relato"]), (z["id"], r["caudal"], words(r["resumen"]) - words(r["relato"]))
            assert len(r["cifras"]) in (0, 2, 3, 4), (z["id"], r["caudal"])
            for c in r["cifras"]:
                n = re.sub(r"^(unas|más de) | (km²|m)$", "", c["numero"])
                assert n in r["relato"] or WORDS.get(n, "@") in r["relato"], (z["id"], r["caudal"], c["numero"])


def test_open_data_csv_has_every_row(tmp_path):
    text = build_site.impacts_csv(impacts())
    rows = list(csv.DictReader(io.StringIO(text)))
    assert len(rows) == 17 and list(rows[0]) == build_site.CSV_FIELDS
    first = rows[0]
    assert first["zona"] == "Bajo Piura" and first["caudal_m3s"] == "4424" and first["ancla"] == "impactos.html#bajo-piura-4424-1998"
    assert "CAF" in first["fuentes"] and first["calidad_cifra"] == "estimado"
