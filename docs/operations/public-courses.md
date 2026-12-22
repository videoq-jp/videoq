# 公開講座の運用（#2172）

公開講座は、誰でも見られて検索エンジンにも載せられる無料の講座（`/c/{slug}`）。共有リンク（`/share/{slug}`、有料・限定公開）とは別の機能。計画全体は `docs/design/public-courses-and-operator-transcriptapi-plan.md`。

## 設定（API Worker）

| 変数 | 値 | 意味 |
| --- | --- | --- |
| `PUBLIC_COURSES_STAGE` | 未設定 / `off` | 機能を無効にする（既定）。作成者の画面に入口が出ず、API は NOT_FOUND を返す。**公開中の講座は自動では非公開にしない**（日次の再確認も止まる） |
| | `allowlist` | 段階0〜2。`public_publishers` に入っているアカウントだけが公開できる。許可を外すと、次の日次の再確認で、その人の講座は非公開になる |
| | `open` | 段階3。全員が公開できる |
| `PUBLIC_COURSES_INDEXING` | `on` | 条件（説明300文字以上・動画3本以上。`packages/domain/src/public-course.ts`）を満たす講座を、検索エンジンに載せてよい状態にする。それ以外は `noindex` |
| `PUBLIC_COURSES_DAILY_ANSWER_LIMIT` | 整数 | 公開講座の AI 回答の、運営全体の24時間あたりの上限（未設定は2000。仮の値） |
| `PUBLIC_COURSES_PER_OWNER_LIMIT` | 整数 | 1人が同時に公開できる講座数（段階2で `1`）。未設定は上限なし |
| `YOUTUBE_DATA_API_KEY` | 既存 | YouTube の公開設定・埋め込み可否・チャンネル ID の確認に使う。未設定だと確認できず、公開できない（`METADATA_UNCHECKED`） |

オンプレ版では YouTube 連携がないため、常に無効。

## 公開の条件（`publicCourseFailures`）
- 作成者に公開の許可がある（段階による）。
- LMS から管理されている講座ではない。
- 講座の説明がある。動画が1本以上ある。
- すべての動画が YouTube から取り込まれ、処理が完了している。
- すべての動画が YouTube で**公開**（限定公開・非公開・削除済みは不可。著作権法施行令7条の4第1項1号の受信制限への対応）で、埋め込みが許可されている。YouTube の情報は7日より古ければ取り直す。
- 持ち主が利用停止を申請したチャンネル（`channel_opt_outs`）の動画を含まない。

公開中の講座に条件を満たさない動画を追加しようとすると、拒否する（tRPC `memberships.addVideo(s)`、MCP `add_video_to_course`）。

## 公開講座の AI 回答（#2177）
- 公開ページからの質問は、共有リンクと同じ匿名の経路で処理する（質問者の欄は空で保存、閲覧者ごとの会話）。内部では `public:{slug}` というアクセストークンで講座を解決するため、共有リンクの slug と衝突しない。
- **講座の作成者の AI 回答枠は使わない**。費用は運営負担で、回答の費用記録（answer cost ledger）には `quota_source = 'public'` が入る（費用の集計に使う）。
- 上限（すべて24時間のスライディング・ウィンドウ。`THROTTLE_RATES`）:

| スコープ | 対象 | 上限 |
| --- | --- | --- |
| `chat_public_course_ip` | 未ログインの閲覧者（IP） | 10回/時 |
| `chat_public_course_user` | ログインした閲覧者 | 30回/時 |
| `chat_public_course_daily` | 講座ごと | 200回/日（`public_courses.daily_answer_cap` で上書き） |
| `chat_public_global_daily` | 全体 | `PUBLIC_COURSES_DAILY_ANSWER_LIMIT` |

- 緊急停止: `FEATURE_KILL_SWITCHES` に `public_chat` を入れると、公開講座の質問だけを止める（共有リンク・招待・本人のチャットは止めない）。
- 質問履歴: 公開講座からの質問も、共有リンクと同じく講座の作成者が履歴で読める（質問者は特定されない）。公開ページでその旨を表示する（#2178）。作成者に読ませない設計にするかは、計画書の未決事項 Q3。

## 公開ページ（#2178）
- `/c/{slug}`（英語は `/en/c/{slug}`）。Web Worker が API の読み取り専用の `GET /api/public/courses/{slug}` を、本番の Service Binding（`apps/web/wrangler.jsonc` の `env.production.services` の `API` → `videoq-api`）で取得し、title・description・canonical・hreflang・OGP・JSON-LD（`Course` と `VideoObject`）と、`#root` の中の静的な本文を入れて返す。その上で SPA が起動し、再生と質問ができる。大文字を含む URL は小文字に 301 する。
- 検索掲載: 本番で、かつ講座が `indexable`（`PUBLIC_COURSES_INDEXING=on` で条件を満たす講座）のときだけ `index, follow`。API に届かないとき（開発・プレビュー・障害）は `noindex` の SPA を返す。存在しない・非公開・停止中の講座は 404（`noindex`）。
- サイトマップ: `/sitemap-public-courses.xml`（`robots.txt` に記載）。`GET /api/public/sitemap` の、検索掲載できる講座だけを載せる。
- 公開ページに出すもの: 講座名と説明（作成者の文章）、動画のタイトル、埋め込み（`youtube-nocookie.com`）、YouTube へのリンク。**他人の動画を含む講座（`third_party`）では、YouTube の概要欄を API の段階で外す**（`getPublicCourseView`）。字幕・履歴・作成者の情報は返さない。
- 閲覧者への表示: 質問は保存され講座の作成者が読むことがあること、1日の回数の上限、YouTube 埋め込みによる情報の取得とプライバシーポリシーへのリンク。講座内 Q&A（共有 Q&A）は出さない。
- 埋め込みは `youtube-nocookie.com` に統一した（CSP の `frame-src` は移行のため `www.youtube.com` も残している）。

## チャンネルの持ち主の確認（#2176）
- 設定画面「YouTubeチャンネル」の「Googleでチャンネルを確認する」から、Google OAuth（スコープは `youtube.readonly` だけ、PKCE、オフラインアクセスなし）で、ログイン中のアカウントが持つチャンネル ID を取得し、`youtube_channel_verifications` に保存する。**アクセストークンは保存しない**（チャンネル一覧の取得に一度だけ使う）。
- すべての動画が確認済みチャンネルの動画である公開講座は `owner_verified` になり、公開ページで YouTube の概要欄を表示できる。確認の追加・解除のたびに、その人の公開中の講座の種類を計算し直す。
- 確認済みのチャンネルは、設定画面から「公開講座で使わせない」を選ぶと、すぐに利用停止になる（持ち主であることを OAuth で確認済みのため。#2179 の申請フォームは運営者の確認が必要）。
- 設定（Secrets Store）: `YOUTUBE_OAUTH_CLIENT_ID`、`YOUTUBE_OAUTH_CLIENT_SECRET`。本番は Cloudflare Secrets Store の `VIDEOQ_YOUTUBE_OAUTH_CLIENT_ID`・`VIDEOQ_YOUTUBE_OAUTH_CLIENT_SECRET` を参照する（`YOUTUBE_DATA_API_KEY` と同じ。`wrangler secret put` は Terraform 外の版を作り CD を止めるため使わない）。値の変更は `wrangler secrets-store secret update`。未設定なら確認の入口は出ない。Google Cloud（プロジェクト `videoq-504915`、クライアント「VideoQ YouTube channel verification」）で OAuth クライアントを作り、リダイレクト URI `https://videoq.jp/api/youtube-channels/callback` を登録する。`youtube.readonly` は機密性の高いスコープのため、**Google の OAuth アプリ審査が必要**（`docs/operations/public-courses-legal-checklist.md` の A6）。保存してよい期間は YouTube API Services の開発者ポリシーで確認する（A7）。

## 通報・削除・チャンネルの利用停止（#2179）
- 公開ページの「この講座について通報する（権利者の方はこちら）」から、種類（著作権・個人情報・その他）、内容、連絡先メールアドレス、権利者かどうかを受け付ける（`public_course_reports`）。未認証で送れるため、IP ごとに10回/時（`public_report_ip`）。連絡先は確認のためにだけ使い、講座の作成者には伝えない。
- 管理画面「公開講座の通報と利用停止」で対応する。
  - **公開を停止**: 講座を `suspended` にし、検索から外す（作成者は再公開できない）。
  - **作成者に照会した**: 情報流通プラットフォーム対処法3条2項2号の照会を、運営者がメールで送ったあとに押す。照会日から**7日後の期限**が表示される。期限までに作成者から反対がなければ「削除」する。
  - **削除（停止を維持）** / **問題なし（停止を解除）** / **却下（停止を解除）**: 解除は、その通報で停止した場合だけ行う（別の理由の停止は残る）。解除後に条件を満たさない講座は、日次の再確認で非公開になる。
- 作成者への照会メールの送信は、現在は運営者が手動で行う（システムからの自動送信は未実装）。
- 「YouTubeチャンネルの持ち主の方へ」から、チャンネル ID（`UC...`）または `youtube.com/channel/` の URL と連絡先で、利用停止を申請できる（`channel_opt_outs`、未確認）。**未確認の申請は効果を持たない**（誰でも送れるため）。運営者が持ち主を確認して「持ち主を確認済みにする」を押すと、そのチャンネルの動画を含む公開講座がすぐに非公開（`CHANNEL_OPTED_OUT`）になり、以後そのチャンネルの動画は公開講座に入れられない。YouTube の OAuth で持ち主を確認したアカウントは、設定画面からすぐに利用停止できる（#2176）。
- 公開ページに通報・問い合わせの窓口を常に表示するのは、著作権法施行規則4条の5第2号（問い合わせ先の明示）への対応。

## 日次の再確認
保守 cron（`RETENTION_CRON`）で、公開中の講座を最大200件確認し、条件を満たさなくなった講座を `owner_unpublished`（理由コード付き）にする。満たしている講座は、`tier` と `indexable` を更新する。結果は `scheduled_delivery_retention` ログの `publicCourses` に出る。

## 管理画面
ユーザーの編集ダイアログの「公開講座を公開できる」で、許可リストを変更する（すぐに保存される）。

## まだないもの（後続の issue）
- 自動で非公開にしたときの作成者へのメール通知（現在は、講座の「公開講座」ダイアログに理由を表示するだけ）。
- 規約・ポリシーの文面（#2180）。段階的な公開の手順は `docs/operations/public-courses-rollout.md`。
