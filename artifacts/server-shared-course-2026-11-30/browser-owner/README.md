# 共有チャット・QAの別タブ所有者切替

アプリ実装93baefddのbuild、後続fixture d5972c04を基にChromeの実UIで確認。Egoは入力クリック直前にdocument.hiddenのtrue/falseを繰り返し、アプリが再認可待ちになることを前段で観測済みのため、今回の入力操作はChrome CUAへ切り替えた。

同じloopbackホストの2タブを使用した。`/__fixture/identity` のフォームをクリックすると、既知の合成member/admin/visitorのHttpOnly Cookieを設定し、Better Authの既存形式の `better-auth.message` をlocalStorageへ書く。共有ページは別タブの実storageイベントを受け、Cookieセッションと共有アクセスを再確認する。今回はテスト側でsharedページのイベントをdispatchしていない。fixtureのadminは合成IDで、実アカウントの認証情報／アクセス権ではない。

## 確認した操作

1. memberで `/en/share/owner-browser` を開き、チャットへ `Member private draft` を入力。未送信でadminへ切替。挨拶と空入力になった。
2. adminで `Admin private draft` を入力。memberへ戻しても両方の下書きは復活せず、空入力とSend無効を確認。`returned-member-empty-chat.png` に保存。
3. memberで `Member after owner roundtrip` をEnter送信。元のMarkdown／数式／表／引用／評価を含む合成回答を表示。ログのstreamはこの質問1回だけで、古い下書きの送信は0。URLには `share_slug=owner-browser`、bodyにはcourse_id=42がある。
4. adminへ切替。memberの質問・回答は消えて挨拶と空入力になった。
5. adminのQ&Aで質問フォームを開き、title=`Admin QA private draft`、details=`Admin QA private details` を入力。visitorへ切り替えるとフォームが閉じた。visitorで再度開いたtitle/detailsは空、Post questionは無効。
6. adminへ戻るとフォームは閉じており、再び開いてもtitle/detailsは空、Post questionは無効。`final-admin-qa-ax.txt` とスクリーンショットに保存。フォームは画面下部にあるため、スクリーンショットだけでは全フィールドを網羅せずAX記録と併用する。

`requests.jsonl` のowner変更は member→admin→member→admin→visitor→admin。Cookieセッション読み取りも3主体を観測。QAはshareSlug/courseId付きlistだけで書込みは実行していない。

## 再現と制限

通常のbrowser-chat/harness.mjsをbuild後に起動し、同じRSC originのidentityと共有画面を2タブで開く。フォームボタンだけで合成ユーザーを切替できる。fixtureはloopback専用、本番コードに追加しない。構文は `node --check` で確認した。

これは英語PC／合成APIの下書き・既存回答破棄と1回送信の検証。実ログイン基盤、実バックエンドの認可／会話永続化、送信待ち／ストリーム中の所有者切替、QA書込み、日英モバイルの全操作、実BFCacheの受け入れは別途必要。ブラウザーに保存されたこのfixtureホストの最終ownerはadmin。実サービスのCookieには触れていない。本番コード変更なしのため全体テストの新規再実行は行わず、既存実装の成功記録と区別する。
