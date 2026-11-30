# 削除成功と削除済みURLの確認

テスト／ハーネス `efc04677`、アプリ実装 `0bfcfe5b`。Chromeでローカルの合成講座42だけを操作。

確認ダイアログをキャンセルすると、管理ボタンへフォーカスが戻り、書き込みなし。再確認して削除すると、courses.delete は1回だけ実行され、英語の講座一覧の空状態へ遷移した。

削除済みURLの英語404表示と一覧リンク、一覧への遷移、ブラウザーBackで404へ戻る操作、再読み込み、日本語404表示を確認。認証確認中のまま画面が隠れる現象はこの操作列では起きなかった。

機械的検査はNode42件成功。追加ケースは日英×HTML/Flight×404/410の8条件。毎回セッション・講座を1回ずつ読み、ステータスとprivate/no-store、非公開診断／講座表示の除去、翻訳されたメッセージと一覧リンクを確認。状態変化後のライブHTTPも日英HTML/Flightすべて404で検証した。

## 再現

```sh
VIDEOQ_COURSE_DELETE=enabled VIDEOQ_BROWSER_LOG=/tmp/videoq-course-delete-requests.jsonl VIDEOQ_ORIGINAL_DIST=/absolute/path/to/original/apps/web/dist node artifacts/server-course-detail-2026-11-30/browser-chat/harness.mjs
```

表示されたRSC URLの `/en/videos/courses/42` を開く。合成Cookie `better-auth.session_token=member` を使う。削除はメモリー内だけで、再起動すると元に戻る。ハーネス内のSPA側にも同じ状態が適用される。ローカル専用でデプロイしない。

**範囲**: 実バックエンドの削除、削除応答と認証再確認が同時に完了する競合、実際のBFCache、所有者変更／遅延応答を全面的に証明したものではない。残る重いルートのJS目標も未達。アプリのソース変更はない。
