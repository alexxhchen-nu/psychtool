import sqlite3

from fastapi.testclient import TestClient

from psychtool.config import Config
from psychtool.core.egress import get_egress_request, prepare_egress_request
from psychtool.core.ingest import parse_upload
from psychtool.core.redact import redact_parts, restore_text
from psychtool.server.app import create_app
from psychtool.store.sqlite_store import SqliteStore, _SCHEMA_VERSION
from tests.conftest import build_client


def test_text_upload_is_local_and_flags_identifiers(tmp_path, monkeypatch):
    db_path = tmp_path / "psychtool.db"
    store = SqliteStore(db_path)
    store.create_case("case-a")
    monkeypatch.setenv("PSYCHTOOL_DB_PATH", str(db_path))
    client = build_client(create_app())
    # R2-AC3: the first file upload needs the per-case confirmation.
    assert client.post(
        "/api/workspaces/case-a/synthetic-confirmation"
    ).status_code == 200
    response = client.post(
        "/api/workspaces/case-a/materials",
        data={"material_id": "intake", "title": "Intake", "provider": "self", "date": "2026-11-08"},
        files={"file": ("notes.txt", b"Call 312-555-0142.\n\nSleep changed.", "text/plain")},
    )
    assert response.status_code == 200
    assert response.json()["requires_human_review"] is True
    assert any(hit["category"] == "telephone" for hit in response.json()["identifier_findings"])
    material = store.case("case-a").list_materials()[0]
    assert len(material.passages) == 2
    # Source text stays original so a verbatim quote can match it. The phone
    # is not returned inside the finding payload.
    assert "312-555-0142" in material.passages[0].text
    assert material.date == "2026-11-08"
    assert "token_map" not in response.json()
    assert "value" not in response.json()["identifier_findings"][0]
    token_map = store.case("case-a").get_material_token_map(material.id, material.version)
    assert "312-555-0142" in token_map.values()
    assert "2026-11-08" in token_map.values()
    parts = [
        material.title,
        material.provider,
        material.date,
        material.passages[0].text,
        material.passages[1].text,
    ]
    redacted, recomputed = redact_parts(parts)
    assert recomputed == token_map
    assert [restore_text(part, token_map) for part in redacted] == parts
    for row in store.list_audit_entries():
        visible = " ".join(
            str(row[name]) for name in row.keys() if name != "content_hash"
        )
        assert "312-555-0142" not in visible
        assert "token_map" not in visible


def test_sqlite_ingest_keeps_verbatim_source_and_local_token_map(tmp_path, monkeypatch):
    db_path = tmp_path / "psychtool.db"
    store = SqliteStore(db_path)
    store.create_case("case-a")
    monkeypatch.setenv("PSYCHTOOL_DB_PATH", str(db_path))
    client = build_client(create_app())
    assert client.post("/api/workspaces/case-a/synthetic-confirmation").status_code == 200
    response = client.post(
        "/api/workspaces/case-a/materials",
        data={
            "material_id": "score",
            "title": "Score note",
            "provider": "self",
            "date": "2026-11-24",
        },
        files={"file": ("notes.txt", b"Score 12345 on 2026-11-08.\n", "text/plain")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["material"]["date"] == "2026-11-24"
    assert body["material"]["passages"][0]["text"] == "Score 12345 on 2026-11-08."
    assert "token_map" not in body
    assert all("value" not in hit for hit in body["identifier_findings"])

    evidence = client.get("/api/workspaces/case-a/evidence").json()
    quotes = [item["quote"] for item in evidence["items"]]
    assert any("12345" in quote and "2026-11-08" in quote for quote in quotes)
    assert all("[[ZIP_" not in quote and "[[DATE_" not in quote for quote in quotes)

    token_map = store.case("case-a").get_material_token_map("score", 1)
    assert "12345" in token_map.values()
    assert "2026-11-08" in token_map.values()
    assert "2026-11-24" in token_map.values()
    parts = [
        body["material"]["title"],
        body["material"]["provider"],
        body["material"]["date"],
        body["material"]["passages"][0]["text"],
    ]
    redacted, recomputed = redact_parts(parts)
    assert recomputed == token_map
    assert [restore_text(part, token_map) for part in redacted] == parts

    case = store.case("case-a")
    request = prepare_egress_request(
        case,
        prompt="Score 12345 on 2026-11-08. Call 312-555-0142.",
        purpose="draft_generation",
        config=Config(
            base_url="http://127.0.0.1:9/v1",
            model="local-model",
            data_tier="synthetic",
        ),
        source_refs=[],
    )
    preview = request.envelope.messages[0]["content"]
    assert "12345" not in preview
    assert "312-555-0142" not in preview
    assert "2026-11-08" not in preview
    loaded = get_egress_request(case, request.request_id)
    assert "token_map" not in loaded.model_dump()
    raw = sqlite3.connect(db_path)
    envelope = raw.execute("SELECT envelope FROM egress_requests").fetchone()[0]
    audit_blob = " ".join(
        " ".join("" if value is None else str(value) for value in row)
        for row in raw.execute(
            "SELECT action, object_type, object_id, destination, value FROM audit_log"
        )
    )
    raw.close()
    assert "token_map" not in envelope
    assert "312-555-0142" not in envelope
    assert "12345" not in envelope
    assert "312-555-0142" not in audit_blob
    assert "12345" not in audit_blob


def test_v8_database_gains_material_token_map_table(tmp_path):
    path = tmp_path / "v8.db"
    store = SqliteStore(path)
    store.create_case("case-a")
    connection = store._connect()
    connection.close()
    store._local.connection = None
    raw = sqlite3.connect(path)
    raw.execute("DROP TABLE material_token_maps")
    raw.execute("PRAGMA user_version = 8")
    raw.commit()
    raw.close()

    upgraded = SqliteStore(path)
    opened = upgraded._connect()
    tables = {
        row[0]
        for row in opened.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }
    assert "material_token_maps" in tables
    assert opened.execute("PRAGMA user_version").fetchone()[0] == _SCHEMA_VERSION
    assert upgraded.case_exists("case-a")


def test_upload_rejects_unsupported_extension():
    try:
        parse_upload("script.exe", b"hello")
    except ValueError as exc:
        assert "unsupported" in str(exc)
    else:
        raise AssertionError("unsupported upload accepted")
