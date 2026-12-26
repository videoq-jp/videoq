# TranscriptAPI の運営負担への切り替え手順（#2174）

YouTube 字幕の取得に使う TranscriptAPI の費用を、利用者負担から運営負担に切り替える手順。コードは設定値 `YOUTUBE_IMPORT_FUNDING` で切り替わり、**未設定のあいだは従来どおり（利用者のキー）で動く**。設定の変更は運営者が行う。

## 切り替えで変わること

| 項目 | `user`（未設定・既定） | `operator` |
| --- | --- | --- |
| worker が使うキー | `TRANSCRIPTAPI_API_KEY`（あれば）→ 利用者が保存したキー | `TRANSCRIPTAPI_API_KEY` のみ。利用者のキーは読まず、API も worker に渡さない |
| 取り込み回数の枠 | なし | プラン別の月の上限（`YOUTUBE_IMPORT_MONTHLY_LIMITS`。Free 5 / Basic 50 / Pro 300。2026-12-22 に運営者が承認、切り替え後1〜2か月の実績で見直す）。毎月1日（UTC）にリセット。台帳 `youtube_import_events` で数え、動画を削除しても戻らない |
| 上限の対象外 | — | 管理者（`role = 'admin'`）と、利用枠を管理画面で個別に設定したアカウント（`quota_source = 'admin'`）には、取り込み回数の個別の上限をかけない（#2196。運営の講座づくりで1日100件以上取り込むことがあるため）。運営全体の上限は適用する |
| 運営全体の上限 | なし | `YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT` / `YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT`（未設定は上限なし、不正な値は0として扱い、全停止） |
| 字幕の使い回し | なし | `youtube_transcript_cache` に動画 ID ごとに30日保存し、期間内は TranscriptAPI を呼ばない |
| 設定画面 | TranscriptAPI キーの登録欄 | 今月の取り込み回数の表示（キーの登録欄は出さない） |
| 取り込み失敗の案内 | 「設定画面でキーを確認」 | 「時間をおいて再試行」（キー・利用枠の問題は運営側で対応） |

緊急停止: `FEATURE_KILL_SWITCHES` に `youtube_import` を入れると、新しい取り込みと手動の再試行を止められる（`docs/operations/preventive-stop.md`）。

## 前提（すべて満たしてから切り替える）
- [ ] `docs/operations/public-courses-legal-checklist.md` の A1〜A4 が記入済み（TranscriptAPI の規約上の可否、料金、利用実績、運営全体の上限の予算）。
- [ ] 取り込み回数の上限の値を、利用実績（A3）をもとに確定し、必要なら `packages/domain/src/youtube-import.ts` を更新した。
- [ ] 規約・プライバシーポリシー・特商法表記・Checkout の表示の改訂（#2174 の文面 PR）が承認され、効力発生日にマージできる状態にある。
- [ ] 利用者への周知を行った（変更する旨、変更後の内容、効力発生日。民法548条の4第2項・第3項）。周知の日付・方法・文面を記録した（`docs/operations/legal-decisions-2026-12.md` §4）。

## 効力発生日の手順
1. マイグレーション（`0073_youtube_imports` / D1 `0028_youtube_imports`）が本番に適用済みであることを確認する。
2. TranscriptAPI の運営アカウントで発行したキーを、worker（Lambda）の `TRANSCRIPTAPI_API_KEY` に設定する。クラウド版の API Worker はキーを使わない（キーを読むのは worker と、オンプレミス版の API だけ）。
   - worker は本番で、SSM パラメータ `/videoq/prod/app`（SecureString の JSON）を起動時に読み、`secrets_bootstrap.py` の対応表にある名前だけを環境変数にする。`TRANSCRIPTAPI_API_KEY` と `YOUTUBE_IMPORT_FUNDING` はこの JSON に入れる。Lambda の環境変数（Terraform 管理）には入れない。
   - キーは端末に表示しない。権限 600 の一時ファイル（非公開の `mktemp -d` の中）にだけ置き、JSON を読み・書き換え・`aws ssm put-parameter --overwrite` で戻したら、一時ファイルをすぐ消す。既存のキー（R2・Stripe など）を消さないよう、JSON は読んでから追記する。
3. 運営全体の上限を API Worker に設定する（`YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT=300`、`YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT=1000`。2026-12-22 承認の値）。
4. API Worker と worker の両方に `YOUTUBE_IMPORT_FUNDING=operator` を設定する。片方だけだと、枠の消費とキーの選び方が食い違うため、続けて設定する。
   - worker: 手順2と同じ JSON に `"YOUTUBE_IMPORT_FUNDING": "operator"` を入れる（キーと一緒に1回の書き換えでよい）。worker は SSM を温まったコンテナごとに1回しか読まないため、書き換えた後に Lambda の環境変数 `DB_CREDENTIAL_GENERATION` の値だけを変えて新しいコンテナに切り替える（Terraform はこの変数の変更を無視する。`update-function-configuration` は環境変数を丸ごと置き換えるので、今の値を読んでから1つだけ変える）。
   - API Worker: `apps/api/wrangler.jsonc` の `env.production.vars` に `YOUTUBE_IMPORT_FUNDING`・`YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT`・`YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT` を足す PR をマージしてデプロイする（手順3もこの PR で行う）。
5. 文面 PR をマージしてデプロイする。
6. 動作確認:
   - 設定画面に「今月の取り込み」が表示され、キーの登録欄が出ない。
   - テスト用アカウントで YouTube 動画を1本取り込み、完了し、取り込み回数が1増える。
   - 同じ動画を別のテスト用アカウントで取り込み、worker のログに `YouTube caption cache hit` が出る（TranscriptAPI を呼ばない）。
   - 上限に達したアカウントで取り込むと、「今月のYouTube取り込み回数の上限に達しました」が表示される。

## 切り戻し
- `YOUTUBE_IMPORT_FUNDING` を API Worker と worker の両方から外す（または `user` にする）。worker は SSM の JSON から外し、手順4と同じく `DB_CREDENTIAL_GENERATION` を変えて新しいコンテナに切り替える。`TRANSCRIPTAPI_API_KEY` を JSON に残したままだと、従来の動作でも運営のキーが利用者のキーより優先されるので、あわせて外す。利用者のキーは、下の削除を行うまで DB に残っているため、従来の動作に戻る。
- 文面も戻す必要があるかを運営者が判断する。

## 保存済みの利用者キーの削除（切り替えの一定期間後）
- 周知で予告した日以降に、`users.searchapi_api_key_encrypted` を NULL にするデータ移行を行う（別 PR。運営者の指示で実行する）。
- 列そのもの、設定画面の登録欄、`account.searchApiKey*` の手続き、`secret-rotation.ts` の該当処理の削除は、さらに後のリリースで行う（切り戻しの余地を残すため）。
