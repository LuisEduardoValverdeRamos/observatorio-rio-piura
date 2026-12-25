"""D84: estación que SENAMHI dejó de publicar (Tambogrande, 23-dic-2026) y dato del PECHP cuando no hay dato al día.

Entre las 07:21 y las 12:43 del 23-dic, Tambogrande (47E0522C) dejó la lista de estaciones hidrológicas de SENAMHI
(product=MONITORING, de 144 a 143) y su serie responde «No existe una estación hidrológica con el código 47E0522C».
Su último caudal es de las 14:00 del 22-dic (269,22 m³/s); el informe del PECHP del 24-dic da 264 m³/s a las 07:00.
"""

from __future__ import annotations

import json
from copy import deepcopy
from datetime import UTC, datetime, timedelta, timezone

from pipeline import run, vigilancia
from pipeline.bulletin import text
from pipeline.client import FetchError
from pipeline.models import Latest
from pipeline.settings import load_config
from tests.test_paridad_js import HOURS, _joined, pipeline_at, site_headlines, variants
from tests.test_run import FIXTURES, NOW, FakeClient, history_root, tracker  # noqa: F401 (fixtures)

TG = "47E0522C"
SEEN = datetime(2026, 12, 23, 17, 43, tzinfo=UTC)


def test_gone_since_la_primera_corrida_en_que_falta_y_se_conserva():
    later = SEEN + timedelta(hours=5)
    listed = {"210503": {}, "47E0415A": {}}
    # Falta por primera vez: la hora de ahora.
    assert run.gone_since(TG, listed, None, SEEN) == SEEN
    assert run.gone_since(TG, listed, {"gone_since": None}, SEEN) == SEEN
    # Sigue faltando: la hora de la primera vez.
    assert run.gone_since(TG, listed, {"gone_since": SEEN.isoformat()}, later) == SEEN
    # Vuelve a la lista: nada.
    assert run.gone_since(TG, {**listed, TG: {}}, {"gone_since": SEEN.isoformat()}, later) is None
    # Sin la lista (SENAMHI no respondió o no se consultó): lo de la corrida anterior.
    assert run.gone_since(TG, {}, {"gone_since": SEEN.isoformat()}, later) == SEEN
    assert run.gone_since(TG, {}, None, later) is None
    assert run.gone_since(TG, {}, {"gone_since": "ilegible"}, later) is None


def test_fetch_stations_marca_la_que_no_esta_en_la_lista(tracker, history_root):  # noqa: F811
    cfg = load_config()
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))
    rows = [{"code": s.code, "lastDate": None} for s in cfg.stations if s.code != TG]
    client = FakeClient({
        "/stations/210503/hydrogram": payload,
        "/hydrogram": FetchError("HTTP 404"),
        "/hydrology/stations": {"status": True, "data": rows},
    })
    states = {s.code: s for s in run.fetch_stations(client, cfg, NOW, {}, tracker, False, [], [])}
    assert states[TG].gone_since == NOW
    assert all(s.gone_since is None for c, s in states.items() if c != TG)
    # La hora de la primera vez pasa de una corrida a la siguiente (previous es el latest.json anterior).
    previous = {TG: {"gone_since": SEEN.isoformat()}}
    again = {s.code: s for s in run.fetch_stations(client, cfg, NOW, previous, tracker, False, [], [])}
    assert again[TG].gone_since == SEEN


def retired(raw: dict) -> dict:
    """La copia de pruebas con Tambogrande como el 24-dic: último dato 25 h antes, fuera de la lista de SENAMHI y con el
    dato del PECHP de las 07:00 del día de la copia."""
    data = deepcopy(raw)
    gen = datetime.fromisoformat(data["generated_at_utc"].replace("Z", "+00:00"))
    lima = timezone(timedelta(hours=-5))
    s = next(x for x in data["stations"] if x["code"] == TG)
    last = (gen - timedelta(hours=25)).astimezone(lima).replace(minute=0, second=0, microsecond=0)
    series = s["series_72h"]
    keep = [p for p in series if datetime.fromisoformat(p[0]).replace(tzinfo=lima) <= last]
    s["series_72h"] = [[t, 269.22] for t, _ in keep]
    s.update(value=269.22, time_local=last.isoformat(), time_utc=last.astimezone(UTC).isoformat(), quality="stale",
             status="normal", gone_since=(gen - timedelta(hours=20)).isoformat())
    s["trend"] = {"delta_1h": None, "delta_3h": None, "delta_6h": None, "label": None}
    for link in s["downstream"]:
        link["eta_from_local"] = link["eta_to_local"] = None
    # Ñácara sin crecida reciente (la copia trae un pico de 425 m³/s que el titular contaría como agua en camino).
    nacara = next(x for x in data["stations"] if x["code"] == "47E0415A")
    nacara["series_72h"] = [[t, nacara["value"]] for t, _ in nacara["series_72h"]]
    nacara["peak_72h"] = {"value": nacara["value"], "time_local": nacara["time_local"]}
    day = gen.astimezone(lima).date().isoformat()
    s["pechp_ref"] = {"value": 264.0, "time_local": f"{day}T07:00:00-05:00", "max_24h": 274.0, "date": day}
    return data


def test_titular_y_boletin_dicen_lo_mismo_con_la_estacion_retirada():
    raw = retired(variants()["copia"])
    generated = datetime.fromisoformat(raw["generated_at_utc"].replace("Z", "+00:00"))
    cases, names = [], []
    for hours in HOURS:
        now = generated + timedelta(hours=hours)
        for kind, data in (("pipeline", pipeline_at(raw, now)), ("copia sin tocar", raw)):
            cases.append((data, now))
            names.append(f"{hours} h, {kind}")
    differences, seen = [], []
    for name, (data, now), site in zip(names, cases, site_headlines(cases)["casos"]):
        want = _joined((site["bajo"], site["river"], site.get("rain")))
        got = text.verdict(Latest.model_validate(data), now)
        seen.append(want)
        if got != want:
            differences.append(f"{name}:\n  sitio:   {want}\n  boletín: {got}")
    assert not differences, "\n".join(differences)
    assert "Hacia el Bajo Piura: sin dato reciente de Tambogrande (SENAMHI dejó de publicarla; el PECHP midió 264 m³/s a las 07:00)." in seen[0]
    # Con Ñácara también sin dato al día, las dos; al día siguiente, el PECHP con su fecha.
    assert any("sin dato reciente de Puente Ñácara y Tambogrande (SENAMHI dejó de publicarla; el PECHP midió 264 m³/s el 28 nov a las 07:00)." in h for h in seen)


def test_el_pechp_solo_si_es_posterior_al_ultimo_dato_de_senamhi():
    raw = retired(variants()["copia"])
    s = next(x for x in raw["stations"] if x["code"] == TG)
    s["gone_since"] = None
    latest = Latest.model_validate(raw)
    st = next(x for x in latest.stations if x.code == TG)
    assert text.offline_aside(st, latest.generated_at_utc) == " (el PECHP midió 264 m³/s a las 07:00)"
    # Un último dato de SENAMHI posterior a las 07:00: el del PECHP no dice nada nuevo.
    st.time_local = st.pechp_ref.time_local + timedelta(hours=1)
    assert text.offline_aside(st, latest.generated_at_utc) == ""
    st.pechp_ref = None
    assert text.offline_aside(st, latest.generated_at_utc) == ""


# ---------- Vigilancia: un correo por estación retirada ----------

GENERATED = "2026-12-25T15:20:00Z"
T0 = datetime(2026, 12, 25, 15, 20, tzinfo=UTC)


def latest_with(gone: str | None, generated: str = GENERATED) -> dict:
    return {
        "generated_at_utc": generated,
        "sources": [{"source": "senamhi_api_hydrogram", "ok": True, "last_success_utc": generated}],
        "stations": [
            {"code": "47E0415A", "name": "Puente Ñácara", "gone_since": None, "time_local": "2026-12-25T10:00:00-05:00"},
            {"code": TG, "name": "Tambogrande", "gone_since": gone, "time_local": "2026-12-22T14:00:00-05:00"},
        ],
    }


def test_vigilancia_avisa_una_vez_cuando_una_estacion_lleva_2_horas_fuera():
    gone = "2026-12-25T12:20:00Z"
    since = datetime(2026, 12, 25, 12, 20, tzinfo=UTC)
    latest = latest_with(gone)
    # Menos de 2 horas: no avisa, pero lo dice.
    failed, message = vigilancia.verdict(latest, since + timedelta(hours=1), None)
    assert not failed and "SENAMHI sigue sin publicar: Tambogrande (47E0522C)" in message
    # 2 horas: avisa, con el último dato y qué revisar.
    failed, message = vigilancia.verdict(latest, T0, None)
    assert failed
    assert message.startswith("SENAMHI dejó de publicar una estación: Tambogrande (47E0522C), desde el 25-12-2026 07:20 "
                              "(último dato: 22-12-2026 14:00).")
    assert "pipeline/config/stations.yml" in message
    # El aviso ya salió (una corrida que falló después de cumplir las 2 horas): no se repite.
    later = latest_with(gone, "2026-12-25T21:20:00Z")
    assert vigilancia.verdict(later, T0 + timedelta(hours=6), since + timedelta(hours=2, minutes=30))[0] is False
    # Un aviso anterior (de otro corte): sí sale.
    assert vigilancia.verdict(latest, T0, since - timedelta(hours=1))[0] is True
    # Sin estaciones retiradas, como antes.
    assert vigilancia.verdict(latest_with(None), T0, None)[0] is False


def test_vigilancia_con_el_sitio_cortado_el_aviso_del_corte_nombra_la_estacion():
    latest = latest_with("2026-12-25T12:20:00Z")
    failed, message = vigilancia.verdict(latest, T0 + timedelta(hours=3), None)
    assert failed and message.startswith("El sitio no se actualiza hace 3 h 0 min")
    assert message.endswith("Además, SENAMHI dejó de publicar: Tambogrande (47E0522C), desde el 25-12-2026 07:20 (último dato: 22-12-2026 14:00).")


def test_vigilancia_titulo_del_correo(tmp_path):
    path = tmp_path / "latest.json"
    path.write_text(json.dumps(latest_with("2026-12-25T12:20:00Z")), encoding="utf-8")
    args = type("A", (), {"url": None, "archivo": str(path)})()
    failed, title, _ = vigilancia.check(args, T0, None)
    assert failed and title == "Estación retirada por SENAMHI"
    failed, title, _ = vigilancia.check(args, T0 + timedelta(hours=3), None)
    assert failed and title == "Sitio desactualizado"
    # Una hora de estación ilegible no cuenta.
    bad = latest_with("ayer")
    assert vigilancia.gone_stations(bad) == []
