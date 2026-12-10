"""Registro de corridas (data/runs.json) y fuentes de una vez al día en status.json."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

from pipeline import run, runs, seed_runs
from pipeline.models import SourceStatus

NOW = datetime(2026, 12, 9, 21, 57, tzinfo=UTC)


def _status(source: str, ok: bool, when: datetime) -> SourceStatus:
    return SourceStatus(source=source, ok=ok, last_attempt_utc=when, last_success_utc=when if ok else None)


def test_record_adds_one_line_per_run_and_keeps_the_last_ones(tmp_path):
    path = tmp_path / "runs.json"
    for i in range(runs.MAX_RUNS + 5):
        runs.record(NOW + timedelta(hours=i), [_status("senamhi_api_hydrogram", i % 2 == 0, NOW + timedelta(hours=i))], path=path)
    text = path.read_text(encoding="utf-8")
    saved = json.loads(text)
    assert len(saved) == runs.MAX_RUNS
    last = runs.MAX_RUNS + 4
    assert saved[-1] == {"t": runs.stamp(NOW + timedelta(hours=last)), "ok": {"senamhi_api_hydrogram": last % 2 == 0}}
    assert saved[0]["t"] == (NOW + timedelta(hours=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    # Una corrida por línea: el commit de cada hora cambia pocas líneas.
    assert text.count("\n") == runs.MAX_RUNS + 2 and text.endswith("]\n")


def test_offline_run_is_not_recorded(tmp_path):
    path = tmp_path / "runs.json"
    assert runs.record(NOW, [_status("senamhi_api_hydrogram", True, NOW)], offline=True, path=path) == []
    assert not path.exists()


def test_run_lists_only_the_sources_consulted_in_it():
    yesterday = NOW - timedelta(hours=14)
    sources = [_status("senamhi_api_hydrogram", False, NOW), _status("senamhi_api_lluvia_diaria", True, yesterday)]
    assert runs.entry(NOW, sources) == {"t": "2026-12-09T21:57:00Z", "ok": {"senamhi_api_hydrogram": False}}


def test_broken_runs_file_counts_as_empty(tmp_path):
    path = tmp_path / "runs.json"
    path.write_text("[{", encoding="utf-8")
    assert runs.load(path) == []
    path.write_text('[{"t": "2026-12-09T21:57:00Z"}, 3, {"x": 1}]', encoding="utf-8")
    assert runs.load(path) == [{"t": "2026-12-09T21:57:00Z"}]
    runs.record(NOW + timedelta(hours=1), [], path=path)
    assert [r["t"] for r in runs.load(path)] == ["2026-12-09T21:57:00Z", "2026-12-09T22:57:00Z"]


def test_daily_rain_source_keeps_its_last_query_in_hourly_runs(tmp_path, monkeypatch):
    # La lluvia del día se consulta una vez al día: en las demás corridas sigue con la hora de su consulta.
    status = tmp_path / "status.json"
    morning = NOW - timedelta(hours=10)
    status.write_text(json.dumps({"sources": [
        _status("senamhi_api_lluvia_diaria", True, morning).model_dump(mode="json"),
        _status("fuente_retirada", True, morning).model_dump(mode="json"),
    ]}), encoding="utf-8")
    monkeypatch.setattr(run, "STATUS_PATH", status)
    tracker = run.SourceTracker(NOW)
    tracker.record("senamhi_api_hydrogram", True)
    names = [s.source for s in tracker.all()]
    assert names == ["senamhi_api_hydrogram", "senamhi_api_lluvia_diaria"]
    assert tracker.all()[1].last_attempt_utc == morning
    # Si se consultó en esta corrida, vale lo de ahora.
    tracker.record("senamhi_api_lluvia_diaria", False, "sin respuesta")
    assert [s.ok for s in tracker.all()] == [True, False]


def test_seed_reads_status_or_latest_of_each_commit():
    status = json.dumps({"generated_at_utc": "2026-12-08T22:20:05+00:00", "sources": [
        {"source": "senamhi_api_hydrogram", "ok": True, "last_attempt_utc": "2026-12-08T22:20:05Z"},
        {"source": "pechp_csv", "ok": False, "last_attempt_utc": "2026-12-08T22:20:05Z"},
        {"source": "senamhi_api_lluvia_diaria", "ok": True, "last_attempt_utc": "2026-12-08T11:20:00Z"},
    ]}).encode()
    assert seed_runs.run_from(status, None) == {"t": "2026-12-08T22:20:05Z", "ok": {"senamhi_api_hydrogram": True, "pechp_csv": False}}
    latest = json.dumps({"generated_at_utc": "2026-12-09T16:57:00+00:00"}).encode()
    assert seed_runs.run_from(None, latest) == {"t": "2026-12-09T16:57:00Z"}
    assert seed_runs.run_from(b"{", latest) == {"t": "2026-12-09T16:57:00Z"}
    assert seed_runs.run_from(None, None) is None
    # Al unir, lo que ya estaba en runs.json gana sobre lo sembrado.
    merged = runs.merge([{"t": "2026-12-09T16:57:00Z"}], [{"t": "2026-12-09T16:57:00Z", "ok": {"x": True}}])
    assert merged == [{"t": "2026-12-09T16:57:00Z", "ok": {"x": True}}]
