import type {Bindings} from "../types/bindings";
import type {ChatContextInput,CreateChatLogInput,ChatFeedbackInput,ChatHistoryExportCursor,ChatHistoryExportRow} from "../persistence/contracts/chat-repository";
import {createChatRepository,createPublicCourseRepository} from "../persistence/factory";
import {publicCourseStage,publicSlugFromAccessToken} from "@videoq/domain/public-course";
import {features} from "../lib/deployment";
export type {ChatLogItem,GroupChatContext,ChatHistoryExportRow,ChatAnalytics} from "../persistence/contracts/chat-repository";
/** A published public course for a `public:` access token while the feature is on (#2177). */
export async function resolvePublicAccess(env:Bindings,token:string|null|undefined) {
  const slug=publicSlugFromAccessToken(token);
  if (slug===null||!features(env).youtube||publicCourseStage(env.PUBLIC_COURSES_STAGE)==='off') return null;
  return (await createPublicCourseRepository(env)).resolvePublished(slug);
}
export const getCourseWithMembers=async(env:Bindings,params:ChatContextInput)=>{
  if (publicSlugFromAccessToken(params.shareToken)!==null) {
    // Public courses are readable by anyone: resolve the owner, then read with the owner's scope.
    const access=await resolvePublicAccess(env,params.shareToken);
    if (!access||access.courseId!==params.courseId) return null;
    return (await createChatRepository(env)).context({courseId:params.courseId,userId:access.ownerId});
  }
  return (await createChatRepository(env)).context(params);
};
export const createChatLog=async(env:Bindings,params:CreateChatLogInput)=>(await createChatRepository(env)).create(params);
export const deleteCourseChatLogs=async(env:Bindings,courseId:number,userId:string)=>(await createChatRepository(env)).deleteHistory(courseId,userId);
export const updateChatLogFeedback=async(env:Bindings,logId:number,feedback:"good"|"bad"|null,options:ChatFeedbackInput)=>(await createChatRepository(env)).feedback(logId,feedback,options);
export const shareSlugExists=async(env:Bindings,slug:string)=>publicSlugFromAccessToken(slug)!==null
  ? (await resolvePublicAccess(env,slug))!==null
  : (await createChatRepository(env)).shareExists(slug);
export const getCourseChatAnalytics=async(env:Bindings,courseId:number,userId:string)=>(await createChatRepository(env)).analytics(courseId,userId);
export const getCourseChatHistory=async(env:Bindings,courseId:number,userId:string,limit:number,offset:number)=>(await createChatRepository(env)).history(courseId,userId,limit,offset);
export async function* iterateCourseChatHistoryForExport(env:Bindings,courseId:number,userId:string):AsyncGenerator<ChatHistoryExportRow> {
  const repository=await createChatRepository(env);let cursor:ChatHistoryExportCursor|null=null;
  do {
    const page=await repository.exportPage(courseId,userId,cursor);
    for (const row of page.rows) yield row;
    cursor=page.nextCursor;
  } while (cursor);
}
