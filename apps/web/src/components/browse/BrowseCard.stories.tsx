import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@/components/ui/button';
import { BrowseCard, BrowseGrid } from './BrowseCard';

const meta = {
  title: 'Browse/DADS card', component: BrowseCard,
  args: { title: '線形代数：回転行列と座標変換', primaryLink: <a href="#video" />, image: <div className="flex h-full items-center justify-center text-std-17N-170 text-solid-gray-700">サムネイル</div>, metadata: '2026/12/05', status: '分析完了' },
  decorators: [(Story, { parameters }) => <div className={parameters.fullWidth ? "p-4" : "max-w-lg p-4"}><Story /></div>],
} satisfies Meta<typeof BrowseCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Video: Story = {};
// Use an actual document destination when checking native visited-link styling.
export const LinkHistory: Story = { args: { primaryLink: <a href="?id=browse-dads-card--course&viewMode=story&history-fixture=link-review-20261205" /> } };
export const Course: Story = { args: { title: '大学の数学：基礎からの講義', metadata: '12本の動画', status: '管理者', actions: <Button variant="outline" size="sm">講座を管理する</Button> } };
export const LongText: Story = { args: { title: '長い日本語の講義名とVeryLongLectureNameWithoutSpacesForOverflowChecksを含む動画のタイトル', metadata: 'VeryLongSupplementaryInformationWithoutSpacesForOverflowChecks' } };
export const Grid: Story = {
  parameters: { fullWidth: true },
  render: args => <BrowseGrid>{Array.from({ length: 6 }, (_, index) => <li key={index}><BrowseCard {...args} title={`${index + 1}. ${args.title}`} /></li>)}</BrowseGrid>,
};
