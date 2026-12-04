import type { Meta, StoryObj } from '@storybook/react-vite';
import VideoLibraryPage from './VideoLibraryPage';
import { AppPageShell } from '@/components/layout/AppPageShell';
import { authFixtures, regularUser } from '../../.storybook/fixtures/auth';
import { uploadedVideo, youtubeVideo, mediaHandlers } from '../../.storybook/fixtures/videos';
import { success, failure, pending, trpcHandler, trpcQuery } from '../../.storybook/mocks/network';
import type { Tag, VideoList } from '@/lib/api';

import { installUploadFixture } from '../../.storybook/mocks/videoUpload';

const subjects = ['線形代数', '確率統計', '数値解析', 'データ分析', '強化学習', '機械学習', '深層学習', '自然言語処理', '画像処理', '情報理論', 'プログラミング', '講座A', '講座B', '講座C'];
const meta = {
  title: 'Pages/VideoLibrary', component: VideoLibraryPage,
  render: () => <AppPageShell activePage="videoLibrary" variant="browse"><VideoLibraryPage /></AppPageShell>,
  parameters: { pathname: '/videos', api: { auth: authFixtures.user, rest: mediaHandlers } },
  beforeEach({ msw, parameters, globals }) {
    const cleanup = installUploadFixture({});
    const count = parameters.tagCount ?? 14;
    const english = globals.locale === 'en';
    const tags: Tag[] = Array.from({ length: count }, (_, index) => ({ id: index + 1, name: parameters.longText && index === 0 ? '回転行列と座標変換を具体的な計算例から理解するための長い講義タグ VeryLongEnglishTagWithoutSpacesForOverflowChecks' : english ? `Subject ${index + 1}` : subjects[index] ?? `第${index + 1}回の講義と演習`, color: ['blue', 'green', 'purple'][index % 3], created_at: '2026-12-05T00:00:00Z', video_count: 216 - index }));
    const videos: VideoList[] = Array.from({ length: parameters.empty ? 0 : 216 }, (_, index) => ({ ...(index % 2 ? uploadedVideo : youtubeVideo), id: index + 1,
      title: index === 0 || parameters.longText ? english ? `Lecture ${index + 1}: Linear algebra, rotation matrices and coordinate transformations with worked examples` : `第${index + 1}回の講義：線形代数・回転行列と座標変換を具体的な計算例から理解する` : english ? `Lecture ${index + 1}: Linear algebra` : `第${index + 1}回の講義と演習`,
      tags: tags.slice(0, index % 3 === 0 ? 6 : 2), status: index < 200 ? 'completed' : (['pending', 'processing', 'indexing', 'error'] as const)[index % 4] }));
    const counts = { total: videos.length, completed: 0, pending: 0, processing: 0, indexing: 0, error: 0, uploading: 0 };
    videos.forEach(video => { counts[video.status]++; });
    msw.use(trpcHandler([
      trpcQuery('account.me', () => success(regularUser)),
      trpcQuery('courses.list', () => success({ data: [], meta: { total: 0, limit: 1, offset: 0 } })),
      trpcQuery('tags.list', () => success({ data: tags, meta: { total: tags.length, limit: 100, offset: 0 } })),
      trpcQuery('videos.statusCounts', () => success(counts)),
      trpcQuery('videos.list', (input = {}) => {
        if (parameters.result === 'pending') return pending();
        if (parameters.result === 'error') return failure('動画一覧を取得できませんでした / Library unavailable');
        let rows = videos.filter(video => (!input.q || video.title.toLowerCase().includes(input.q.toLowerCase())) && (!input.status || input.status.split(',').includes(video.status)) && (!input.tags?.length || input.tags.every(id => video.tags?.some(tag => tag.id === id))));
        if (input.ordering === 'title_asc') rows = [...rows].sort((a, b) => a.title.localeCompare(b.title));
        if (input.ordering === 'uploaded_at_asc') rows = [...rows].reverse();
        const offset = input.cursor ?? 0, limit = input.limit ?? 24;
        return success({ data: rows.slice(offset, offset + limit), meta: { total: rows.length, limit, offset } });
      }),
    ]));
    return cleanup;
  },
} satisfies Meta<typeof VideoLibraryPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FourteenTags: Story = {};
export const ThirtyTagsAndLongText: Story = { parameters: { tagCount: 30, longText: true } };
export const NoTags: Story = { parameters: { tagCount: 0 } };
export const Selected: Story = { parameters: { pathname: '/videos?status=completed&tags=1,2' } };
export const Empty: Story = { parameters: { empty: true, tagCount: 0 } };
export const NoMatches: Story = { parameters: { pathname: '/videos?q=missing-query' } };
export const Loading: Story = { parameters: { result: 'pending' } };
export const Failed: Story = { parameters: { result: 'error' } };
