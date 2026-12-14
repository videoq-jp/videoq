# 停止・再開時のデータ整合の根拠と未決事項

[preventive-stop.md](preventive-stop.md) §4 の表（#2048）を補う文書です。表に載せていない数値の根拠（署名付き URL の有効期間、キューの保持期間、再試行の上限）、停止で止まらない処理の調べ結果、人が決めること（TODO）をまとめます。本番の停止は有効にせず、staging・本番での演習も行っていません。調査は main のコードと設定の読み取りと公式ページの確認だけです（2026-12-14 確認）。

ラベル: **事実** = 下に示すリポジトリのファイル・行で確認した。**公式** = 示した公式ページで確認した。**導出** = 上の行の値から計算した。元の行が正しい限り成り立つ。**未確認** = 確認できていない。当てにしない。

Stripe の行（自動再送の最長 3 日、手動再送の 15 日・30 日、手動再送で自動再送が止まらないこと、順序の非保証、重複配信）は、2026-12-14 に https://docs.stripe.com/webhooks の「自動での再試行」「手動での再試行」「イベントの順序付け」「重複するイベントを処理する」で原文を確認した。数値は [preventive-stop.md](preventive-stop.md) §1・§4 と同じで、ここでは出典を示すために載せている。

## 1. 数値の根拠

| 項目 | 値 | ラベル | 出典 |
|---|---|---|---|
| アップロード用の署名付き PUT URL の有効期間 | 3600 秒（1 時間）。マルチパートの各パート URL も同じ | 事実 | `apps/api/src/integrations/media.ts` の `presignR2Put`（157 行）、`presignR2UploadPart`（179 行） |
| 発行済み URL は停止で取り消されない | 取り消さない | 事実 | `docs/operations/d1-application-pause.md` 13 行 |
| 完了確認後は同じオブジェクトへ新しい PUT URL を発行しない | 発行しない | 事実 | `apps/api/src/features/videos/upload-service.ts` 134〜137 行 |
| SQS 本流キューの保持期間 | 345600 秒（4 日）。DLQ は 14 日 | 事実 | `infra/sqs.tf` 5・22 行、`infra/worker_groups.tf` 11・22 行 |
| SQS の `maxReceiveCount`（DLQ へ移す受信回数） | 既定 5 | 事実 | `infra/variables.tf` 46〜49 行 |
| Cloudflare Queues 本流（`videoq-search-prod`、`videoq-account-prod`）の保持期間 | 345600 秒（4 日） | 事実 | `infra/cloudflare/foundation.tf` 101・218 行 |
| Cloudflare Queues の DLQ の保持期間 | 1209600 秒（14 日） | 事実 | `infra/cloudflare/foundation.tf` 10・21 行 |
| Cloudflare Queues の保持期間の上限 | 有料プランで最大 14 日、Free プランは 24 時間固定 | 公式 | https://developers.cloudflare.com/queues/platform/limits/ |
| Queues consumer の設定 | `max_batch_size` 1、`max_retries` 8、DLQ あり、同時実行は account 2・search 4 | 事実 | `apps/api/wrangler.jsonc` 210〜224 行 |
| consumer の再試行の間隔 | `min(300, 10 * 2^min(attempts, 5))` 秒 | 事実 | `apps/api/src/integrations/background-jobs/queue.ts` 34 行 |
| Workflow の各 step | 再試行 8 回、10 秒から指数バックオフ、timeout 10 分 | 事実 | `apps/api/src/workflows/search-index.ts` 18 行 |
| Stripe の自動再送（本番） | 指数バックオフで最長 3 日。サンドボックスは数時間に 3 回。送信先が無効・削除されると再送は止まる | 公式 | https://docs.stripe.com/webhooks （自動での再試行） |
| Stripe の手動再送 | ダッシュボードはイベント作成後 15 日、CLI は 30 日。手動再送しても自動再送は止まらない | 公式 | 同上（手動での再試行） |
| Stripe のイベント順序 | 保証されない。重複配信がありうる | 公式 | 同上（イベントの順序付け、重複するイベントを処理する） |
| 受信側の冪等処理 | イベントごとの受領記録をアカウント更新と同時に確定し、遅れたイベントで新しい契約を上書きしない | 事実 | `docs/billing/stripe-dashboard.md` 109〜111 行 |
| Workflow インスタンスの保持期間（実行後） | 不明 | 未確認 | 公式ページは未確認 |
| Stripe の停止は何時間までなら安全か | 3 日未満（推論: 自動再送の最後の試行がいつかは公式に示されていないため、72 時間ちょうどは使わない） | 導出 | 上 2 行 |

保持期間から決まる停止時間の上限の目安: 署名付き URL は 1 時間、Stripe の自動再送は 3 日未満、SQS と Cloudflare Queues の本流は 4 日。いちばん短いのは Stripe の 3 日未満なので、全体停止の上限はこれに合わせる。これは上限の根拠であり、採用する値は §3 の TODO で人が決める。

## 2. 停止で止まらない処理（コード読み取りの結果・未実行）

- **事実**: `consumeBackgroundJobs` は停止設定を見ない。`queue.ts` に `applicationTrafficPaused` の参照はなく、`apps/api/src/index.ts` 19 行で `queue` として公開されている。
- **推論（実行して確かめていない）**: 上のコードから、停止中も、すでにキューにあるメッセージは処理されると考えられる。
- **事実**: account の consumer は `delete_account_data` を `runBackgroundJob` で直接実行する（`queue.ts` 16 行）。search 系は Workflow へ引き渡してから ack する（同 18〜30 行）。
- **推論（実行して確かめていない）**: 停止中でも、キューに入っていたアカウント削除は DB を書き換えうる。
- **事実**: `search-index.ts` に停止の確認はない。生成（generation）が変わった場合の扱いは 2 通りある。実行の開始時に変わっていれば、後始末（`superseded-job-cleanup`）をして何もせず戻る（103〜106 行）。実行の途中（lease の更新時）に変わると、`retryable: false` の `SafeJobError`（`INDEX_SOURCE_CHANGED`）で失敗する（122 行）。ステップ側の再試行設定（8 回）がこのエラーでも再実行するかは、Cloudflare Workflows の挙動で、確かめていない。
- **推論（実行して確かめていない）**: 作成済みの Workflow インスタンスは、停止中も動き続けると考えられる。
- **事実**: `apps/api/src/index.ts` のチャット振り分けと、`apps/api/src/durable-objects/chat-execution.ts` 14 行、`apps/api/src/durable-objects/task-scheduler.ts` 49・70 行は停止を見ている（alarm は 60 秒後に再設定）。
- **事実**: Lambda 側の consumer が現行かは `infra/variables.tf` の `cloudflare_background_jobs_enabled`（既定 false、`infra/worker_groups.tf` 5 行で Lambda グループの有無を切り替える）で決まる。本番でどちらの値かは tfvars を確認していないため、**未確認**。停止前に現行のバックエンドを確認する。

結論（未実行の推論）: 全体停止の設定だけでは DB への書き込みは完全には止まらない。止める必要があるかは §3 で人が決める。

## 3. 人が決めること（TODO・ここでは決めない）

- TODO: 予防停止と再開の判断者、承認の要否（[preventive-stop.md](preventive-stop.md) §1 は下書き・未承認）。
- TODO: 全体停止の最大時間。§1 の 3 日未満という上限に対し、余裕をどれだけ取るか（例として 24 時間、48 時間、上限なしで Stripe の手動再送を必須にする、などの案がある）。
- TODO: 停止中に Cloudflare Queues の consumer を止めるか。止める場合の方法と、consumer に停止の確認を足すか（本番の挙動が変わるため、既定は無効にするなど別途設計が必要）。
- TODO: 長い停止の後の Stripe 手動再送の担当者と、取り残されたアップロード（署名付き URL で書かれたオブジェクト）の整理の担当者。
- TODO: 停止中にアカウント削除が実行されてよいかの判断。
- TODO: staging での演習と、結果の記録（この文書の数値は演習で確かめたものではない）。

## 4. 受け入れ条件との対応

- 処理ごとの表（アップロード、Stripe、SQS と Lambda、Queues と Workflow、チャット）: [preventive-stop.md](preventive-stop.md) §4（#2053 で追加済み）。この文書は根拠の数値と停止で止まらない処理を補う。
- Stripe の再送期限: 公式ページで確認済み（§1）。
