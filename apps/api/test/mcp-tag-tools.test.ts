import { beforeEach, expect, it, vi } from "vitest";
import * as tags from "../src/integrations/tags";
import * as membership from "../src/features/membership/service";
import { getVideoMetadata } from "../src/repositories/video-repository";
import { callManagementTool } from "../src/tools/management";
import { ApiError } from "../src/shared/errors";
vi.mock("../src/integrations/tags", () => ({ createUserTag: vi.fn(), updateUserTag: vi.fn(), removeTag: vi.fn() }));
vi.mock("../src/features/membership/service", () => ({ addTagsToVideo: vi.fn(), removeTagFromVideo: vi.fn() }));
vi.mock("../src/repositories/video-repository", () => ({ getVideoMetadata: vi.fn(), listVideosPage: vi.fn(), getVideoDetail: vi.fn() }));
const ctx = { env: {} as never, userId: "owner", canWrite: true };
const tag = { id: 2, name: "Lecture", color: "gray", created_at: "2026-12-04T00:00:00Z", video_count: 1 };
beforeEach(() => vi.resetAllMocks());
it("creates/renames with owner-scoped shared services and persisted readback", async () => {
 vi.mocked(tags.createUserTag).mockResolvedValue({ tag });
 vi.mocked(tags.updateUserTag).mockResolvedValue({ tag: { ...tag, name: "Renamed" } });
 await expect(callManagementTool("create_tag", { name: " Lecture " }, ctx)).resolves.toEqual({ tag });
 expect(tags.createUserTag).toHaveBeenCalledWith(ctx.env, "owner", "Lecture", "gray");
 await expect(callManagementTool("update_tag", { tag_id: "2", name: "Renamed" }, ctx)).resolves.toMatchObject({ tag: { name: "Renamed" } });
 expect(tags.updateUserTag).toHaveBeenCalledWith(ctx.env, 2, "owner", { name: "Renamed", color: undefined });
 vi.mocked(tags.updateUserTag).mockResolvedValue({ tag: { ...tag, color: "green" } });
 await expect(callManagementTool("update_tag", { tag_id: 2, color: "green" }, ctx)).resolves.toMatchObject({ tag: { color: "green" } });
 expect(tags.updateUserTag).toHaveBeenLastCalledWith(ctx.env, 2, "owner", { name: undefined, color: "green" });
 await expect(callManagementTool("update_tag", { tag_id: 2 }, ctx)).rejects.toMatchObject({ data: { status: 400 } });
 await expect(callManagementTool("update_tag", { tag_id: 2, color: "#ff0000" }, ctx)).rejects.toMatchObject({ data: { status: 400 } });
});
it("preserves existing unique-name conflict on retry without creating duplicates", async () => {
 vi.mocked(tags.createUserTag).mockRejectedValue(new ApiError(409, "CONFLICT", "Already exists"));
 await expect(callManagementTool("create_tag", { name: "Lecture" }, ctx)).rejects.toMatchObject({ data: { status: 409 } });
});
it("deduplicates attachment IDs, detaches only the relationship, and reads current owned video", async () => {
 vi.mocked(membership.addTagsToVideo).mockResolvedValue({ ok: true, message: "added", added_count: 1, skipped_count: 0 });
 vi.mocked(membership.removeTagFromVideo).mockResolvedValue({ ok: true, message: "removed" });
 vi.mocked(getVideoMetadata).mockResolvedValue({ id: 7, tags: [tag] } as never);
 await expect(callManagementTool("add_tags_to_video", { video_id: 7, tag_ids: [2, "2"] }, ctx)).resolves.toMatchObject({ video: { tags: [expect.objectContaining({ id: 2 })] } });
 expect(membership.addTagsToVideo).toHaveBeenCalledWith(ctx.env, "owner", 7, [2]);
 vi.mocked(getVideoMetadata).mockResolvedValue({ id: 7, tags: [] } as never);
 await expect(callManagementTool("remove_tag_from_video", { video_id: 7, tag_id: 2 }, ctx)).resolves.toMatchObject({ video: { tags: [] } });
 expect(membership.removeTagFromVideo).toHaveBeenCalledWith(ctx.env, "owner", 7, 2);
 expect(getVideoMetadata).toHaveBeenLastCalledWith(ctx.env, 7, "owner");
 expect(tags.updateUserTag).not.toHaveBeenCalled();
});
it("keeps other-owner/not-found errors and avoids readback after rejection", async () => {
 vi.mocked(tags.updateUserTag).mockResolvedValue({ notFound: true });
 vi.mocked(membership.addTagsToVideo).mockResolvedValue({ notFound: "Resource not found" });
 vi.mocked(membership.removeTagFromVideo).mockResolvedValue({ notFound: "Video not found" });
 for (const [name,args] of [["update_tag",{tag_id:9,name:"X"}],["add_tags_to_video",{video_id:9,tag_ids:[2]}],["remove_tag_from_video",{video_id:9,tag_id:2}]] as const) await expect(callManagementTool(name,args,ctx)).rejects.toMatchObject({ data: {status:404} });
 expect(getVideoMetadata).not.toHaveBeenCalled();
});
it("rejects read-only clients and malformed input before writes", async () => {
 for (const [name,args] of [["create_tag",{name:"X"}],["update_tag",{tag_id:2,name:"X"}],["add_tags_to_video",{video_id:7,tag_ids:[2]}],["remove_tag_from_video",{video_id:7,tag_id:2}]] as const) await expect(callManagementTool(name,args,{...ctx,canWrite:false})).rejects.toMatchObject({data:{status:403}});
 for (const input of [{name:" "},{name:"x".repeat(51)},{name:"x\0y"},{name:"X",color:"invalid"},{name:"X",userId:"other"}]) await expect(callManagementTool("create_tag",input,ctx)).rejects.toMatchObject({data:{status:400}});
 expect(tags.createUserTag).not.toHaveBeenCalled(); expect(membership.addTagsToVideo).not.toHaveBeenCalled();
});

it("deletes only the owned tag through the shared service and reports absent/repeated IDs", async () => {
 vi.mocked(tags.removeTag).mockResolvedValueOnce({ ok: true }).mockResolvedValue({ notFound: true });
 await expect(callManagementTool("delete_tag", { tag_id: "2" }, ctx)).resolves.toEqual({ success: true });
 expect(tags.removeTag).toHaveBeenCalledWith(ctx.env, 2, "owner");
 await expect(callManagementTool("delete_tag", { tag_id: 2 }, ctx)).rejects.toMatchObject({ data: { status: 404, code: "NOT_FOUND" } });
 await expect(callManagementTool("delete_tag", { tag_id: 2 }, { ...ctx, userId: "other" })).rejects.toMatchObject({ data: { status: 404 } });
});
it("rejects delete without write permission and rejects invalid or extra input before persistence", async () => {
 await expect(callManagementTool("delete_tag", { tag_id: 2 }, { ...ctx, canWrite: false })).rejects.toMatchObject({ data: { status: 403 } });
 for (const input of [{}, { tag_id: 0 }, { tag_id: -1 }, { tag_id: true }, { tag_id: [] }, { tag_id: 1.5 }, { tag_id: "9007199254740993" }, { tag_id: 2, userId: "other" }]) {
  await expect(callManagementTool("delete_tag", input, ctx)).rejects.toMatchObject({ data: { status: 400 } });
 }
 expect(tags.removeTag).not.toHaveBeenCalled();
});
