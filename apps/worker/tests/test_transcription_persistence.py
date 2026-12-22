from __future__ import annotations

import os
import uuid
from pathlib import Path
from unittest.mock import MagicMock

import psycopg
import pytest
from psycopg import sql
from psycopg.rows import dict_row

from worker_python.tasks import transcription

ORIGINAL = "1\n00:00:00,000 --> 00:00:01,000\nOriginal"
GENERATED = "1\n00:00:00,000 --> 00:00:01,000\nGenerated"
EDITED = "1\n00:00:00,000 --> 00:00:01,000\nUser correction"


@pytest.fixture
def transcription_db(monkeypatch):
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        pytest.skip("DATABASE_URL is required for PostgreSQL integration tests")
    schema = f"transcription_{uuid.uuid4().hex}"
    with psycopg.connect(database_url, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            admin.execute(sql.SQL("""
                CREATE TABLE {}.videos (
                    id bigint PRIMARY KEY, user_id text, title text, transcript text,
                    status text, source_type text, file text, youtube_video_id text,
                    error_message text DEFAULT '', transcription_language varchar(3)
                )
            """).format(sql.Identifier(schema)))

            def connect():
                return psycopg.connect(database_url, options=f"-csearch_path={schema}", row_factory=dict_row)

            with connect() as conn:
                migration = Path(__file__).resolve().parents[2] / "api/drizzle/0069_colossal_lifeguard.sql"
                conn.execute(migration.read_text().replace('"public"."videos"', '"videos"'))
                conn.execute("""
                    INSERT INTO videos (id, user_id, title, transcript, status, source_type, file, youtube_video_id, error_message) VALUES
                        (42, 'owner', 'Video', %s, 'processing', 'uploaded', 'video.mp4', '', '')
                """, (ORIGINAL,))
            monkeypatch.setattr(transcription, "db_connection", connect)
            yield connect
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


@pytest.mark.parametrize("failure", [None, "provider", "quota"])
@pytest.mark.parametrize("change", ["none", "edited", "cleared", "deleted", "superseded", "handoff", "metadata"])
def test_transcription_completion_preserves_concurrent_changes(transcription_db, monkeypatch, change, failure):
    def generate(*_args, **_kwargs):
        with transcription_db() as conn:
            if change in ("edited", "cleared"):
                conn.execute("UPDATE videos SET transcript = %s WHERE id = 42", (EDITED if change == "edited" else "",))
            elif change == "deleted":
                conn.execute("DELETE FROM videos WHERE id = 42")
            elif change in ("superseded", "handoff"):
                conn.execute("UPDATE videos SET transcript = %s, status = %s WHERE id = 42",
                             (EDITED, "completed" if change == "superseded" else "indexing"))
            elif change == "metadata":
                conn.execute("UPDATE videos SET title = 'Edited title' WHERE id = 42")
        if failure == "provider":
            raise RuntimeError("Provider unavailable")
        if failure == "quota":
            raise transcription.ProcessingQuotaExceededError("Quota exceeded")
        return GENERATED

    provider = MagicMock(side_effect=generate)
    enqueue = MagicMock()
    monkeypatch.setattr(transcription, "run_transcription", provider)
    monkeypatch.setattr(transcription, "_enqueue_indexing", enqueue)
    if change in ("none", "metadata") and failure == "provider":
        with pytest.raises(transcription.TranscriptionExecutionFailedError, match="Provider unavailable"):
            transcription.transcribe_video(42, job_id="transcribe-job")
    else:
        transcription.transcribe_video(42, job_id="transcribe-job")
    provider.assert_called_once()
    with transcription_db() as conn:
        row = conn.execute("SELECT transcript, status FROM videos WHERE id = 42").fetchone()
        if change == "metadata":
            assert conn.execute("SELECT title FROM videos WHERE id = 42").fetchone()["title"] == "Edited title"
        if change in ("none", "metadata") and failure:
            assert conn.execute("SELECT error_message FROM videos WHERE id = 42").fetchone()["error_message"]
    if change in ("none", "metadata"):
        assert row == {"transcript": ORIGINAL if failure else GENERATED, "status": "error" if failure else "indexing"}
        if failure:
            enqueue.assert_not_called()
        else:
            enqueue.assert_called_once_with(42, "transcribe-job")
    elif change == "handoff":
        assert row == {"transcript": EDITED, "status": "indexing"}
        enqueue.assert_called_once_with(42, "transcribe-job")
    else:
        assert row == (None if change == "deleted" else {
            "transcript": "" if change == "cleared" else EDITED,
            "status": "completed",
        })
        # API edits already enqueue their own reindex atomically. Do not replace
        # that work with another paid indexing job for a discarded transcript.
        enqueue.assert_not_called()


@pytest.mark.parametrize("original", [None, ""])
def test_first_transcription_persists_subtitles_and_schedules_indexing(transcription_db, monkeypatch, original):
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET transcript = %s, status = 'pending' WHERE id = 42", (original,))
    monkeypatch.setattr(transcription, "run_transcription", MagicMock(return_value=GENERATED))
    enqueue = MagicMock()
    monkeypatch.setattr(transcription, "_enqueue_indexing", enqueue)
    transcription.transcribe_video(42, job_id="transcribe-job")
    with transcription_db() as conn:
        assert conn.execute("SELECT transcript, status FROM videos WHERE id = 42").fetchone() == {
            "transcript": GENERATED, "status": "indexing",
        }
    enqueue.assert_called_once_with(42, "transcribe-job")


@pytest.mark.parametrize('save_failure', [False, True])
def test_segmented_quota_failure_transition_and_save_share_transaction(transcription_db, monkeypatch, save_failure):
    from worker_python.tasks import segmented_transcription
    from worker_python.domain.transcription_checkpoints import TranscriptionQuotaError
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET status='pending', transcript=NULL WHERE id=42")
    monkeypatch.setattr(transcription, 'heavy_pipeline_enabled', lambda: True)
    monkeypatch.setattr(segmented_transcription, 'start_uploaded_transcription', MagicMock(side_effect=TranscriptionQuotaError('quota detail')))
    if save_failure:
        monkeypatch.setattr(transcription, 'finish_transcription', MagicMock(side_effect=RuntimeError('save failed')))
        with pytest.raises(RuntimeError, match='save failed'):
            transcription.transcribe_video(42)
    else:
        transcription.transcribe_video(42)
    with transcription_db() as conn:
        row = conn.execute('SELECT status, error_message FROM videos WHERE id=42').fetchone()
    assert row == {'status': 'pending' if save_failure else 'error', 'error_message': '' if save_failure else 'quota detail'}


def test_onprem_youtube_rejected_before_loading_credentials_or_provider(transcription_db, monkeypatch):
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET status='pending', transcript=NULL, source_type='youtube' WHERE id=42")
    monkeypatch.setenv('DEPLOYMENT_EDITION', 'onprem')
    monkeypatch.setattr(transcription, 'heavy_pipeline_enabled', lambda: False)
    credentials = MagicMock(side_effect=AssertionError('credentials must not be read'))
    provider = MagicMock(side_effect=AssertionError('provider must not be called'))
    monkeypatch.setattr(transcription, '_load_searchapi_key', credentials)
    monkeypatch.setattr(transcription, 'run_transcription', provider)
    transcription.transcribe_video(42)
    credentials.assert_not_called()
    provider.assert_not_called()
    with transcription_db() as conn:
        assert conn.execute('SELECT status, error_message FROM videos WHERE id=42').fetchone() == {
            'status': 'error', 'error_message': 'YOUTUBE_DISABLED',
        }


def test_youtube_generations_fence_stale_begin_finish_and_queued_delivery(transcription_db, monkeypatch):
    from worker_python.video_sql import get_video_for_task, begin_youtube_transcription, finish_transcription
    generation = str(uuid.uuid4())
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET source_type='youtube',status='pending',file='',youtube_video_id='abcdefghijk' WHERE id=42")
        old = get_video_for_task(conn, 42, include_transcript=False)
        assert begin_youtube_transcription(conn, old)
        assert finish_transcription(conn, old, transcript=None, error_message='YOUTUBE_PROVIDER_UNAVAILABLE') == 'error'
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET status='pending' WHERE id=42")
        conn.execute("UPDATE video_youtube_recovery SET generation=%s,automatic_attempts=0,automatic_retry_pending=false WHERE video_id=42", (generation,))
    with transcription_db() as conn:
        current = get_video_for_task(conn, 42, include_transcript=False)
        assert current.retry_generation == generation
        assert begin_youtube_transcription(conn, current)
        assert not begin_youtube_transcription(conn, old)
        assert finish_transcription(conn, old, transcript=GENERATED) is None
        assert finish_transcription(conn, old, transcript=None, error_message='TRANSCRIPTION_FAILED') is None
        assert conn.execute("SELECT transcript,status FROM videos WHERE id=42").fetchone() == {'transcript': ORIGINAL, 'status': 'processing'}
    provider = MagicMock()
    monkeypatch.setattr(transcription, 'run_transcription', provider)
    transcription.transcribe_video(42, job_id='superseded-delivery')
    provider.assert_not_called()
    with transcription_db() as conn:
        assert finish_transcription(conn, current, transcript=GENERATED) == 'indexing'


def test_youtube_automatic_recovery_stops_after_five_executions(transcription_db, monkeypatch):
    from worker_python.domain.youtube_failure import YoutubeTranscriptionError
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET source_type='youtube',status='pending',file='',youtube_video_id='abcdefghijk' WHERE id=42")
    monkeypatch.setattr(transcription, '_load_searchapi_key', lambda _user: None)
    monkeypatch.setattr(transcription, 'run_transcription', MagicMock(side_effect=YoutubeTranscriptionError('YOUTUBE_PROVIDER_UNAVAILABLE', 'Temporary provider failure', retryable=True)))
    for attempt in range(1, 6):
        if attempt < 5:
            with pytest.raises(transcription.TranscriptionExecutionFailedError):
                transcription.transcribe_video(42, job_id='automatic-delivery')
        else:
            transcription.transcribe_video(42, job_id='automatic-delivery')
        with transcription_db() as conn:
            assert conn.execute("SELECT automatic_attempts,automatic_retry_pending FROM video_youtube_recovery WHERE video_id=42").fetchone() == {'automatic_attempts': attempt, 'automatic_retry_pending': attempt < 5}
            assert conn.execute("SELECT transcript,status,error_message FROM videos WHERE id=42").fetchone() == {'transcript': ORIGINAL, 'status': 'error', 'error_message': 'YOUTUBE_PROVIDER_UNAVAILABLE'}

    # A queue redelivery after the final acknowledgement failed must not call the provider again.
    transcription.transcribe_video(42, job_id='automatic-delivery')
    assert transcription.run_transcription.call_count == 5
    with transcription_db() as conn:
        from worker_python.video_sql import begin_youtube_transcription, get_video_for_task
        current = get_video_for_task(conn, 42, include_transcript=False)
        assert begin_youtube_transcription(conn, current) is False


def test_recovery_job_identity_reaches_provider_and_index_handoff(transcription_db, monkeypatch):
    generation = str(uuid.uuid4())
    with transcription_db() as conn:
        conn.execute("UPDATE videos SET source_type='youtube',status='pending',file='',youtube_video_id='abcdefghijk' WHERE id=42")
        conn.execute("INSERT INTO video_youtube_recovery(video_id,generation) VALUES(42,%s)", (generation,))
    monkeypatch.setattr(transcription, '_load_searchapi_key', lambda _user: None)
    provider = MagicMock(return_value=GENERATED)
    enqueue = MagicMock(return_value='delivered')
    monkeypatch.setattr(transcription, 'run_transcription', provider)
    monkeypatch.setattr(transcription, 'enqueue_job', enqueue)
    transcription.transcribe_video(42, job_id=f'yt-retry:{generation}:{generation}')
    provider.assert_called_once()
    assert enqueue.call_args.args == ('index_video_transcript', {'video_id': 42})
    assert enqueue.call_args.kwargs['job_id'].startswith(f'yt-retry:{generation}:')
    with transcription_db() as conn:
        assert conn.execute('SELECT transcript,status FROM videos WHERE id=42').fetchone() == {'transcript': GENERATED, 'status': 'indexing'}
