// Synthetic, fixed data for the loopback performance server. Not application fallbacks.
const created = '2026-09-01T00:00:00.000Z';
export const fixtureProfile = {
  id: 'performance-user', username: '計測ユーザー', email: 'performance@example.test', is_admin: true,
  video_count: 1, max_video_upload_size_mb: 100, plan_code: 'free', used_upload_bytes: 0,
  monthly_upload_limit_bytes: 2147483648, used_storage_bytes: 1024, storage_limit_bytes: 1073741824,
  used_processing_seconds: 30, processing_limit_seconds: 2700, used_ai_answers: 3, ai_answers_limit: 30,
};
export const fixtureSession = {
  user: { id: fixtureProfile.id, name: fixtureProfile.username, username: fixtureProfile.username,
    displayUsername: fixtureProfile.username, email: fixtureProfile.email, emailVerified: true, image: null,
    createdAt: created, updatedAt: created },
  session: { id: 'performance-session', userId: fixtureProfile.id, token: 'local-fixture-only',
    createdAt: created, updatedAt: created, expiresAt: '2099-01-01T00:00:00.000Z', ipAddress: null, userAgent: null },
};
export const fixtureVideo = {
  id: 7, title: '計測用の講義動画', description: '固定データで初期表示と操作を計測します。',
  uploaded_at: created, status: 'completed', source_type: 'uploaded', file: '/__fixture/media.webm', tags: [],
  transcript: '1\n00:00:00,000 --> 00:00:01,000\n計測用の講義です。',
};
export const fixtureCourse = {
  id: 42, name: '計測用の講座', description: '固定データの講座です。', display_order: 0,
  created_at: created, video_count: 1, access_role: 'owner', share_slug: 'performance',
  videos: [{ ...fixtureVideo, order: 0 }],
};
const entitlements = { max_video_upload_size_mb: 100, storage_limit_gb: 1, monthly_upload_limit_gb: 2,
  processing_limit_minutes: 45, ai_answers_limit: 30 };
const plans = [{ code: 'free', interval: null, lookup_key: null, unit_amount: 0, currency: 'jpy', entitlements },
  ...['month', 'year'].flatMap(interval => ['basic', 'pro'].map(code => ({ code, interval,
    lookup_key: `${code}_${interval}`, unit_amount: (code === 'basic' ? 1480 : 3980) * (interval === 'year' ? 10 : 1),
    currency: 'jpy', entitlements })))];
const adminUser = { ...fixtureProfile, is_active: true, is_admin: true, storage_limit_gb: 1,
  monthly_upload_limit_gb: 2, processing_limit_minutes: 45, ai_answers_limit: 30, usage_period_start: null,
  is_over_quota: false, quota_source: 'plan' };
export const fixtureAnswer = {
  segments: [{ text: '計測用の回答です。**太字**と数式 $x^2$ を表示します。\n\n| 項目 | 値 |\n| --- | --- |\n| 固定データ | 1 |\n\n元の場面を確認できます。', sourceIds: [1] }],
  sources: [{ id: 1, video_id: 7, title: fixtureVideo.title, start_time: '00:00:00,100', end_time: '00:00:00,500' }],
};
export const fixtureConversationId = '10000000-0000-4000-8000-000000000001';
export const fixtureConversation = {
  id: fixtureConversationId, title: '計測用の質問', createdAt: created, updatedAt: created, isGenerating: false,
  turns: [{ id: 'fixture-turn', question: '講義の要点は？', answer: fixtureAnswer, chatLogId: 101, feedback: null }], hasMore: false,
};

export function fixturePage(items, input = {}) {
  const offset = input.offset ?? input.cursor ?? 0;
  const limit = input.limit ?? 24;
  return { data: items.slice(offset, offset + limit), meta: { total: items.length, offset, limit } };
}

export function fixtureProcedure(name, input = {}, { origin = 'http://127.0.0.1:4180', uploaded = false, conversationId } = {}) {
  switch (name) {
    case 'account.me': return fixtureProfile;
    case 'account.connectedApps': return [];
    case 'account.integrationApiKeys': return [];
    case 'account.searchApiKeyStatus': return { has_api_key: false };
    case 'billing.plans': return plans;
    case 'videos.list': return fixturePage([fixtureVideo, ...(uploaded ? [{ ...fixtureVideo, id: 8, title: 'preview' }] : [])]
      .filter(video => !input.q || video.title.includes(input.q)).filter(video => !input.status || input.status.split(',').includes(video.status)), input);
    case 'videos.statusCounts': return { total: uploaded ? 2 : 1, completed: uploaded ? 2 : 1, pending: 0, processing: 0, indexing: 0, error: 0, uploading: 0 };
    case 'videos.get': return fixtureVideo;
    case 'courses.list': return fixturePage([{ ...fixtureCourse, sharing_enabled: Boolean(fixtureCourse.share_slug), preview_video: { id: fixtureVideo.id, file: fixtureVideo.file, source_type: fixtureVideo.source_type, youtube_video_id: null } }], input);
    case 'courses.get': return fixtureCourse;
    case 'courses.shared': return { ...fixtureCourse, access_role: 'public' };
    case 'tags.list': return fixturePage([], input);
    case 'admin.listUsers': return fixturePage(!input.q || fixtureProfile.username.includes(input.q) ? [adminUser] : [], input);
    case 'chat.history': return fixturePage([], input);
    case 'chat.analytics': return { summary: { total_questions: 3, date_range: { first: created, last: created } },
      time_series: [{ date: '2026-09-01', count: 3 }], feedback: { good: 1, bad: 0, none: 2 } };
    case 'chat.conversations': return { items: [{ ...fixtureConversation, id: conversationId ?? fixtureConversationId }], hasMore: false };
    case 'chat.conversation': return { ...fixtureConversation, id: input.conversationId ?? fixtureConversationId };
    case 'chat.feedback': return { chat_log_id: 101, feedback: input.feedback ?? null };
    case 'qa.list': return { items: [], total: 0, canPost: true, canModerate: false, canVote: true };
    case 'videos.requestUpload': return { video: { ...fixtureVideo, id: 8 }, upload_url: `${origin}/__fixture/upload` };
    case 'videos.confirmUpload': return { ...fixtureVideo, id: 8 };
    case 'videos.abortUpload': return { success: true };
    default: throw new Error(`Unimplemented fixture procedure: ${name}`);
  }
}

export const fixtureStreamEvents = [
  { type: 'searching', query: '講義の要点', search_id: 1 },
  { type: 'search_completed', query: '講義の要点', search_id: 1, result_count: 1 },
  { type: 'source', source: fixtureAnswer.sources[0] },
  { type: 'text_delta', segmentIndex: 0, text: fixtureAnswer.segments[0].text },
  { type: 'citation', segmentIndex: 0, sourceId: 1 },
  { type: 'done', chat_log_id: 101, feedback: null, feedback_token: 'fixture-feedback-only' },
];
