import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { installFakeApi, user } from './fake-api';

const sampleVideo = fileURLToPath(new URL('../.storybook/fixtures/media/preview.webm', import.meta.url));

test('a user can log in, upload a video and ask about it', async ({ page }) => {
  const api = await installFakeApi(page);
  // A fake response in the wrong shape surfaces as a console error, not a failed request.
  const consoleErrors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => consoleErrors.push(error.message));

  await test.step('log in', async () => {
    await page.goto('/login?next=%2Fvideos');
    await page.getByRole('textbox', { name: /メールアドレス/ }).fill(user.email);
    await page.getByRole('button', { name: 'ログインリンクを送信' }).click();
    await expect.poll(() => api.magicLinks.length).toBe(1);
    expect(api.magicLinks[0].email).toBe(user.email);
    await page.goto(api.magicLinks[0].url);
    await expect(page).not.toHaveURL(/\/login/);
  });

  await test.step('upload a video', async () => {
    await page.goto('/videos');
    await page.getByRole('button', { name: /動画を追加|アップロード/ }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('ファイル').setInputFiles(sampleVideo);
    await dialog.getByLabel(/タイトル/).fill('E2E 講義');
    await dialog.getByRole('button', { name: /^(圧縮して)?アップロード$/ }).click();
    await expect(dialog.getByText('アップロード成功！')).toBeVisible({ timeout: 30_000 });
    expect(api.uploads).toEqual([{ title: 'E2E 講義' }]);
  });

  await test.step('ask the uploaded video a question', async () => {
    await page.goto('/videos/courses/1');
    const question = page.getByRole('textbox', { name: /質問|メッセージ/ });
    await question.fill('この講義の要点は？');
    await question.press('Enter');
    await expect(page.getByText('シナリオテストの回答です。')).toBeVisible();
    expect(api.questions).toEqual(['この講義の要点は？']);
  });

  expect(api.unknownProcedures).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
