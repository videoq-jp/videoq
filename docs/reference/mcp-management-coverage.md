# MCP management coverage

Source audit: 2026-12-05. This describes the server implementation, not a claim
that a connected client's cached tool list has already refreshed. Mutations need
the existing authenticated user's write permission. Resource ownership is checked
by the same application services used by the Web API.

## Tags after video registration

1. `list_tags` and `get_video` read the current catalog and video tags.
2. `create_tag({name, color?})` creates a tag; color defaults to `gray`. Names are
   trimmed, limited to 50 characters, and unique per owner. Repeating creation
   with an existing name returns `CONFLICT`, not another tag. Read `list_tags`
   after an uncertain response. This is not an idempotency-key creation API.
3. `update_tag({tag_id, name?, color?})` renames and/or recolors a tag
   **everywhere it is attached** and returns the persisted tag. At least one of
   `name` or `color` (a ChipLabel palette name) is required. It does not change
   video membership.
4. `add_tags_to_video({video_id, tag_ids})` adds up to 100 owned tag IDs, preserves
   other attachments, ignores duplicate IDs/relationships, and returns current
   video metadata including tags.
5. `remove_tag_from_video({video_id, tag_id})` removes only that video's attachment.
   It does not delete the tag or affect other videos. Missing resources or an
   already absent attachment return `NOT_FOUND`; `get_video` reads current state.

6. `delete_tag({tag_id})` deletes an owned tag and detaches it from **all videos**.
   Videos, transcripts, course memberships, and other tags remain intact. It returns
   `{success: true}`. Missing, other-owner and already deleted tags return
   `NOT_FOUND`, matching Web deletion. Read `list_tags` and `get_video` after an
   uncertain response. Unlike detachment, deletion removes the catalog entry.
   Obtain explicit authorization for the global deletion before calling it.

Renames, detachments, global deletion and course-membership removal
(`remove_video_from_course`) are marked as writes with destructive hints so
clients can present the change to users. Global deletion and course-membership
removal have `idempotentHint: false` because a repeated call returns
`NOT_FOUND`; read `get_course` after an uncertain removal instead of retrying.
Course-membership removal leaves the video, transcript, tags and other course
memberships intact. IDs never
select another user's resources, and callers cannot supply an alternate owner.

In Web, the existing video detail **Edit** dialog already selects, creates,
attaches and detaches tags on save. The video library's tag management dialog
now renames tags, explains the global effect, and reports errors/success. A
rename refreshes tag, video and course-detail caches. Existing global deletion
remains a separate confirmed action; it is not the video's unselect action.

## Major operation coverage and next priorities

| Operation | MCP coverage | Remaining scope / priority |
|---|---|---|
| Video list/detail, status, tags, bounded transcript | `list_videos`, `get_video` | Available |
| File upload and confirmation | `request_video_upload`, `confirm_video_upload` | Available, existing idempotency keys |
| YouTube registration | `create_youtube_video` | Available, existing idempotency key |
| Tag catalog/create/rename/delete/attach/detach | Existing list + five tools above | Available |
| Video title/description edits | Web/API only | P1: registration follow-up editing |
| Video retry/reprocessing | No management tool | P1: investigate failure causes first; billing/concurrency safeguards required |
| Courses list/detail/create/add/remove video | `list_courses`, `get_course`, `create_course`, `add_video_to_course`, `remove_video_from_course` | Available. Removal detaches only the course membership; the video itself stays |
| Course rename/reorder videos | Web/API only | P2: separate bounded membership edits |
| Search and video evidence inspection | `search_scenes`, `read_video_window`, `overview_video`, `skim_video`, `inspect_clip`, `focus_clip`, `get_course_info` | Existing course authorization and evidence bounds |
| Chat history and analytics | `get_chat_history`, `get_chat_analytics` | Available |
| Sharing/invitations/membership administration | No management tools | P2: explicit access-change confirmation |
| Global tag deletion | `delete_tag` | Explicit authorization; removes that tag from all videos |
| Video/course deletion, billing, account/admin settings | No management tools | Separate requirements and explicit authorization; not blanket agent permissions |

This table covers the major user flows, not every internal procedure. Jev or a
second AI service is not needed. Deployment, production mutations, paid work,
and tool-list refresh are outside this draft implementation's verification.
