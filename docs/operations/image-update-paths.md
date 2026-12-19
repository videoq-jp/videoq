# ffmpeg・whisper.cpp・compose 用イメージの更新経路と代替ビルド

Issue: #2050。脆弱性の修正版が出たときに、どの経路で、誰が、どのくらいの頻度で気づき、本番へ届けるかをまとめる。
内容は `origin/main`（`fc0d2500e`、2026-12-14 時点）のファイルを読んで確かめた事実に基づく。推論は「推論」、未確認は「未確認」と明記する。`TODO(人の判断)` と書いた箇所は、担当者・頻度・閾値など人が決める事項で、AI は決めていない。

## 1. 経路ごとの現状と担当・確認頻度

| 対象 | 現在の固定方法（根拠） | 修正版が届く経路 | 自動検知 | 担当 | 確認頻度 |
| --- | --- | --- | --- | --- | --- |
| Lambda 用 ffmpeg（第三者ビルド） | BtbN/FFmpeg-Builds の `autobuild-2026-11-28-13-45`（`apps/worker/security/ffmpeg-lambda/pins.json:5`）を SHA256 で固定。原本は自リポジトリの `dependency-ffmpeg-9.1-btbn-20261128` リリースに保管（`apps/worker/security/ffmpeg-lambda/download.py:10`）。`apps/worker/Dockerfile:16-20` の `ffmpeg-package` ステージが取得・検証する | 人が新しい上流ビルドを選び、`pins.json` のハッシュと `download.py:10` の `RELEASE` を更新し、保管リリースを作り直す。`ffmpeg-lambda/README.md` は固定・保管・検証の仕組みを説明しており、更新手順そのものは書いていない。この更新の流れは `pins.json`、`download.py`、README から読み取った推論で、実行して確かめていない | 新しい上流ビルドの検知は仕組みなし（未確認: 他に通知の仕組みがないかは人が確認）。デプロイ済みイメージの既知脆弱性は、毎日の Production container scan（`.github/OPERATIONS.md:60` の表、`.github/workflows/operations.yml:108` の `container-security` ジョブ。結果は Actions の実行と要約のみで Issue は作らない）が検出する。ffmpeg が対象に含まれる根拠は README の「production と candidate の scan policy は両実行ファイルの FFmpeg package identity を要求する」（推論: 既知脆弱性が見つかれば失敗する） | TODO(人の判断) | TODO(人の判断) |
| オンプレ用 ffmpeg（自前ビルド） | `apps/worker/Dockerfile.onprem:3-4` の `FFMPEG_VERSION=9.1` / `FFMPEG_SHA256` を手で変更（取得元は `https://ffmpeg.org/releases/`、`:5`） | ffmpeg.org の新しいリリースに ARG を更新 | 新リリースの検知はなし（この ARG はイメージ参照ではなく、Dependabot の docker 項目の対象ではない。推論）。未確認: オンプレの worker イメージ自体を定期 scan する仕組みの有無（`OPERATIONS.md:36` の定期 scan は上流の固定イメージが対象）。なお `.github/WORKFLOWS.md:199` は「checksum-pinned 9.0.2 source」と書いていて、`Dockerfile.onprem:3` の 9.1 と食い違う（文書側が古い。本 PR では直さない） | TODO(人の判断) | TODO(人の判断) |
| whisper.cpp（`apps/inference/whispercpp`） | 上流 `ghcr.io/ggml-org/whisper.cpp` の digest を `apps/inference/whispercpp/Dockerfile:2`（`UPSTREAM_IMAGE`）と `:7-11` の `case`（amd64 と arm64 の許可 digest）で固定。同じ digest が `.github/whisper-runtime-pins.json:14-15`、`apps/inference/whispercpp/provenance.json:8-9`、`.github/workflows/whisper-runtime-candidate.yml:24,27`、`.github/scripts/whisper-candidate-publication.py:19,27`、`apps/inference/whispercpp/security/` 配下の JSON にもある。利用側の pin（`.github/whisper-runtime-pins.json` の `images`）は、このリポジトリが公開した候補イメージ `ghcr.io/videoq-jp/videoq-whispercpp-candidate` の digest | 上流の新 digest を人が選び、上記の箇所をそろえて更新し、候補ビルド（`whisper-runtime-candidate.yml`）と公開（`whisper-candidate-publish.yml`、`ci.yml` の `whisper-candidate-publish` モード）を通してから利用側の pin を替える（`provenance.json` の `verificationRequired` に「利用側 pin の変更前に不変の公開 digest」とある）。この流れは読み取りに基づく推論で、実行していない | 新 digest の検知はなし。`.github/dependabot.yml` の docker 項目は `/apps/api`、`/apps/web`、`/apps/worker`（`:92-95`）、`/apps/inference/whisper`（`:120`）、`/.github/operations-tools`、`/.github/moodle-cpu` で、`/apps/inference/whispercpp` は含まれない。`gitsubmodule`（`:172`）は任意の whisper.cpp チェックアウト用で別物。固定中の digest の既知脆弱性は、毎日の on-prem 上流イメージ scan（`OPERATIONS.md:36`、`operations.yml:308`）が対象にする | TODO(人の判断) | TODO(人の判断) |
| docker-compose の `pgvector/pgvector:pg17`、`softwaremill/elasticmq:latest`、`caddy:2-alpine` | `docker-compose.yml:15,96,292`。いずれも digest なし（同ファイル `:33` の `dxflrs/garage:v2.6.0` は digest 固定） | タグが動くので、pull し直せば新しいイメージになる。`latest` は意図しない大きな更新も入る | `docker-compose` の Dependabot 項目（`dependabot.yml:134`、`compose-minor-patch` グループ、毎週月曜 09:00 JST）がある。ただし `latest` にはバージョンの比較対象がなく、更新 PR の対象にならない（推論）。digest 固定がないため、どの版を使っているかの再現性もない | TODO(人の判断) | TODO(人の判断) |
| Node・Python・Lambda ベースイメージ | digest 固定（例: `apps/worker/Dockerfile:3` の `public.ecr.aws/lambda/python:3.14@sha256:...`）。Dependabot の docker 項目（`dependabot.yml:91-112`、毎週月曜 09:00 JST）が更新する。ただし `dependabot.yml:105-111` の `ignore` が `python`、`public.ecr.aws/lambda/python`、`lambda/python` の semver-major と minor を除外しているため、Python・Lambda ベースイメージで自動 PR になるのは patch と digest の更新だけで、minor 以上の移行は人が別に判断する（同ファイルのコメントも「minor/major の interpreter 移行は別に確認する」としている）。Node は `ignore` の対象外なので、タグと digest の更新が対象になる（推論。節 2 の注記を参照）。Runtime Updates（`.github/workflows/runtime-updates.yml:3-4`、毎日 00:13 UTC）は `.github/runtime-versions.json` の版などを更新する | PR 経由 | あり。ただし節 2 のとおり、Node のバージョンはファイルごとにずれていて、自動化が常に最新を保つわけではない | 担当は [`preventive-stop.md`](preventive-stop.md) §6 が「§1 の判断者」としている。本書では担当者を決めておらず、その割り当ては人が決める（TODO(人の判断)） | 週次（Dependabot）・毎日（Runtime Updates）の自動実行 |

確認頻度の選択肢（決めるのは人）:

- 毎週: Dependabot の実行日（月曜 09:00 JST、`dependabot.yml`）に合わせる。
- 毎日: Runtime Updates（毎日 00:13 UTC）や Operations（毎日 09:17 JST）と同じ周期にする。
- 通知起点: 上流の security advisory を購読し、通知があったときだけ確認する（見落とし対策として月次の棚卸しを併用するかも決める）。

TODO(人の判断): 各行の担当者（個人名またはロール）、確認頻度、確認した記録の置き場所。

関連文書と重複: [`preventive-stop.md`](preventive-stop.md)（Issue #2045、PR #2053、2026-12-12 にマージ済み）の §6「ffmpeg・whisper.cpp・compose イメージの更新経路」は、本書と同じ範囲を先に扱っている。以前この段落で「重複する表はない」と書いたのは誤りだった。関係は次のとおり。

- 重複する部分: 経路ごとの表（§6 の「現在の固定方法」「修正版の取り込み」「確認頻度（下書き）」）は、本書の節 1 の表と同じ経路を扱う。§6 は担当を「§1 の判断者」、頻度を「下書き」としていて、本書の担当・頻度の列（TODO）と同じく未決定である。Lambda の ffmpeg を自前ビルドに切り替える手順（未検証）と、再ビルドからデプロイまでの時間（未計測）も、§6 に同名の節がある。
- 本書が足すもの: 各固定箇所のファイル・行番号と、読み取りで確かめた根拠、自動検知の有無とその範囲（Dependabot の `ignore`、Production container scan など）、Node の版のずれの詳細（`Dockerfile.local`・`Dockerfile.dev` の版、`runtime-versions.py` の書き換え範囲、コミット `07581c5fe`。ずれ自体は `preventive-stop.md` の注意にもある。節 2）、自前ビルドの手順の詳細（検証スクリプトが要求するコーデック、受領書の形式、ARM64 での確認など。節 3）、`workflow_dispatch` の起動条件と各ジョブの `timeout-minutes`、計測の記録欄（節 4）。
- 本書にだけある見立ての違い: §6 の表は Lambda の ffmpeg の確認を「FFmpeg のセキュリティ告知を週 1 回」とし、本書は頻度の選択肢を並べるだけで決めていない。docker-compose の行について §6 は「月 1 回」を下書きとし、本書は `latest` タグが Dependabot の更新 PR の対象にならない点を根拠つきで書いている。頻度は §6 の下書きを採るか本書の選択肢から選ぶかを人が決める。
- 担当者の扱い: 担当は、§6 に従い、`preventive-stop.md` §1 の判断者を割り当てる場合はその人・ロールにそろえる。ただし、どの経路をその判断者に割り当てるか、別の担当を置くかは人が決めることで、本書では決めていない。
- 重複の解消: 同じ内容を 2 か所に持つと食い違うおそれがある。どちらを正本にするか（たとえば §6 の表から本書の節 1 へリンクする、または本書の表を §6 に統合する）は人が決める。本 PR は `preventive-stop.md` を変更しない。

## 2. 見つかった差異（事実と、未確認の推測）

- 事実（`origin/main` で確認）: `apps/api/Dockerfile:3` と `apps/web/Dockerfile:2` は `node:26.15.0-alpine`。`apps/api/Dockerfile.local:2` と `apps/web/Dockerfile.dev:2` は `node:26.14.0-bookworm-slim`。`.node-version`（1 行目）と `.github/runtime-versions.json:2` は `26.15.0`。
- 事実: `.github/scripts/runtime-versions.py:24-27` の `NODE_FILES` は上記 4 つの Dockerfile を指す。ただし `:103-107` の処理は、`FROM node:` 行の直後にある npm の管理ブロックを書き換えるだけで、`FROM node:` のタグ自体は書き換えない。Node 26.15.0 への更新コミット `07581c5fe`（2026-12-09）が変えたのは `.github/runtime-versions.json`、`.node-version`、`.nvmrc` の 3 ファイルのみで、Dockerfile は含まれない。
- 推論: Dockerfile の Node タグ（と digest）の更新は Dependabot の docker 項目（`dependabot.yml:91-112`、`/apps/api`・`/apps/web`）が担い、`ignore` は python、`public.ecr.aws/lambda/python`、`lambda/python` のみなので Node は対象に含まれるはずだが、`/apps/api/Dockerfile.local` と `/apps/web/Dockerfile.dev` が Dependabot の走査対象になるかは確認していない。
- 未確認の推測: ずれが残っている原因（更新 PR の保留、Dependabot の対象外、意図的な据え置き）は、リポジトリのコードだけでは分からない。作業時点でオープンな PR 30 件以内に Node 更新の PR は見当たらなかった。Dependabot と Runtime Updates の直近の実行結果を人が確認する。
- この文書では Dockerfile を変更していない。

## 3. Lambda の ffmpeg を自前ビルドに切り替える手順

[`preventive-stop.md`](preventive-stop.md) §6 の同名の節（4 段階の短い手順）を、検証スクリプトとワークフローの読み取りで具体化したもの。両者の手順は矛盾しない（§6 の 1〜4 は、本節の 2〜7 に対応する）が、二重管理になっている点は節 1 の「関連文書と重複」を参照。

性能は未検証。以下はビルドの流れを示す案で、実行して計測した結果はない。BtbN の既存ビルドと同じ速度・コーデック構成になる保証はない。

### 3.1 前提と、そのままでは足りない点

- Lambda イメージは `apps/worker/Dockerfile`。`ffmpeg-package` ステージが保管済みアーカイブを取り出し（`Dockerfile:16-20`）、最終ステージが `/usr/local/bin` へ置く（`Dockerfile:45-46`）。ベースは `public.ecr.aws/lambda/python:3.14`。
- オンプレ用 `Dockerfile.onprem:1-16` のビルドは `--disable-autodetect` で、有効なのは `libmp3lame`、`openssl`、`zlib` のみ。Lambda 用の検証 `apps/worker/security/verify_lambda_ffmpeg.py:41-56` は、実際のエンコード・デコードを走らせて `libaom-av1`（AV1 エンコード、`:42`）、`libdav1d`（AV1 デコード、`:43`）、`libopenh264` と `aac`（`:47`）、`mp3`（`:53-54`）が使えることを要求する。オンプレのレシピをそのまま持ち込むと検証に失敗する。
- 検証 `verify_lambda_ffmpeg.py:13-27` は `pins.json` の `buildVersion`・`sourceCommit`・`upstreamRelease`、`/usr/share/doc/videoq-ffmpeg/source.json`（受領書）、および BtbN の LGPL 文書の SHA256 固定値（`:26`）を前提にしている。自前ビルド用には受領書の形式と検証の両方を更新する必要がある。
- TODO(人の判断): 自前ビルドで保つコーデックの範囲。`apps/worker/worker_python` が実際に使う ffmpeg の機能を確認し、検証の要求を緩めるか、ライブラリを追加するかを決める。

### 3.2 手順案

1. 作業ブランチを切る。本番の `main` や CD には触れない。
2. `apps/worker/Dockerfile` に、Lambda ベース（`lambda-base`）の上でソースから ffmpeg をビルドするステージを追加する。`Dockerfile.onprem` の ARG（`FFMPEG_VERSION`、`FFMPEG_SHA256`）、tar の SHA256 検証、`--package-metadata` による `.note.package` 付与の流れを流用する。
3. `./configure` に、検証が要求するコーデックのライブラリを有効にするオプションを足す。ライブラリの入手経路（dnf のパッケージか、ソースの固定か）は TODO(人の判断)。LGPL 構成を保つ（GPL になるオプションを使わない）。ライセンス上の判断は人が行う。
4. 出力の受領書（`source.json` 相当）と `verify_lambda_ffmpeg.py` を、自前ビルドの値（バージョン、ソースの SHA256）を見る形に変更する。
5. 出力先を `/ffmpeg-out/ffmpeg`、`/ffmpeg-out/ffprobe`、`LICENSE.txt`、`source.json` にそろえ、最終ステージの `COPY` を変えずに済ませる。
6. ARM64 で通す。`.github/workflows/container-validation.yml:87-108`（ARM64 の production ターゲットをビルドし、`verify_lambda_ffmpeg.py` を実行）で確認する。AMD64 の native 実行は `.github/workflows/ci.yml:876-882`。
7. 性能の確認（未実施）: 代表的な動画で、BtbN 版と自前版の処理時間、メモリ、出力の同等性を比較し、Lambda のタイムアウトとメモリ設定に収まるかを記録する。この結果が出るまで、本番には使わない。
8. 切り替えの判断（TODO(人の判断)）: 誰が、どの条件（BtbN の更新が N 日以上ない、重大な脆弱性が未修正、など）で切り替えるか。閾値は人が決める。
9. 戻し方: 切り替えは `Dockerfile`、`pins.json` 系、検証スクリプトの差分に閉じるので、元のコミットへ戻して、次節の手順で出し直す。

## 4. `workflow_dispatch` で修正版を再ビルドしてデプロイするまでの流れ

[`preventive-stop.md`](preventive-stop.md) §6 の「修正版で再ビルドしてデプロイするまでの時間（未計測）」と同じ計測課題である。計測結果は 1 か所にだけ記録し、どちらに置くかは人が決める（節 1 の「関連文書と重複」）。

根拠: `.github/workflows/cd.yml`。

- `workflow_dispatch` で CD を起動すると、`.github/scripts/spa-restoration-scope.cjs:48` により、変更の有無にかかわらず `api`・`worker`・`migrate`・`docs`・`web` のフラグがすべて `true` になる（`workflow_run` の特定の復旧ケースを除く、`:26-32`）。
- Lambda への経路は `worker-build`（`ubuntu-24.04-arm` で認証情報なしに ARM64 イメージをビルド、`cd.yml:471`、`timeout-minutes: 30`）から `worker-deploy`（ECR へ push し、`update-function-code` と `wait function-updated` を関数ごとに実行、`cd.yml:498`、`timeout-minutes: 20`）。`worker-deploy` は `db-migrate`、`api-deploy`、`web-deploy` の完了を待つ（`:506`）。`CLOUDFLARE_BACKGROUND_JOBS_ENABLED` が `true` でない場合は、media 用に加えて search 用・account 用の Lambda も更新するので、所要時間はその分増える。`db-migrate` の `timeout-minutes` は 125、`api-deploy` と `web-deploy` は 15。
- 同時実行は `cd-production` グループで直列化され、実行中のものは取り消されない（`cd.yml:15-17`）。
- 起動できる条件は `.github/scripts/validate-deployment.cjs` が検査する（読んだ内容）。
  - リポジトリが `videoq-jp/videoq` で、ref が `refs/heads/main` であること（`:21`）。
  - `main` の最新コミットと起動したコミットが一致すること。古いコミットは拒否される（`:39-43`）。
  - `workflow_dispatch` の場合、その最新コミットに対する `ci.yml` の push 実行のうち最新のものが存在し、成功していること。失敗中・実行中の新しい run があれば、古い成功にはフォールバックしない（`:48-57`）。
  - したがって、修正版を反映したコミットが `main` に入り、その push の CI が成功してから初めて dispatch できる。計測もこの条件を満たす状態で行う必要がある（CI の所要時間は上の合計に含まれない）。
  - dispatch を実行できる権限（GitHub の権限や environment の承認の有無）はこのスクリプトからは分からず、未確認。

所要時間の計測: 未実施。本番の workflow を動かすため、AI は実行していない。

TODO(人の判断): 計測の実施者と実施日。

計測の記録欄:

| 項目 | 値 |
| --- | --- |
| 実施日 | 未記録 |
| 実施者 | 未記録 |
| 対象の run URL | 未記録 |
| 開始から `worker-build` 完了まで | 未記録 |
| `worker-build` 完了から `worker-deploy` 完了まで | 未記録 |
| 合計（起動から Lambda 更新完了まで） | 未記録 |
| 備考（待ち時間、失敗、再実行） | 未記録 |

計測の方法案: GitHub の Actions 画面で CD の run を開き、各ジョブの開始・終了時刻を記録する。`gh run view <run-id> --json jobs` の `startedAt` / `completedAt` でも取得できる（読み取りのみ）。

## 5. 受け入れ条件の状況

- 経路ごとの担当と確認頻度: 経路の一覧は記録済み。担当者と頻度は人の判断待ち（節 1）。
- Lambda の ffmpeg を自前ビルドに切り替える手順: 案を記録済み。性能は未検証（節 3）。コーデック構成の決定は人の判断待ち。
- `workflow_dispatch` から再デプロイまでの所要時間の計測: 未実施。人が行う（節 4）。

この文書だけでは受け入れ条件 1 と 3 は満たされない。Issue #2050 は閉じず、PR は `Refs #2050` とする（`Closes` を使わない）。
