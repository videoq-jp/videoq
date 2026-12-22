# 履歴ありの表示とCSV取得を比較

実装 `0bfcfe5b`、比較開始時のHEAD `ecd645ad`。旧SPA `f6b9bb3e` と同一のローカル合成APIを使い、英語デスクトップ1440×1000／モバイル390×844で比較。

通常ユーザーと共有リンク経由の2件の質問・回答を用意。質問者名／合成メール・共有リンクのラベル・数式・表・引用・評価表示が一致した。画像のRGB差分は動画内の読み込み／再生表示のみ。モバイルでdocumentの横はみ出しなし。

RSCのCSVボタンから1回取得リクエストが送信された。検証用HTTP応答のContent-Type、ファイル名、2行の本文も別途確認した。ただしダウンロードイベントの検出はタイムアウトし、Chromeのダウンロード一覧へのアクセスはブラウザーのURLセキュリティポリシーで拒否された。回避は行わず、**実ファイル保存の確認は未完了**とする。HTTP応答確認をダウンロード完了の証明として扱わない。

## 再現

前回のハーネスにオプションを追加。既定の空履歴は維持する。

```sh
VIDEOQ_HISTORY=populated VIDEOQ_BROWSER_LOG=/tmp/videoq-populated-history-requests.jsonl VIDEOQ_ORIGINAL_DIST=/absolute/path/to/original/apps/web/dist node artifacts/server-course-detail-2026-11-30/browser-chat/harness.mjs
```

表示された両URLの `/en/videos/courses/42` で履歴タブを開く。合成Cookie `better-auth.session_token=member` を使う。既存ログへの追記に注意。ローカル専用でデプロイしない。

日本語の履歴あり表示、BFCache、所有者変更／遅延応答／削除後404などの受け入れと、残る重いルートの移行を継続する。アプリのソース変更はない。
