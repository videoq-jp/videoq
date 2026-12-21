# 公開講座の段階的な公開の手順（#2181）

公開講座（`docs/operations/public-courses.md`）を、作成者単位で段階的に広げる。視聴者のランダムな割合ではなく作成者単位にするのは、公開講座が作成者の機能であることと、検索に載せたページの取り下げに時間がかかるため。設定はすべて API Worker の変数で、コードのデプロイなしに切り替えられる。

## 段階と設定

| 段階 | `PUBLIC_COURSES_STAGE` | `PUBLIC_COURSES_INDEXING` | `PUBLIC_COURSES_PER_OWNER_LIMIT` | 公開できる人 | 期間の目安 | 次に進む条件 |
| --- | --- | --- | --- | --- | --- | --- |
| 0 社内 | `allowlist` | 未設定（`noindex`） | 未設定 | 管理画面で許可した運営アカウント | 1〜2週 | 下の「段階0の確認」がすべて済んでいる |
| 1 招待 | `allowlist` | `on` | 未設定 | 運営が選んだ作成者5〜20人 | 3〜4週 | 講座あたりの月の費用が予算内。通報が想定内 |
| 2 ベータ | `allowlist` | `on` | `1` | 申し込んだ人を順に許可 | 4週〜 | **`public-courses-legal-checklist.md` の B1〜B6 が済んでいる**。公開講座経由の登録・有料化が確認できる |
| 3 全体 | `open` | `on` | 未設定 | 全員 | — | — |

あわせて設定する上限: `PUBLIC_COURSES_DAILY_ANSWER_LIMIT`（全体の1日の回答数）、`YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT` / `YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT`（運営負担化の後）。

## 段階0の確認
- [ ] マイグレーション（`0074_public_courses` 〜 `0076_youtube_channel_verifications`、D1 `0029` 〜 `0031`）が本番に適用済み。
- [ ] Web Worker の `API` Service Binding が本番で有効（`/c/{slug}` の HTML に講座名と JSON-LD が入る）。
- [ ] 許可したアカウントで公開し、`/c/{slug}` で再生・質問ができる。質問が作成者の AI 回答枠を減らさない。
- [ ] 講座ごとの上限（`public_courses.daily_answer_cap` を小さくして確認）と、`FEATURE_KILL_SWITCHES=public_chat` で質問が止まる。`youtube_import` で取り込みが止まる。
- [ ] 公開中の講座に条件を満たさない動画を追加できない。日次の再確認で、YouTube で非公開にした動画を含む講座が非公開になる。
- [ ] 通報 → 公開を停止 → 照会 → 問題なし（解除）を一通り試した。チャンネルの利用停止の申請を確認済みにすると講座が非公開になる。
- [ ] 段階0の間は、公開ページが `noindex` で、サイトマップが空である。

## 各段階で見る数字
管理画面「公開講座の通報と利用停止」の「段階的な公開の数字」（直近30日。`admin.publicCourseMetrics`）。
- 公開中の講座数、持ち主確認済み・他人の動画を含む講座の比率、検索に載る講座数
- 公開講座の AI 回答数（費用は回答の費用記録 `ai_answer_attempts` の `quota_source = 'public'` で集計する）
- YouTube 取り込み数（プラン枠・公開用の枠）と、TranscriptAPI のリクエスト数・失敗率・使い回せた割合（worker のログ）
- 受け付けた通報、確認済みの利用停止チャンネル
- 検索での表示回数とクリック数: Search Console で `/c/` のページを絞り込んで確認する（このリポジトリの外）
- 公開ページからの新規登録と有料化: 現在は計測の仕組みがない。段階2に進む前に、計測方法（流入元の区分の追加など）を決める

## 判断の記録
段階を進める・戻すときは、次の表に追記する（PR で更新）。

| 日付 | 判断 | 段階 | 根拠の数字 | 判断者（役割） |
| --- | --- | --- | --- | --- |
| | | | | |

## 戻すとき
- 質問だけ止める: `FEATURE_KILL_SWITCHES=public_chat`。取り込みだけ止める: `youtube_import`。
- 検索から外す: `PUBLIC_COURSES_INDEXING` を外す（以後は `noindex`。取り下げには時間がかかる）。
- 機能ごと止める: `PUBLIC_COURSES_STAGE` を外す（公開ページは 404、作成者の入口も消える。**講座の公開状態は消えないので、戻せばそのまま再開する**）。
