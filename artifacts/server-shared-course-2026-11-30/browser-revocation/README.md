# 表示中の共有失効と実Flightの確認

ローカル合成APIと、今回buildの実RSC rendererをEgo Browserで使用。EN `/en/share/admission-browser`、JA `/share/admission-browser-ja` の順に、最初に講座名・video 1個・input 1個を表示した。optional `VIDEOQ_SHARED_CONTROL` のローカルJSONを更新し、そのslugへの `courses.shared` が404を返すようにした。`window.dispatchEvent(new Event('videoq:session-check'))` でアプリの認証再確認プロトコルを明示的に通知した。

両方で元の共有エラー表示とホームへ戻るボタンへ切り替わり、video/inputのDOM数は0。文書HTMLに `private revoked fixture diagnostic` は含まれなかった。EN本文は `Failed to load the shared course / Back to home`、JA結果は `ja-result.json`。スクリーンショットと共有APIの認可ログを保存した。送信やQA書込みは実行していない。

Egoのclickが直前にdocument.visibilitychange hidden=true/falseを3回生じ、アプリが再確認中になって操作をdisabledと報告した。原因をwindowイベント観測で確認したため、同じclickを繰り返す代わりに上記の明示的な通知でServer再確認とDOM破棄を検証した。この結果を通常の物理クリック、別タブの実認証通知、実BFCache、遅い旧Flight、実バックエンドの失効の証明には使わない。観測した非表示イベントは各回true→falseで、document.hasFocus()はtrueだった。

再現: `VIDEOQ_SHARED_CONTROL=/absolute/control.json VIDEOQ_ORIGINAL_DIST=/absolute/original/dist VIDEOQ_BROWSER_LOG=/absolute/requests.jsonl node artifacts/server-course-detail-2026-11-30/browser-chat/harness.mjs`。初期controlは `{"revokedSlugs":[]}`、表示後に対象slugを配列へ追加する。loopbackのみのfixtureであり、本番コード／認可設定には変更しない。
