# 脆弱性を理由にした予防停止

修正版の公開前に重大な脆弱性が告知されたときに、継続・停止を判断し、停止・再開し、利用者に知らせるための平時の準備です。最終判断は人が行います。この文書は手順と雛形であり、本番の停止を有効にしたり、演習済みであることを示したりするものではありません。

関連: [#2045](https://github.com/videoq-jp/videoq/issues/2045) 判断手順、[#2046](https://github.com/videoq-jp/videoq/issues/2046) 停止・再開手順、[#2047](https://github.com/videoq-jp/videoq/issues/2047) 表示と告知、[#2048](https://github.com/videoq-jp/videoq/issues/2048) データ整合、[#2049](https://github.com/videoq-jp/videoq/issues/2049) 機能ごとの停止、[#2050](https://github.com/videoq-jp/videoq/issues/2050) イメージの更新経路。

## 1. 判断者と事前承認（下書き・未承認）

> **状態: 下書き。** 以下の判断者・代理・事前承認の内容は、リポジトリ所有者がこの PR または #2045 で承認するまで効力を持ちません。承認後に「承認日」と「承認者」を記入してください。

| 項目 | 下書き |
|---|---|
| 判断者 | yukiharada1228（リポジトリ管理者。[business-decisions-2026-11-25.md](business-decisions-2026-11-25.md) と同じ） |
| 代理 | **未定（要決定）**。現時点で書き込み権限と Cloudflare 本番設定の権限を持つ第二の人は記録されていない。 |
| 連絡がつかない場合 | 告知から 2 時間連絡がつかず、下の事前承認の条件に当てはまるときに限り、本番設定の権限を持つ人が事前承認の範囲で停止してよい。範囲外の判断（データ削除、鍵の失効、課金の変更、外部への公表）は行わない。 |
| 承認日 / 承認者 | 未記入 |

### 条件付きの事前承認（下書き）

次のどれかに当てはまる場合は、判断者の追加承認なしに停止してよい。停止した人は直後に判断者へ連絡し、記録を残す。

1. VideoQ が直接使う部品（Cloudflare Workers ランタイム、Hono、Better Auth、ffmpeg、whisper.cpp、Stripe 連携など）に、認証なしで悪用できる重大な脆弱性が告知され、修正版がまだ取り込めない。
2. 修正版の公開日時が前倒しで告知され、公開と同時に悪用が始まると見込まれる（いわゆる「修正版が前倒しされたら即時停止」）。
3. 影響が特定の機能（アップロードまたはチャット）に限られる場合は、まず機能単位の停止（§3）を選ぶ。全体停止は影響範囲が特定できないときに限る。

停止時間の上限は、判断者の確認なしでは **24 時間**（下書き）。Stripe の自動再送が届く期間（§4、本番で最長 3 日）よりも十分短くする。

### 選択肢の比較表（雛形）

告知ごとにこの表を複製して埋める。数値は推測で埋めず、わからない欄は「不明」と書く。

| 選択肢 | 想定される被害（悪用された場合） | 利用者への影響 | 検証にかかる時間 | 戻し方 | 採否と理由 |
|---|---|---|---|---|---|
| 継続 | | なし | | — | |
| 時間を決めた全体停止 | | 全機能が 503 | 停止・再開の確認（§2） | `MIGRATION_TRAFFIC_STATE=running` | |
| 一部停止（アップロード / チャット） | | 該当機能のみ 503 | §3 の確認 | `FEATURE_KILL_SWITCHES` を空に | |
| 監視強化 | | なし | ログ・WAF の確認 | — | |
| 緩和策（WAF ルール、設定変更） | | 状況による | 緩和策ごとの検証 | 緩和策を外す | |

記録する項目: 告知の出典と時刻、影響する部品と版、判断した人と時刻、選んだ選択肢、再開条件。

## 2. 全体の停止と再開（移行用の一時停止の再利用）

### 再利用できるか（コードの確認結果）

- `MIGRATION_TRAFFIC_STATE` は `running` 以外のどの値でも、`/health` 以外を認証より前に 503 `MIGRATION_PAUSED` にする（`apps/api/src/app.ts`、`apps/api/src/lib/migration-traffic.ts`）。チャットの Durable Object、エッジのチャット振り分け、定期処理、task-scheduler の alarm も同じ設定で止まる（[d1-application-pause.md](d1-application-pause.md)）。
- アプリ側の判定は値だけを見ており、DB 移行の調整役や所有権（DynamoDB / maintenance coordinator）には依存しない。所有権に結び付いているのは、設定を書き換える運用スクリプト `cutover-owned-api-traffic.cjs` 側である。したがって **仕組み自体は予防停止に再利用できる**。ただしその運用スクリプトは移行の所有権を要求するため、予防停止では使わない。
- 予防停止では値に `preventive` を使う。挙動は他の停止値と同じで、応答に `details.reason = "preventive"` が加わり、web は「予防的な停止で、攻撃を確認したためではない」と表示する（§5）。コードは `MIGRATION_PAUSED` のままなので、既存の停止確認（`verifyProductionTraffic`）はそのまま使える。
- `apps/api/wrangler.jsonc` は本番の `vars` に `MIGRATION_TRAFFIC_STATE: "running"` を持つ（132 行目）。ただし `cd.yml` の api-deploy は、反映の前に `.github/scripts/protect-api-deployment.cjs` を実行する。
  - **コードから読み取った挙動（実機未確認）**: 実際に動いている API Worker の値が `running` 以外（`paused`、`preventive`、空文字、綴りの誤りを含む）で、デプロイ対象の値が `running` のとき、このスクリプトは `PAUSED_SERVICE_REQUIRES_CONTROLLED_RESUME` で失敗し（20 行目）、api-deploy は Terraform の反映に進まない。したがって、停止中に CD が走っても値が自動で `running` に戻るのではなく、api-deploy が失敗して停止が維持される。
  - `d1-resource-deployment-config.cjs` の手前の確認も同じ判定を呼ぶ。値が設定されていない場合は停止中とみなされない。
  - テスト（`protect-api-deployment.test.cjs`）は `paused` などで同じ拒否を確認しているが、`preventive` の値そのものはテストされていない。
- 停止中でも **main へのマージと CD は止める。** 理由はガードが api-deploy にしかかからないためである。コードから読み取った挙動（実機未確認）として、web-deploy・docs-deploy・worker-deploy・db-migrate には同じガードがなく、変更の内容によっては停止中でも走る。また api-deploy が失敗すると、API の修正版も停止中のままではデプロイできない（下の再開手順）。

### 手順（下書き。staging での演習は未実施）

担当: §1 の判断者、または事前承認の範囲で本番設定の権限を持つ人。workflow は使わず、Cloudflare ダッシュボードの Worker 設定（Settings → Variables and Secrets）で行う。所要時間は未計測（演習で計測する）。

1. main へのマージと `cd.yml` の実行を止める（ブランチ保護か、運用者間の合意で）。
2. 告知（§5「事前」）を出す。
3. 本番 API Worker の変数 `MIGRATION_TRAFFIC_STATE` を `preventive` にして保存・デプロイする（コードのビルドは不要。新しい version として配布される）。
4. 確認: `curl -sS -o /dev/null -w '%{http_code}' https://videoq.jp/health` が 200、`/ready` と `/api/auth/get-session` が 503 で、本文の `error.code` が `MIGRATION_PAUSED`、`error.details.reason` が `preventive`。
5. AWS の SQS → Lambda を止める場合: 3 つの event source mapping（`videoq-worker-prod`、`videoq-worker-search-prod`、`videoq-worker-account-prod`）の `Enabled` を false にする（`aws lambda update-event-source-mapping --uuid <uuid> --no-enabled`）。元が無効だったものは触らない。キューの purge や reserved concurrency 0 は使わない（[cutover-sqs-consumers.md](cutover-sqs-consumers.md)）。SQS のメッセージは保持期間内であれば再開後に処理される。
6. Cloudflare Queues の consumer（`consumeBackgroundJobs`）と Workflow は、コード上 `MIGRATION_TRAFFIC_STATE` を見ていない。手順 3 は新しい要求の受け付けを止めるだけで、すでにキューに入ったジョブや実行中の Workflow は動き続ける（§4）。止める必要がある場合の方法（consumer の一時停止など）は未整備で、残課題とする。
7. 再開: コードから読み取った挙動（実機未確認）として、api-deploy は停止中の API Worker を `running` に戻す通常のデプロイを拒否するため、API の修正版を CD で出すには先に手で再開する必要がある。手順は、修正版を main に取り込む（CD は止めたまま）→ 判断者が API の修正が必要かを確認する → ダッシュボードで `MIGRATION_TRAFFIC_STATE` を `running` に戻す → CD を再開して API をデプロイする（再開の方法は下記）。`running` に戻した時点から修正版のデプロイ完了までは、未修正の API が公開される。CD の再開方法（コードから読み取っただけで、実機では確認していない）: `workflow_dispatch` は変更検出の比較基準を使わず、`spa-restoration-scope.cjs:48` により全対象のフラグが `true` になる（全ジョブが対象になる）。通常の push では、比較基準は「直近で成功し、Detect Changes も成功した main の run」（`cd.yml` の `path_base`）で、失敗した api-deploy の run は基準に進まないため、次の push で API の変更が再び検出されるはずである。どちらが適切かは判断者が演習前に決める。この間隔を許容できない場合の代替（修正版のデプロイ対象値を一時的に `running` 以外にするなど）は未検討で、演習前に判断者が決める。その後 `/ready` が 200 → event source mapping を元の状態に戻す → 告知（§5「再開時」）。リポジトリ内に、予防停止用の「制御された再開」の手順書は見つからなかった。`cutover-owned-api-traffic.cjs` は移行の所有権を要求するため使わない。

### 演習（人が行う手順・未実施）

本番では行わない。staging（[d1-staging-environment.md](d1-staging-environment.md)）で、`preventive` 設定 → `/ready` が 503 → `running` に戻す → `/ready` が 200 を行い、各段階の時刻を記録してこの節に追記する（演習の手順書と記録欄は [preventive-stop-drill.md](preventive-stop-drill.md)）。Lambda の停止は本番相当の mapping がないため、staging では手順書の読み合わせにとどめるか、隔離した fixture で行う。

## 3. 機能ごとの停止（アップロード・チャット）

API Worker の変数 `FEATURE_KILL_SWITCHES` で、コードのデプロイなしに機能単位で止める（設定の保存で新しい version が配布される）。既定は未設定で、何も止まらない。

| 値 | 止まるもの | 止まらないもの |
|---|---|---|
| `upload` | `POST /api/videos`、tRPC `videos.requestUpload` / `uploadPartUrl` / `completeMultipartUpload` / `confirmUpload` | 視聴、一覧、`videos.abortUpload`（後片付け）、チャット |
| `chat` | `POST /api/chat/messages/stream`、tRPC `chat.send`、LTI・Classroom・Moodle ネイティブの `POST /api/{lti,classroom,lms/native}/messages[/stream]` | 会話履歴の閲覧、アップロード |
| `youtube_import` | tRPC `videos.createYoutube`、`videos.retryYoutube`（TranscriptAPI へのリクエストが発生する新しい取り込み。#2174） | 取り込み済みの動画、アップロード、チャット |
| `public_chat` | 公開講座（`/c/{slug}`）からの質問。講座の解決後、回答の生成前に止める（#2177） | 共有リンク・招待・本人のチャット |
| `upload,chat` | 両方 | それ以外 |

- 止めた要求は 503、`error.code = "FEATURE_PAUSED"`、`error.details.feature` に機能名、`Retry-After: 300`。web は機能ごとの案内を表示する。
- 綴りの誤りなど未知の値が含まれると、両方の機能を止める（安全側）。
- 発行済みのアップロード URL や、すでに始まっている回答の配信は取り消さない。
- オンプレ版は環境変数 `FEATURE_KILL_SWITCHES` で同じように動く（プロセスの再起動が必要）。
- 上のガード（`protect-api-deployment.cjs`）は `MIGRATION_TRAFFIC_STATE` などだけを見ており、`FEATURE_KILL_SWITCHES` は対象外である。`FEATURE_KILL_SWITCHES` は wrangler.jsonc に書いていないため、停止中に CD が走ると、ダッシュボードで足した値は残らない可能性がある（反映方法は未確認）。停止中は CD を止める。

## 4. 停止中と再開後のデータ整合

| 処理 | 停止中 | 再開後 | 確認すること |
|---|---|---|---|
| アップロード（R2 への直接 PUT） | 新しい URL の発行と完了確認は 503。発行済みの署名付き URL は有効期限まで使え、R2 にオブジェクトが残りうる | 未確認のアップロードは既存の後片付けで予約が戻る（HS2: 1 回だけ返却） | 未確認の予約とオブジェクトの残り。必要なら利用者に再アップロードを案内 |
| Stripe webhook | 503 を返し、処理せずに拒否する。Stripe 側で再送待ちになる | 自動再送で処理される。イベントの順序は保証されないため、既存の冪等処理に依存する | 停止時間が再送期間内か。期間外のイベントはダッシュボード（作成後 15 日まで）か CLI（30 日まで）で手動再送 |
| SQS と Lambda | mapping を無効にすると新しい取り出しは止まる。実行中の Lambda は止まらない。メッセージはキューに残る | mapping を戻すと順に処理される | 実行中のジョブの終了、キューの保持期間、外部処理（文字起こしなど）の結果の取りこぼし |
| Cloudflare Queues と Workflow | API の停止は新しい要求を止めるだけで、キューの consumer と実行中の Workflow は停止設定を見ていないため動き続ける | 停止中に失敗したものは既存の再試行・回復手順（[search-workflow-recovery.md](search-workflow-recovery.md)）で扱う | 失敗・保留のジョブ件数 |
| チャット（Durable Object） | 新しい回答は 503。すでに配信中の回答は最後まで流れうる | 停止中の質問は利用者が再送する。回答は完了時にだけ保存されるので中途半端な回答は残らない | 停止直前の回答が保存されたか |
| 定期処理・task-scheduler | 業務処理をせず、alarm は後で起きるように残す | 再開後の alarm で続きが実行される | 再開後に alarm が動いたか |

数値の根拠（署名付き URL の有効期間、キューの保持期間、再試行の上限）、停止で止まらない処理の調べ結果、人が決めることの一覧は [pause-resume-data-consistency.md](pause-resume-data-consistency.md) にある。

**Stripe の再送期限（公式資料で確認、2026-12-13 時点）**: 本番では指数バックオフで最長 3 日間自動再送する。サンドボックスでは数時間のうちに 3 回。送信先を無効化・削除すると以降の再送は行われない。手動再送はダッシュボードでイベント作成後 15 日、CLI で 30 日まで。出典: [Stripe Webhook の自動再試行](https://docs.stripe.com/webhooks#automatic-retries)。このため、全体停止で webhook を拒否する時間の上限は 3 日未満とし、§1 では判断者の確認なしの上限を 24 時間とした（下書き）。停止中に Stripe の送信先を無効化してはならない。

## 5. 利用者への表示と告知

### 画面の表示（実装済み）

API の 503 本文を web が読み取り、画面上部に警告を出す（`apps/web/src/components/common/ServicePauseBanner.tsx`）。日本語と英語。

| API の応答 | 表示 |
|---|---|
| `MIGRATION_PAUSED` + `reason: preventive` | 安全確認のための予防的な停止で、攻撃や不正アクセスを確認したためではないこと、データは保持されていること、再開見込みはお知らせで案内すること |
| `MIGRATION_PAUSED`（理由なし） | メンテナンスによる停止 |
| `FEATURE_PAUSED` + `feature: upload` / `chat` / `youtube_import`（`public_chat` はチャットの `FEATURE_PAUSED` エラー） | その機能だけが止まっており、他の機能は使えること |

### 告知文の雛形

`<>` の部分を埋める。推測で再開時刻を書かない。

**事前（停止の前）**

> 件名: 【VideoQ】<日時> から一時的にサービスを停止します
>
> <部品名> に関する脆弱性が公表されたことを受け、安全を確認するため、<日時> から VideoQ を予防的に一時停止します（<対象: 全機能 / アップロード / AIチャット>）。現時点で VideoQ への攻撃や不正アクセスは確認していません。保存済みの動画やデータはそのまま保持されます。再開の見込みは <日時 / 決まり次第> お知らせします。

**停止中**

> 現在、安全確認のため VideoQ を予防的に停止しています（<対象>）。攻撃や不正アクセスを確認したための停止ではありません。次回のお知らせは <日時> の予定です。

**再開時**

> <日時> に VideoQ を再開しました。停止中にアップロードを完了できなかった動画は、お手数ですがもう一度アップロードしてください。停止中にお送りいただいた AI チャットへの質問は保存されていないため、再度お送りください。ご不便をおかけしました。

英語版も同じ構成で用意する（事前: "VideoQ will be temporarily stopped from <time> as a security precaution ... We have not found any attack on or unauthorized access to VideoQ."）。

### 告知の手段（未決定・要判断）

ステータスページは現在ない。候補は (a) 登録利用者へのメール（既存の Mailgun 送信）、(b) videoq.jp のお知らせページ、(c) 外部のステータスページサービス。どれを使うかは判断者が決める。

## 6. ffmpeg・whisper.cpp・compose イメージの更新経路

担当は §1 の判断者（下書き。代理が決まれば併記する）。確認頻度は下書き。

詳細版（経路ごとの根拠・担当・確認頻度の草案、Node のずれの確認結果）は [`image-update-paths.md`](./image-update-paths.md)。この表は停止時の要点だけを載せる。

| 経路 | 現在の固定方法 | 修正版の取り込み | 確認頻度（下書き） |
|---|---|---|---|
| Node / Python / Lambda ベースイメージ | digest 固定 | Dependabot（docker、週 1 月曜）と Runtime Updates（毎日） | 自動 PR を週 1 回確認 |
| Lambda の ffmpeg | BtbN/FFmpeg-Builds の固定スナップショット（`apps/worker/security/ffmpeg-lambda/pins.json`） | **自動更新なし**。新しい autobuild を選び、`pins.json` のハッシュと release 資産を手で更新 | FFmpeg のセキュリティ告知を週 1 回確認 |
| オンプレの ffmpeg | `apps/worker/Dockerfile.onprem` の `FFMPEG_VERSION` / `FFMPEG_SHA256` を手で変更して自前ビルド | 手動 | 同上 |
| whisper.cpp | `apps/inference/whispercpp/Dockerfile` の upstream digest（アーキテクチャごとの許可リスト） | **Dependabot の対象外**（対象は `apps/inference/whisper`）。`whisper-runtime-candidate.yml` / `whisper-candidate-publish.yml` で候補を作る | upstream リリースを週 1 回確認 |
| docker-compose（`pgvector/pgvector:pg17`、`softwaremill/elasticmq:latest`、`caddy:2-alpine`） | **digest 固定なし**（タグのみ） | `docker compose pull` の時点で変わる。Dependabot の docker-compose 設定はあるが、タグのみの指定では更新 PR にならないことがある | 月 1 回。digest 固定は別 issue で検討 |

注意: `apps/api/Dockerfile` と `apps/web/Dockerfile` の Node は `26.13.1`、`.node-version` は `26.15.0` でずれている。Node の修正版を取り込むときは両方を合わせて確認する。

### Lambda の ffmpeg を自前ビルドに切り替える手順（未検証）

**性能・互換性は未検証。** BtbN のビルドが遅れる、または取り下げられた場合の代替。

1. `apps/worker/Dockerfile.onprem` の `ffmpeg-build` ステージと同じ方法で、ffmpeg.org の公式ソース（SHA256 確認付き）から静的ビルドする。Lambda 用には Lambda ベースイメージ（`public.ecr.aws/lambda/python:3.14`）と同じ glibc 系でビルドするか、静的リンクで依存を持たないことを確認する。AV1 など Lambda で使うコーデックの有効化はオンプレ版の configure と異なるため、`verify_lambda_ffmpeg.py` が要求するコーデックを洗い出して configure に加える。
2. `apps/worker/Dockerfile` の `ffmpeg-package` ステージを、BtbN のアーカイブ取得（`download.py` / `package.py`）の代わりに 1 の成果物を使うよう切り替える。`pins.json` の供給元・ハッシュを更新し、Lambda の policy が要求するパッケージ識別（`.note.package`）を付ける。
3. CI の worker ジョブ（native AMD64 の probe）と ARM64 候補スキャンで、`verify_lambda_ffmpeg.py` の確認（版、AV1、H264/AAC、MP3、HTTP range）を通す。
4. staging で実際の動画の処理時間とメモリを BtbN 版と比べてから本番に出す。

### 修正版で再ビルドしてデプロイするまでの時間（未計測）

`cd.yml` は `workflow_dispatch` を持ち、worker-build → worker-deploy を実行できる。修正版を取り込んだ main で一度実行し、開始から deploy 完了までの時間をこの節に記録する（本番 workflow の実行は人が行う）。
