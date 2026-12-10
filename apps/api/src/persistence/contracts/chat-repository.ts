import type { ChatQuestionAuthor, ChatHistoryExportRow } from "../../application/chat-history";
export type { ChatQuestionAuthor, ChatHistoryExportRow } from "../../application/chat-history";
import type {ChatAnswer} from "../../application/models";
import type {LtiDataSubject} from "./lti-subject";
import type {ChatBadReasonCounts,ChatFeedbackReason} from "../../domain/conversation/feedback-reason";
export type ChatLogItem={id:number;course:number;asked_by:ChatQuestionAuthor|null;question:string;answer:ChatAnswer;is_shared_origin:boolean;feedback:"good"|"bad"|null;created_at:string};
export type GroupChatContext={id:number;userId:string;memberVideoIds:number[]};
export type ChatContextInput={courseId:number;userId?:string|null;shareToken?:string|null;ltiCourseGrant?:number;ltiVideoGrant?:number[]};
export type CreateChatLogInput={userId:string;courseId:number;question:string;answer:ChatAnswer;isShared:boolean;retrievedContexts:readonly string[];ltiSubject?:LtiDataSubject};
export type ChatHistoryExportCursor={createdAt:string;id:number};
export type ChatAnalytics={summary:{total_questions:number;date_range:{first:string|null;last:string|null}};time_series:{date:string;count:number}[];feedback:{good:number;bad:number;none:number;bad_reasons:ChatBadReasonCounts}};
/** reason is stored only with "bad"; omitting it clears any previous reason. */
export type ChatFeedbackInput={userId?:string;shareSlug?:string|null;ltiCourseGrant?:number;reason?:ChatFeedbackReason|null};
export interface ChatRepository {
  context(params:ChatContextInput):Promise<GroupChatContext|null>;
  create(params:CreateChatLogInput):Promise<{id:number;feedback:string|null}>;
  deleteHistory(courseId:number,userId:string):Promise<{notFound:true}|{ok:true}>;
  exportPage(courseId:number,userId:string,cursor:ChatHistoryExportCursor|null):Promise<{rows:ChatHistoryExportRow[];nextCursor:ChatHistoryExportCursor|null}>;
  feedback(logId:number,feedback:"good"|"bad"|null,options:ChatFeedbackInput):Promise<{notFound:true}|{forbidden:true}|{id:number;feedback:"good"|"bad"|null;reason:ChatFeedbackReason|null}>;
  shareExists(slug:string):Promise<boolean>;
  analytics(courseId:number,userId:string):Promise<{notFound:true}|ChatAnalytics>;
  history(courseId:number,userId:string,limit:number,offset:number):Promise<{notFound:true}|{count:number;results:ChatLogItem[]}>;
}
