SELECT category, count(*) AS videos
FROM (
  SELECT CASE
    WHEN youtube_description_fetched_at IS NOT NULL THEN 'data_api'
    WHEN trim(description) = '' AND youtube_description_pending_at IS NOT NULL THEN 'awaiting_fetch'
    WHEN trim(description) = '' THEN 'empty'
    WHEN replace(description, '--- YouTube: https://www.youtube.com/watch?v=' || youtube_video_id || ' ---', '') <> description THEN 'manual_and_imported'
    WHEN managed_by_lms OR uploaded_at < '2026-12-05T18:32:19.000Z' THEN 'manual_only'
    ELSE 'imported_or_manual'
  END AS category
  FROM videos
  WHERE source_type = 'youtube'
) AS classified
GROUP BY category
ORDER BY category;
