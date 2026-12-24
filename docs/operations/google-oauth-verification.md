# Google の OAuth アプリ審査の申請書類（下書き、#2176・#2196 の A6）

**この文書は申請前の下書きです。** 申請はまだしていません。Google Cloud Console の設定も変えていません。Console での操作と申請は運営者が行います。結論（審査が要る見込みであること、本番に公開してから申請すること）は `public-courses-legal-checklist.md` の A6 のとおりで、この文書は変えません。

## 1. 確認した要件（2026-12-24 に確認）

| 項目 | 要件の要点 | 出典 |
| --- | --- | --- |
| 機密スコープの審査 | スコープは必要な最小限にとどめる。将来の機能のためには求めない。スコープごとに、なぜ必要か、狭いスコープでは何が成り立たないかを詳しく書く。より狭いスコープを指示されることがある | https://support.google.com/cloud/answer/13464321 、https://support.google.com/cloud/answer/13461325 |
| ブランドの審査と期間の目安 | ブランドの審査は2〜3営業日、機密スコープの審査は10営業日が目安で、保証はない。却下されると、そのスコープは使えなくなる。再申請ではすべての資料を出し直す | https://support.google.com/cloud/answer/13463817 （FAQ） |
| ホームページ | 自分が所有し確認したドメイン上に置く。アプリを正しく表し、機能を説明する。ログインの画面だけのページは不可。同意の画面と同じプライバシーポリシーへのリンクを置く | https://support.google.com/cloud/answer/13464321 |
| プライバシーポリシー | ホームページと同じドメインに置き、ホームページと同意の画面からリンクする。Google のユーザーデータへのアクセス、利用、保存、共有を開示する。開示は個別に書くのが望ましい | https://support.google.com/cloud/answer/13464321 、https://support.google.com/cloud/answer/13463817 |
| ドメインの確認 | 同意の画面の「承認済みドメイン」はすべて Search Console で確認する。確認するのは、プロジェクトのオーナーか編集者で、かつそのプロパティの確認済みのオーナーであるアカウント | https://support.google.com/cloud/answer/13464321 、https://support.google.com/cloud/answer/7454865 |
| デモ動画 | 同意を含む一連の流れを見せる。申請するアプリと同じ名前とブランドを使う。同意の画面全体と、求めるスコープをそのまま見せる。画面の表示は英語にする（左下で切り替える）。スコープを使う機能を見せる | https://support.google.com/cloud/answer/13464321 |
| Limited Use | ユーザーに見える機能の提供と改善にだけ使う。転送は列挙された場合だけ。人が読むことを制限する。広告と与信には使わない。基盤モデルの学習には使わない。開示の文の例が FAQ にある（決まった文言は求められていない） | https://developers.google.com/terms/api-services-user-data-policy （最終更新 2024-02-15）、https://support.google.com/cloud/answer/13463817 |
| 審査前の制限 | 同意の前に「未確認のアプリ」の警告の画面が出る。新規の利用者は、プロジェクトの存続期間を通じて合わせて100人まで（リセット不可）。上限に達すると、Google でのログインが止められることがある。コードと同意の画面とでスコープが違っても警告が出る | https://support.google.com/cloud/answer/7454865 、https://support.google.com/cloud/answer/13463817 |
| スコープの分類 | `youtube.readonly` は制限付きスコープの一覧にない。スコープの一覧には「View your YouTube account」とあるが、機密かどうかの表示は公開ページにない | https://support.google.com/cloud/answer/13464325 、https://developers.google.com/identity/protocols/oauth2/scopes |

- 公式のページで見つからなかったもの: デモ動画のアドレスバーに client ID を映すこと、YouTube に限定公開で上げること。どちらも要件のページにはなく、「デモ動画へのリンク」とだけある。A6 の記録（2026-12-20）にはこの2点を書いたが、要件ではなく、慣行として行う。
- 日付の表示があるのはユーザーデータのポリシーだけで、ほかのページには更新日の表示がない。

## 2. 申請の時期と前提

- **申請は、本番で所有の確認の入口を出す2〜3週間前に始める**（期間の目安から）。今は `YOUTUBE_OAUTH_CLIENT_ID` と `YOUTUBE_OAUTH_CLIENT_SECRET` が未設定なら入口は出ず、公開講座も段階を上げていない。
- **プライバシーポリシーの前提はすでに満たしている。** 5-2「YouTube チャンネルの確認と Google から受け取る情報」は、今の main（本番）の ja と en に入っている（`apps/web/src/i18n/locales/{ja,en}/translation.json` の `legal.privacy.sections.googleData`）。Limited Use に従うという文もある。#2194 の版でも同じ文が残っている。ゴールの前提では「#2194 がマージされてから」としていたが、Google の審査に要る記載はそれを待たずにある。ただし、#2194 は公開講座そのものの規約（第8条）を加えるものなので、**申請は 2027-02-08 に #2194 をマージした後とする**。審査で見られる機能（公開講座）の規約が、公開されているほうが説明に矛盾がないため。
- 申請の前に、運営者が本番のプライバシーポリシーのページ（https://videoq.jp/privacy と https://videoq.jp/en/privacy ）で 5-2 が表示されることを確かめる。

## 3. スコープを使う理由（英文の案）

> VideoQ requests only `https://www.googleapis.com/auth/youtube.readonly`. A creator signed in to VideoQ uses "Verify a channel with Google" in Settings to prove that they own a YouTube channel. VideoQ calls `channels.list` with `part=id` and `mine=true` once, receives the IDs of the channels the Google account owns, and discards the access token immediately. No refresh token is requested (no offline access), and the token is never stored.
>
> The verified channel ID is used only to decide how a public course made of that channel's videos is shown, and to honor requests that a channel's videos be kept out of public courses. The verification record (channel ID and time) is deleted 30 days after verification, or when the user removes it or deletes their account.
>
> A narrower scope is not available: `channels.list` with `mine=true` requires an OAuth token with a YouTube scope, and `youtube.readonly` is the narrowest one that returns the user's own channel IDs. Non-OAuth methods (an API key, or the user typing a channel URL) cannot prove that the user owns the channel. We do not read videos, playlists, comments, subscriptions or analytics, and we do not upload or change anything.

- 「`youtube.readonly` より狭いスコープがない」ことは、運営者が Console の Data Access の画面と YouTube Data API のドキュメント（`channels.list` の認可）で申請前に確かめる（4. 未確認）。

## 4. デモ動画の台本

画面は英語の表示で録る（VideoQ は `/en` で英語にし、Google の画面は左下で English を選ぶ）。テスト用の Google アカウントと、そのアカウントが持つテスト用のチャンネルを使う。実在の利用者の情報は映さない。

1. ブラウザで https://videoq.jp/en を開き、アプリの名前とロゴ、機能の説明、フッターのプライバシーポリシーと利用規約へのリンクを映す。
2. テスト用のアカウントで VideoQ にログインし、Settings の「YouTube channels」の節を開く。
3. 「Verify a channel with Google」を押す。Google の画面に移ったら、アドレスバーを拡大して、`accounts.google.com/o/oauth2/v2/auth` の `client_id`、`scope=https://www.googleapis.com/auth/youtube.readonly`、`redirect_uri=https://videoq.jp/api/youtube-channels/callback` を映す（client ID の値は動画にだけ映し、この文書には書かない）。
4. アカウントを選び、同意の画面全体を映す。アプリ名、プライバシーポリシーと利用規約へのリンク、「View your YouTube account」の1件だけであることを見せてから、許可する。
5. VideoQ の Settings に戻り、確認したチャンネルが一覧に出ることを映す。ナレーションか字幕で「the token was used once to read the channel ID and was discarded」と説明する。
6. そのチャンネルの動画だけで作った講座で、公開講座の表示が変わる箇所を映す（スコープで得た情報を使う機能）。**公開講座が本番で有効になる前は撮れない**ので、撮る時期は 2. のとおり。
7. Settings で確認を解除し、一覧から消えることを映す。Google の設定（https://myaccount.google.com/permissions ）でアクセスを取り消せることも映す。
8. 動画は YouTube に限定公開で上げ、そのリンクを申請に書く。

## 5. URL と要件の確認表

| 項目 | 値 | 要件と合っているか | 確かめ方 |
| --- | --- | --- | --- |
| ホームページ | https://videoq.jp/ | 合う。ログインの画面だけではなく、機能の説明がある。フッターに `/privacy` と `/terms` へのリンクがある（2026-12-24 に取得した HTML で確認） | 申請の日に再確認する |
| プライバシーポリシー | https://videoq.jp/privacy （英語は https://videoq.jp/en/privacy ） | 合う。同じドメインで、5-2 に取得する情報、使い方、保存期間、取り消し方、Limited Use の文がある | 同意の画面に登録する URL がホームページのリンクと同じであること |
| 利用規約 | https://videoq.jp/terms （英語は https://videoq.jp/en/terms ） | 合う | 同上 |
| 承認済みドメイン | `videoq.jp` | Search Console での確認が要る（4. 未確認） | 運営者が Search Console で確かめる |
| リダイレクト URI | `https://videoq.jp/api/youtube-channels/callback` | コードから確認（`apps/api/src/features/youtube-channels/oauth.ts` の `youtubeCallbackUri`。本番のオリジンに `/api/youtube-channels/callback` を付ける） | OAuth クライアントに登録されているかは未確認 |
| スコープ | `https://www.googleapis.com/auth/youtube.readonly` だけ | コードから確認（同ファイルの `YOUTUBE_READONLY_SCOPE`）。`prompt=select_account consent`、PKCE（`codeVerifier`）、`access_type=offline` なし | 同意の画面の Data Access に、これだけを登録する |
| API の呼び出し | `GET https://www.googleapis.com/youtube/v3/channels?part=id&mine=true&maxResults=50` を1回 | コードから確認（`verifiedChannelIds`）。トークンは保存しない | — |

## 6. Limited Use の宣言

- 今のプライバシーポリシー（main、#2194 の版とも）の 5-2 に、FAQ の例と同じ趣旨の文がある。英語は「VideoQ's use and transfer to any other app of information received from Google APIs will adhere to Google API Services User Data Policy (…), including the Limited Use requirements.」、日本語も同じ内容。**#2194 の文面に足りないところは見つからず、文面の変更は要らない。**
- 実装との照合:
  - ユーザーに見える機能だけに使う: チャンネル ID は公開講座の表示の判定と、使わせない申し出の扱いにだけ使う。
  - 転送しない: チャンネル ID を外部に送る処理はない。
  - 人が読むこと: 運営者が問い合わせや削除の依頼に応じて確認の記録を見ることはある。ポリシーが認める範囲（利用者の同意、セキュリティ、法令、運営に必要な場合）として扱う。
  - 広告、与信、モデルの学習には使わない。
- 申請のフォームに Limited Use の確認の欄があれば、運営者がこの節を見て同意する。

## 7. 申請の手順（Console の操作は運営者）

1. Search Console で `videoq.jp` の所有を確かめる。確認には、Cloud プロジェクトのオーナーか編集者であるアカウントを使う。
2. Cloud Console の Google Auth Platform で、ブランド（アプリ名 VideoQ、ロゴ、サポートのメール、ホームページ、プライバシーポリシー、利用規約、承認済みドメイン `videoq.jp`）を、5. の値で確かめる。
3. Data Access に `youtube.readonly` だけがあることを確かめ、機密か制限付きかの表示を記録する（4. 未確認）。
4. OAuth クライアントのリダイレクト URI に `https://videoq.jp/api/youtube-channels/callback` があることを確かめる。
5. 4. の台本でデモ動画を録り、YouTube に限定公開で上げる。
6. 公開の状態を「本番」にし、審査を申請する。理由の欄に 3. の英文を、動画の欄に 5. のリンクを入れる。
7. Google からの問い合わせには、登録したメールで返事をする。結果は日付とともに A6 の行に記録する。

## 8. 審査が終わるまでの影響

- 同意の前に「Google hasn't verified this app」の警告の画面が出る。利用者は「Advanced」から進む必要があり、確認をやめる人が出る見込み。
- 新規の利用者は、プロジェクトの存続期間を通じて100人まで。リセットはできない。所有の確認は公開講座を作る人だけが使うので、段階1の規模では超えない見込みだが、テストで使ったアカウントも数に入る。
- 上限に近づいたら、確認の入口を止める（`YOUTUBE_OAUTH_CLIENT_ID` を外すと入口が出なくなる）。
- 審査が却下されると、スコープは使えなくなる。そのときは入口を止め、指摘を直して出し直す。

## 9. 未確認（Console や Search Console を見ないと決まらないこと）

- `youtube.readonly` が機密（sensitive）に当たるか。公開ページには表示がない。Data Access の画面の表示で確定させる。
- `youtube.readonly` より狭いスコープで `channels.list` の `mine=true` が使えないか。
- `videoq.jp` が Search Console で確認済みか。確認したアカウントがプロジェクトのオーナーか編集者か。
- `YOUTUBE_OAUTH_CLIENT_ID` のクライアントがどの Cloud プロジェクトにあるか。**Classroom の連携（`CLASSROOM_CLIENT_ID`、スコープ `classroom.addons.*`）や Google ログイン（`GOOGLE_CLIENT_ID`）と同じプロジェクトなら、同意の画面と審査は共通になる。** そのときは、それらのスコープの審査の状態と、100人の上限が共通であることもあわせて確かめる。
- リダイレクト URI がクライアントに登録済みか。
- ブランドの審査がすでに済んでいるか（Google ログインのために済ませている可能性がある）。
