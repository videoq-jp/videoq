// Selectors correspond to observed production UI, not component mocks.
const textReady = text => page => page.waitForFunction(value => document.body.textContent.includes(value), text);
const composer = 'input[aria-label="メッセージを入力..."]';

export function performanceScenario(name, { web, repetitions = 3 }) {
  const anonymous = 'http://127.0.0.1:4180';
  const authenticated = 'http://127.0.0.1:4181';
  const common = { repetitions, fixtureTelemetry: true, resetFixture: true };
  const scenarios = {
    landing: { ...common, baseUrl: anonymous, path: '/', ready: textReady('受講生の質問に、'), interactions: [
      { name: 'open-and-close-navigation', run: async page => {
        await page.click('button.site-header-toggle', { label: 'Open site navigation' });
        await page.waitForSelector('button.site-header-toggle[aria-expanded="true"]');
        await page.click('button.site-header-toggle', { label: 'Close site navigation' });
        await page.waitForSelector('button.site-header-toggle[aria-expanded="false"]');
      } },
    ] },
    guide: { ...common, baseUrl: anonymous, path: '/guides', ready: textReady('動画講座の質問対応ガイド'), interactions: [
      { name: 'navigate-to-guide-article', run: async page => {
        await page.click('main a[href="/guides/online-course-questions"]', { label: 'Read course guide' });
        await page.waitForURL('**/guides/online-course-questions');
        await textReady('動画講座の質問対応をAIで軽くする方法')(page);
      } },
    ] },
    pricing: { ...common, baseUrl: anonymous, path: '/pricing', ready: textReady('1,480'), interactions: [
      { name: 'toggle-yearly-and-monthly-pricing', run: async page => {
        await page.click('loc=role:button[name="年額"]', { label: 'Show annual prices' });
        await textReady('14,800')(page);
        await page.click('loc=role:button[name="月額"]', { label: 'Show monthly prices' });
        await textReady('1,480')(page);
      } },
    ] },
    dashboard: { ...common, baseUrl: authenticated, path: '/', ready: textReady('計測用の講義動画'), interactions: [
      { name: 'client-navigation-from-home-to-courses', run: async page => {
        await page.click('[data-browse-navigation] a[href="/videos/courses"]', { label: 'Open video courses' });
        await page.waitForURL('**/videos/courses');
        await page.waitForSelector('[data-course-card]');
      } },
    ] },
    library: { ...common, baseUrl: authenticated, path: '/videos', ready: textReady('計測用の講義動画'), interactions: [
      { name: 'filter-no-results-and-restore', run: async page => {
        await page.fill('input[name="q"]', 'no-match');
        await page.press('input[name="q"]', 'Enter');
        await page.waitForFunction(() => location.search.includes('q=no-match') && !document.querySelector('a[href="/videos/7"]'));
        await page.fill('input[name="q"]', '');
        await page.press('input[name="q"]', 'Enter');
        await page.waitForSelector('a[href="/videos/7"]');
      } },
      { name: 'client-navigation-to-detail', run: async page => {
        await page.click('a[href="/videos/7"]', { label: 'Open lecture details' });
        await page.waitForURL('**/videos/7');
        await page.waitForSelector('button[aria-label="動画管理"]');
      } },
    ] },
    detail: { ...common, baseUrl: authenticated, path: '/videos/7', ready: textReady('計測用の講義動画'), interactions: [
      { name: 'transcript-tab-filter-and-seek', run: async page => {
        await page.click('loc=role:button[name="文字起こし"]', { label: 'Open lecture transcript' });
        await page.fill('input[aria-label="検索..."]', 'no-match');
        await textReady('検索結果が見つかりませんでした')(page);
        await page.fill('input[aria-label="検索..."]', '');
        await page.click('button:has-text("計測用の講義です。")', { label: 'Play transcript citation' });
        await page.waitForFunction(() => !!document.querySelector('video') && document.querySelector('video').readyState >= 2);
      } },
    ] },
    admin: { ...common, baseUrl: authenticated, path: '/admin', ready: textReady('performance@example.test'), interactions: [
      { name: 'search-admin-directory-and-restore', run: async page => {
        await page.fill('main form input', 'no-match');
        await page.click('main form button', { label: 'Search fixture users' });
        await page.waitForFunction(() => !document.body.textContent.includes('performance@example.test'));
        await page.fill('main form input', '');
        await page.click('main form button', { label: 'Restore user directory' });
        await textReady('performance@example.test')(page);
      } },
    ] },
    shared: { ...common, baseUrl: anonymous, path: '/share/performance', ready: async page => {
      await textReady('計測用の講座')(page);
      await page.waitForFunction(selector => !!document.querySelector(selector) && !document.querySelector(selector).disabled, composer);
    }, interactions: [
      { name: 'stream-markdown-math-and-citation', run: async page => {
        await page.fill(composer, '講義の要点は？');
        await page.click('button[aria-label="送信"]', { label: 'Stream lecture answer' });
        await page.waitForFunction(selector => !!document.querySelector('.katex') && !!document.querySelector('button[title="計測用の講義動画 00:00:00,100"]') && !document.querySelector(selector)?.disabled, composer);
      } },
      { name: 'citation-playback-and-feedback', run: async page => {
        await page.click('button[title="計測用の講義動画 00:00:00,100"]', { label: 'Play cited scene' });
        await page.waitForFunction(() => document.querySelector('video')?.currentTime >= 0.09);
        await page.click('button[aria-label="Good"]', { label: 'Rate fixture answer' });
        await page.waitForSelector('button[aria-label="Good"][aria-pressed="true"]');
      } },
      { name: 'reload-and-restore-conversation', run: async page => {
        const url = await page.url();
        await page.goto(url);
        await page.waitForSelector('.katex');
        await page.waitForSelector('button[title="計測用の講義動画 00:00:00,100"]');
      } },
    ] },
    upload: { ...common, baseUrl: authenticated, path: '/videos', ready: textReady('計測用の講義動画'), interactions: [
      { name: 'open-upload-and-select-file', run: async page => {
        await page.click('loc=role:button[name="動画をアップロード"]', { label: 'Open video upload' });
        await page.waitForSelector('dialog[open]');
        await page.setInputFiles('input[type="file"]', [`${web}/.storybook/fixtures/media/preview.webm`]);
        await page.waitForFunction(() => document.querySelector('input#title')?.value === 'preview');
      } },
      { name: 'compress-and-upload-to-fixture', run: async page => {
        await page.click('loc=role:button[name="圧縮してアップロード"]', { label: 'Compress and upload' });
        await page.waitForFunction(() => document.body.textContent.includes('アップロード成功！'), undefined, { timeout: 20000 });
      } },
    ] },
  };
  if (!scenarios[name]) throw new Error(`Unknown performance scenario: ${name}`);
  return scenarios[name];
}
