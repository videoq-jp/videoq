"""Shared SQL helpers for video rows."""

from __future__ import annotations

from typing import Any

import psycopg

from worker_python.video_status import VideoStatus
from worker_python.domain.video_processing import (
    VideoRow, ProcessingReservationResult, processing_quota_allowed,
    processing_reservation_denied, processing_reservation_reused, processing_usage,
    require_transcription_fingerprint, transcription_completion, validate_processing_seconds,
)
from worker_python.video_policy_sql import VIDEO_POLICY_SQL


def _row_to_video(row: dict[str, Any]) -> VideoRow:
    file_val = row.get("file")
    return VideoRow(
        id=int(row["id"]),
        # users.id is a UUID text PK (migration 0006); int() would raise ValueError.
        user_id=str(row["user_id"]),
        title=row["title"],
        transcript=row.get("transcript") or None,
        status=row["status"],
        source_type=row.get("source_type") or "uploaded",
        file_key=file_val if file_val else None,
        youtube_video_id=row.get("youtube_video_id") or None,
        transcript_hash=row.get("transcript_hash"),
        transcription_language=row.get("transcription_language"),
    )


def get_video_for_task(
    conn: psycopg.Connection[Any], video_id: int, *, include_transcript: bool = True
) -> VideoRow | None:
    # Transcription and its delivery retries only need metadata. Keep the large
    # existing transcript in PostgreSQL unless the caller needs to index it.
    transcript_column = (
        "transcript" if include_transcript
        else "NULL AS transcript, md5(COALESCE(transcript, '')) AS transcript_hash"
    )
    row = conn.execute(
        f"""
        SELECT id, user_id, title, {transcript_column}, status, source_type,
               file, youtube_video_id, transcription_language
          FROM videos
         WHERE id = %s
        """,
        (video_id,),
    ).fetchone()
    if row is None:
        return None
    video = _row_to_video(row)
    if video.source_type == "youtube":
        recovery = conn.execute("SELECT generation,automatic_attempts FROM video_youtube_recovery WHERE video_id=%s", (video_id,)).fetchone()
        if recovery:
            video.retry_generation = recovery["generation"] or None
            video.automatic_attempts = int(recovery["automatic_attempts"])
    return video


def reserve_processing_seconds(
    conn: psycopg.Connection[Any], video_id: int, seconds: int
) -> ProcessingReservationResult:
    """Reserve monthly processing usage once per video under one row lock."""
    validate_processing_seconds(seconds)

    video = conn.execute(
        """
        SELECT user_id, processing_seconds
          FROM videos
         WHERE id = %s
         FOR UPDATE
        """,
        (video_id,),
    ).fetchone()
    if processing_reservation_reused(video_id, None if video is None else int(video.get("processing_seconds") or 0)):
        return ProcessingReservationResult(allowed=True)

    user_id = str(video["user_id"])
    reset_period = """usage_period_start IS NULL
        OR date_trunc('month', usage_period_start, 'UTC') <> date_trunc('month', now(), 'UTC')"""
    usage = processing_usage(reset_period, 'used_processing_seconds', '%s', 'used_ai_answers',
                             'usage_period_start', 'now()', VIDEO_POLICY_SQL)
    allowed = processing_quota_allowed('is_over_quota IS NOT TRUE', usage.current_seconds,
                                       'processing_limit_minutes::bigint', '%s', VIDEO_POLICY_SQL)
    reserved = conn.execute(
        f"""
        UPDATE users
           SET used_processing_seconds = {usage.next_seconds},
               used_ai_answers = {usage.next_ai_answers},
               usage_period_start = {usage.next_period_start}
         WHERE id = %s AND {allowed}
        RETURNING used_processing_seconds
        """,
        (seconds, seconds, user_id, seconds),
    ).fetchone()
    if reserved is None:
        state = conn.execute(
            """
            SELECT processing_limit_minutes
              FROM users
             WHERE id = %s
            """,
            (user_id,),
        ).fetchone()
        limit = None if state is None else state.get("processing_limit_minutes")
        return processing_reservation_denied(None if limit is None else int(limit))

    conn.execute(
        "UPDATE videos SET processing_seconds = %s WHERE id = %s",
        (seconds, video_id),
    )
    return ProcessingReservationResult(allowed=True)


def transition_video_status(
    conn: psycopg.Connection[Any],
    video_id: int,
    from_status: VideoStatus | str,
    to_status: VideoStatus | str,
    *,
    error_message: str = "",
) -> bool:
    from_val = (
        from_status.value if isinstance(from_status, VideoStatus) else from_status
    )
    to_val = to_status.value if isinstance(to_status, VideoStatus) else to_status
    cur = conn.execute(
        """
        UPDATE videos
           SET status = %s,
               error_message = %s
         WHERE id = %s AND status = %s
        """,
        (to_val, error_message, video_id, from_val),
    )
    return cur.rowcount > 0


def begin_youtube_transcription(conn: psycopg.Connection[Any], video: VideoRow) -> bool:
    """Claim the current generation and count the delivery in one transaction."""
    row = conn.execute(
        """
        WITH target AS (
            SELECT id FROM videos WHERE id=%(video_id)s AND user_id=%(user_id)s
              AND source_type='youtube' AND status=%(status)s
              AND NULLIF(file,'') IS NOT DISTINCT FROM %(file)s
              AND coalesce((SELECT generation FROM video_youtube_recovery WHERE video_id=videos.id),'')=%(generation)s
              AND coalesce((SELECT automatic_attempts FROM video_youtube_recovery WHERE video_id=videos.id),0)<5
            FOR UPDATE
        ), started AS (
            UPDATE videos SET status='processing',error_message='' FROM target
            WHERE videos.id=target.id RETURNING videos.id
        )
        INSERT INTO video_youtube_recovery(video_id,generation,automatic_attempts)
        SELECT id,%(generation)s,1 FROM started
        ON CONFLICT(video_id) DO UPDATE SET
          automatic_attempts=video_youtube_recovery.automatic_attempts+1,
          automatic_retry_pending=false
        RETURNING video_id
        """,
        {"video_id": video.id, "user_id": video.user_id, "status": video.status,
         "file": video.file_key or None, "generation": video.retry_generation or ""},
    ).fetchone()
    return row is not None


def finish_transcription(
    conn: psycopg.Connection[Any],
    video: VideoRow,
    *,
    transcript: str | None,
    error_message: str = "",
) -> str | None:
    """Finish only the current processing attempt; preserve intervening edits.

    API subtitle edits already enqueue their own reindex. A changed transcript
    therefore completes without another automatic indexing job, including a
    deliberate clear. Existing state changes and deletions are left alone.
    """
    require_transcription_fingerprint(video.transcript_hash)
    completion = transcription_completion("target.status = 'processing'",
        'target.transcript_hash = %(original_hash)s', '%(transcript)s::text IS NOT NULL',
        '%(error_message)s', VIDEO_POLICY_SQL)
    generation_fence = "AND coalesce((SELECT generation FROM video_youtube_recovery WHERE video_id=videos.id),'')=%(retry_generation)s" if video.source_type == "youtube" else ""
    row = conn.execute(
        f"""
        WITH target AS (
            SELECT id, status, md5(COALESCE(transcript, '')) AS transcript_hash
              FROM videos WHERE id = %(video_id)s {generation_fence} FOR UPDATE
        ), saved AS (
            UPDATE videos
               SET transcript = CASE WHEN {completion.save_transcript} THEN %(transcript)s ELSE videos.transcript END,
                   status = {completion.status},
                   error_message = {completion.error}
              FROM target
             WHERE videos.id = target.id AND {completion.allowed}
            RETURNING videos.status
        )
        SELECT COALESCE(saved.status, target.status) AS status
          FROM target LEFT JOIN saved ON true
        """,
        {
            "video_id": video.id, "original_hash": video.transcript_hash,
            "transcript": transcript, "error_message": error_message, "retry_generation": video.retry_generation or "",
        },
    ).fetchone()
    if row is not None and video.source_type == "youtube":
        conn.execute("""UPDATE video_youtube_recovery SET automatic_retry_pending=
            (%s IN ('YOUTUBE_PROVIDER_UNAVAILABLE','TRANSCRIPTION_FAILED') AND automatic_attempts<5 AND %s='error')
            WHERE video_id=%s AND generation=%s""", (error_message, row["status"], video.id, video.retry_generation or ""))
    return row["status"] if row else None
