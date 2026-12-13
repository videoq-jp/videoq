# 予防停止の演習記録（#2046）

[#2046](https://github.com/videoq-jp/videoq/issues/2046) の「停止・再開の手順」と「staging で 停止 → 503 → 再開 を演習した記録」のための文書です。

- 関連: [preventive-stop.md](preventive-stop.md)（PR [#2053](https://github.com/videoq-jp/videoq/pull/2053) でマージ済み）の §2 が、予防停止の判断者・事前承認の下書き（§1）と停止・再開の手順（§2）を持つ。本書はその §2 の手順を staging で演習するための手順と記録欄である。
- 本書の事実は、作成時点の `origin/main`（`fc0d2500e`）のコード・文書を読んで確認したものと、読んだだけで実機では確認していないもの（推論）を分けて書く。コードを読んだことは、挙動を実行して確認したことを意味しない。
- **この文書は演習を実施した証拠ではありません。記録欄はすべて未記入です。** #2046 の完了条件のうち、staging での演習記録は人の決定と実施が必要で、この変更では満たしていません。

## 1. 再利用の可否（リポジトリでの確認結果）

事実（`origin/main` のコード・文書を読んで確認。実行はしていない）:

- `MIGRATION_TRAFFIC_STATE` が未設定または `running` 以外のとき、新しい要求を止める判定は値だけを見る（`apps/api/src/lib/migration-traffic.ts` の `applicationTrafficPaused`）。DB 移行の調整役や所有権には依存しない。結び付いているのは設定を書き換える運用側（[cutover-api-traffic.md](cutover-api-traffic.md) の `cutover-owned-api-traffic.cjs`）である。
- `preventive` は専用の値として実装済み。同ファイルの `migrationPausedResponse` は、値が `preventive` のときだけ 503 本文に `error.details.reason = "preventive"` を加える。それ以外の停止値と同じく `MIGRATION_PAUSED`、`Retry-After: 60`、`Cache-Control: no-store`。web 側の表示は `apps/web/src/components/common/ServicePauseBanner.tsx`（[preventive-stop.md](preventive-stop.md) §5）。
- 挙動は [d1-application-pause.md](d1-application-pause.md) のとおり。GET/HEAD `/health` 以外は認証・業務処理より前に 503 `MIGRATION_PAUSED`、`/ready` は DB を開かず 503、Stripe webhook も 503 で拒否する（再送に任せる）。`apps/api/src/app.ts` も `/health` の GET/HEAD だけを通す。
- Lambda と SQS を止める方法は [cutover-sqs-consumers.md](cutover-sqs-consumers.md)：3 つの event source mapping（`videoq-worker-prod`、`videoq-worker-search-prod`、`videoq-worker-account-prod`）の `Enabled` を無効にする。元が無効のものは触らない。queue の purge と reserved concurrency 0 は使わない。同文書が扱う手段は専用 adapter（移行の所有権が前提）で、予防停止で AWS CLI を直接使うことは [preventive-stop.md](preventive-stop.md) §2 手順 5 の記載による。

未実行・未確認:

- 単体テスト（`apps/api/test/migration-traffic.test.ts`）は、この PR の作成時点の `origin/main` では再実行していない（依存関係をインストールしていない）。以前の base では 8 件成功したと記録していたが、現在の main での結果としては扱わない。いずれにせよ停止・再開の演習の代わりにはならない。

## 2. 演習前に人が決めること

| 項目 | 状態 |
|---|---|
| 演習の実施者 | TODO（決定者が指名する。氏名はここに推測で書かない） |
| 演習の対象環境 | TODO。注意: `apps/api/wrangler.d1-staging.jsonc` はアプリ本体ではなく `scripts/migrations/d1/staging-proxy.ts` を動かす移行検証用の設定で、冒頭に「アプリのデプロイに使わない」旨があり、workers.dev・preview URL・routes も無効（[d1-staging-environment.md](d1-staging-environment.md)）。したがって `preventive` の 503 を確認できる公開 route 付きの staging API Worker は、リポジトリからは確認できない（存在しないとまでは言えない）。選択肢: (a) 演習用に公開 route を持つ staging Worker を用意する（Cloudflare の変更を伴うため承認が必要）、(b) ローカルの `wrangler dev` または Node API で `MIGRATION_TRAFFIC_STATE` を切り替える（本番相当ではないと明記する） |
| 停止時間の上限・承認 | TODO（[preventive-stop.md](preventive-stop.md) §1 の下書きに従う。承認者が確定する） |
| Lambda 停止の演習方法 | TODO。本番 mapping は演習で触らない。選択肢: 手順の読み合わせのみ、または隔離した fixture（cutover-sqs-consumers.md の検証と同様） |

## 3. 停止・再開の手順と演習手順

### 誰が・どの手段で・どれくらいか

| 項目 | 内容 |
|---|---|
| 実施者 | TODO（§2。決定者が指名する） |
| 手段 | `MIGRATION_TRAFFIC_STATE` の変更は Cloudflare ダッシュボードの Worker 設定、または [cutover-api-traffic.md](cutover-api-traffic.md) の仕組み。後者は移行の所有権を要求する（`cutover-owned-api-traffic.cjs`）ため、予防停止での使用可否は [preventive-stop.md](preventive-stop.md) §2 は使わないとしているので、それに従う。Lambda 側は AWS の event source mapping（[cutover-sqs-consumers.md](cutover-sqs-consumers.md)）。preventive-stop.md §2 は workflow を使わずダッシュボードで行うとしている |
| 所要時間 | 未計測。演習で計測して §4 に記録する。上限は TODO（[preventive-stop.md](preventive-stop.md) §1 の下書きは 24 時間だが未承認） |
| 注意 | 事実: `apps/api/wrangler.jsonc` は本番 `vars` に `MIGRATION_TRAFFIC_STATE: "running"` を持つ。`.github/scripts/protect-api-deployment.cjs`（`cd.yml` の `api-deploy` が呼ぶ）は、配備済みの値が `running` 以外で配備対象が `running` のとき `PAUSED_SERVICE_REQUIRES_CONTROLLED_RESUME` で失敗する、とコード上は読める。推論: 停止中に CD が走っても値が黙って `running` に戻るのではなく、`api-deploy` が失敗する可能性が高い（実機では未確認）。それでも停止中の main へのマージと CD は止めるのが安全（preventive-stop.md §2 手順 1）。この点は演習の「気づき」に記録する |

### 停止（対象環境で）

1. 停止前: `GET /health` が 200、`GET /ready` が 200 であることを記録する。
2. `MIGRATION_TRAFFIC_STATE` を `running` 以外の値（予防停止では `preventive`。使うと手順 5 の表示も確認できる）にして保存・デプロイする。時刻を記録する。
3. `GET /health` が 200、`GET /ready` と認証系 GET が 503、本文 `error.code` が `MIGRATION_PAUSED`、`Retry-After: 60` であることを確認する。`preventive` を使った場合は `error.details.reason` が `preventive` であることも確認する。反映までの時間を記録する。
4. Lambda を止める場合（本番では SQS 側の停止判断が別途必要）: 3 つの event source mapping（`videoq-worker-prod`、`videoq-worker-search-prod`、`videoq-worker-account-prod`）の `Enabled` を無効にする。元から無効のものは触らない。queue の purge、reserved concurrency 0、メッセージ削除、関数設定の変更は行わない。停止前の各 mapping の `Enabled` を記録しておく（再開時に元の状態へ戻すため）。
5. （web を含む環境で）画面に停止表示（ServicePauseBanner）が出ることを確認する。

### 再開

6. 修正版を取り込んで配布した後（予防停止の場合）、`MIGRATION_TRAFFIC_STATE` を `running` に戻して保存・デプロイする。時刻を記録する。
7. `GET /ready` が 200 に戻ることを確認する。再開までの時間を記録する。
8. 手順 4 で無効にした mapping だけを、記録した元の状態（有効）に戻す。CD を再開する。
9. 手順の抜けや曖昧さを「気づき」に書く。

### 演習で確認できる範囲

- 手順 1〜3、6〜7（Worker の停止・503・再開）は、公開 route を持つ staging または明記した代替環境で確認できる（§2）。
- 手順 4 と 8（Lambda・SQS）は本番 mapping を触らないため、既定では演習の対象外。§2 で選んだ方法（読み合わせ、隔離 fixture）に従い、実機で動かしていない場合は §4 に「未演習」と書く。

## 4. 記録欄（未実施・すべて未記入）

| 段階 | 時刻 | 所要 | 結果 |
|---|---|---|---|
| 停止前の確認 | 未記入 | 未記入 | 未記入 |
| 設定変更（停止）の保存 | 未記入 | 未記入 | 未記入 |
| 503 の確認 | 未記入 | 未記入 | 未記入 |
| 設定変更（再開）の保存 | 未記入 | 未記入 | 未記入 |
| 200 の確認 | 未記入 | 未記入 | 未記入 |
| Lambda / SQS の停止・復元（手順 4・8。未演習なら「未演習」と書く） | 未記入 | 未記入 | 未記入 |
| 合計（停止開始から再開確認まで） | — | 未記入 | 未記入 |

実施日 / 実施者 / 対象環境 / 気づき: 未記入
