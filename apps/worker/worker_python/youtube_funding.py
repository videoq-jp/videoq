"""Who pays TranscriptAPI for YouTube imports, and the shared caption cache (#2174).

`YOUTUBE_IMPORT_FUNDING=operator` makes the worker use VideoQ's `TRANSCRIPTAPI_API_KEY`
only and reuse captions fetched earlier. Any other value keeps the historical behavior:
the operator override key when configured, otherwise the importing user's saved key.
The API reads the same setting, so both must change together on the effective date.
"""
from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass

from worker_python.env import env_str

logger = logging.getLogger(__name__)


def youtube_import_funding() -> str:
    return "operator" if (env_str("YOUTUBE_IMPORT_FUNDING") or "").strip() == "operator" else "user"


def resolve_transcriptapi_key(load_user_key: Callable[[], str | None]) -> str | None:
    """Return the key to call TranscriptAPI with; never read a user key under operator funding."""
    override = (env_str("TRANSCRIPTAPI_API_KEY") or "").strip()
    if youtube_import_funding() == "operator":
        return override or None
    return override or load_user_key()


@dataclass(frozen=True)
class YoutubeTranscriptCache:
    """Read and write captions by YouTube video ID; failures never fail an import."""
    get: Callable[[str], tuple[str, float] | None]
    put: Callable[[str, str, float], None]


def cached_youtube_transcriber(
    fetch: Callable[[str], tuple[str, float]],
    cache: YoutubeTranscriptCache | None,
) -> Callable[[str], tuple[str, float]]:
    """Wrap a TranscriptAPI fetch so a fresh cached caption avoids a provider request."""
    if cache is None:
        return fetch

    def transcribe(youtube_video_id: str) -> tuple[str, float]:
        try:
            hit = cache.get(youtube_video_id)
        except Exception:  # noqa: BLE001 - the cache is an optimization only
            logger.warning("YouTube caption cache read failed; fetching from TranscriptAPI")
            hit = None
        if hit is not None:
            logger.info("YouTube caption cache hit")
            return hit
        transcript, duration = fetch(youtube_video_id)
        try:
            cache.put(youtube_video_id, transcript, duration)
        except Exception:  # noqa: BLE001
            logger.warning("YouTube caption cache write failed; continuing without caching")
        return transcript, duration

    return transcribe


def internal_api_cache() -> YoutubeTranscriptCache | None:
    """Cache through the signed worker API (D1/cloud persistence)."""
    if youtube_import_funding() != "operator":
        return None
    from worker_python.internal_api import call_internal_api

    def get(youtube_video_id: str) -> tuple[str, float] | None:
        cached = call_internal_api("transcription/youtube-cache-get", {"youtubeVideoId": youtube_video_id}).get("cached")
        if not isinstance(cached, dict) or not isinstance(cached.get("transcript"), str):
            return None
        return cached["transcript"], float(cached.get("durationSeconds", 0))

    def put(youtube_video_id: str, transcript: str, duration: float) -> None:
        call_internal_api("transcription/youtube-cache-put", {
            "youtubeVideoId": youtube_video_id, "transcript": transcript,
            "durationSeconds": max(0, int(round(duration))),
        })

    return YoutubeTranscriptCache(get=get, put=put)


def postgres_cache() -> YoutubeTranscriptCache | None:
    """Cache in PostgreSQL directly (self-hosted persistence)."""
    if youtube_import_funding() != "operator":
        return None
    from worker_python.db import db_connection
    from worker_python.domain.youtube_cache import CACHE_TTL_DAYS

    def get(youtube_video_id: str) -> tuple[str, float] | None:
        with db_connection() as conn:
            row = conn.execute(
                "SELECT transcript, duration_seconds FROM youtube_transcript_cache "
                "WHERE youtube_video_id = %s AND fetched_at >= now() - make_interval(days => %s)",
                (youtube_video_id, CACHE_TTL_DAYS),
            ).fetchone()
        return (row["transcript"], float(row["duration_seconds"])) if row else None

    def put(youtube_video_id: str, transcript: str, duration: float) -> None:
        with db_connection() as conn:
            conn.execute(
                "INSERT INTO youtube_transcript_cache (youtube_video_id, transcript, duration_seconds, fetched_at) "
                "VALUES (%s, %s, %s, now()) ON CONFLICT (youtube_video_id) DO UPDATE SET "
                "transcript = EXCLUDED.transcript, duration_seconds = EXCLUDED.duration_seconds, fetched_at = EXCLUDED.fetched_at",
                (youtube_video_id, transcript, max(0, int(round(duration)))),
            )

    return YoutubeTranscriptCache(get=get, put=put)
