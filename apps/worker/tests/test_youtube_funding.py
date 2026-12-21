from unittest.mock import MagicMock

import pytest

from worker_python import youtube_funding
from worker_python.domain.youtube_failure import YoutubeTranscriptionError
from worker_python.pipeline import transcription as pipeline
from worker_python.youtube_funding import (
    YoutubeTranscriptCache,
    cached_youtube_transcriber,
    resolve_transcriptapi_key,
)


def test_user_funding_keeps_override_then_saved_key(monkeypatch):
    monkeypatch.delenv("YOUTUBE_IMPORT_FUNDING", raising=False)
    monkeypatch.delenv("TRANSCRIPTAPI_API_KEY", raising=False)
    assert resolve_transcriptapi_key(lambda: "user-key") == "user-key"
    monkeypatch.setenv("TRANSCRIPTAPI_API_KEY", "operator-key")
    assert resolve_transcriptapi_key(lambda: "user-key") == "operator-key"


def test_operator_funding_never_reads_a_saved_user_key(monkeypatch):
    monkeypatch.setenv("YOUTUBE_IMPORT_FUNDING", "operator")
    monkeypatch.delenv("TRANSCRIPTAPI_API_KEY", raising=False)
    load_user_key = MagicMock(return_value="user-key")
    assert resolve_transcriptapi_key(load_user_key) is None
    monkeypatch.setenv("TRANSCRIPTAPI_API_KEY", "operator-key")
    assert resolve_transcriptapi_key(load_user_key) == "operator-key"
    load_user_key.assert_not_called()


def test_unknown_funding_value_keeps_user_behavior(monkeypatch):
    monkeypatch.setenv("YOUTUBE_IMPORT_FUNDING", "Operator ")
    monkeypatch.delenv("TRANSCRIPTAPI_API_KEY", raising=False)
    assert resolve_transcriptapi_key(lambda: "user-key") == "user-key"


def test_cache_hit_skips_the_provider_and_miss_stores_the_result():
    store: dict[str, tuple[str, float]] = {}
    cache = YoutubeTranscriptCache(get=store.get, put=lambda vid, srt, d: store.__setitem__(vid, (srt, d)))
    fetch = MagicMock(return_value=("1\n00:00:00,000 --> 00:00:01,000\nhi\n", 1.0))
    transcribe = cached_youtube_transcriber(fetch, cache)
    assert transcribe("dQw4w9WgXcQ") == fetch.return_value
    assert transcribe("dQw4w9WgXcQ") == fetch.return_value
    fetch.assert_called_once_with("dQw4w9WgXcQ")


def test_cache_failures_do_not_fail_the_import():
    def broken(*_args):
        raise RuntimeError("cache down")
    fetch = MagicMock(return_value=("srt", 2.0))
    transcribe = cached_youtube_transcriber(fetch, YoutubeTranscriptCache(get=broken, put=broken))
    assert transcribe("dQw4w9WgXcQ") == ("srt", 2.0)


def test_without_cache_the_fetch_is_used_as_is():
    fetch = MagicMock(return_value=("srt", 2.0))
    assert cached_youtube_transcriber(fetch, None) is fetch


def test_caches_are_disabled_under_user_funding(monkeypatch):
    monkeypatch.delenv("YOUTUBE_IMPORT_FUNDING", raising=False)
    assert youtube_funding.internal_api_cache() is None
    assert youtube_funding.postgres_cache() is None


def test_internal_api_cache_sends_only_the_video_id_and_caption(monkeypatch):
    monkeypatch.setenv("YOUTUBE_IMPORT_FUNDING", "operator")
    calls = []

    def fake_call(action, payload):
        calls.append((action, payload))
        return {"cached": {"transcript": "srt", "durationSeconds": 12}} if action.endswith("get") else {"stored": True}

    import worker_python.internal_api as internal_api
    monkeypatch.setattr(internal_api, "call_internal_api", fake_call)
    cache = youtube_funding.internal_api_cache()
    assert cache is not None
    assert cache.get("dQw4w9WgXcQ") == ("srt", 12.0)
    cache.put("dQw4w9WgXcQ", "srt", 12.4)
    assert calls == [
        ("transcription/youtube-cache-get", {"youtubeVideoId": "dQw4w9WgXcQ"}),
        ("transcription/youtube-cache-put", {"youtubeVideoId": "dQw4w9WgXcQ", "transcript": "srt", "durationSeconds": 12}),
    ]


def test_missing_operator_key_is_a_retryable_provider_failure(monkeypatch):
    monkeypatch.setenv("YOUTUBE_IMPORT_FUNDING", "operator")
    with pytest.raises(YoutubeTranscriptionError) as error:
        pipeline._transcribe_youtube("dQw4w9WgXcQ", None)
    assert error.value.code == "YOUTUBE_PROVIDER_UNAVAILABLE"
    assert error.value.retryable is True


def test_missing_user_key_still_asks_for_settings(monkeypatch):
    monkeypatch.delenv("YOUTUBE_IMPORT_FUNDING", raising=False)
    with pytest.raises(YoutubeTranscriptionError) as error:
        pipeline._transcribe_youtube("dQw4w9WgXcQ", None)
    assert error.value.code == "YOUTUBE_KEY_MISSING"


def test_provider_request_carries_only_video_id_parameters_and_operator_key(monkeypatch):
    seen = []

    class Response:
        def __init__(self, body):
            self.body = body
        def __enter__(self):
            return self
        def __exit__(self, *_):
            return False
        def read(self):
            import json
            return json.dumps(self.body).encode()

    def fake_urlopen(request, timeout):
        seen.append(request)
        if "/info?" in request.full_url:
            return Response({"available_languages": [{"code": "ja", "kind": "manual"}]})
        return Response({"transcript": [{"start": 0, "duration": 1, "text": "hello"}]})

    monkeypatch.setattr(pipeline, "urlopen", fake_urlopen)
    pipeline._fetch_youtube_transcript("dQw4w9WgXcQ", "operator-key")
    for request in seen:
        query = request.full_url.split("?", 1)[1]
        params = dict(part.split("=", 1) for part in query.split("&"))
        assert set(params) <= {"video_url", "format", "include_timestamp", "language", "language_fallback"}
        assert params["video_url"] == "dQw4w9WgXcQ"
        headers = {k.lower(): v for k, v in request.header_items()}
        assert set(headers) == {"authorization", "accept"}
        assert headers["authorization"] == "Bearer operator-key"
