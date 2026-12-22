# 送信・履歴タブ・ブラウザー Back の比較

現在のソース `ebf83d3e`（実装 `0bfcfe5b`）と旧 SPA `f6b9bb3e` を、ローカルの合成 API で比較。

- 同じ質問を Enter で送り、各画面1回だけ送信。course_id と resume フラグも一致。
- 数式・表・検索履歴・引用・評価を含む回答が表示された。
- RSC の引用から native video の再生を確認。
- 空の講座質問履歴へ切り替え、チャットへ戻ると回答が残る。
- 一覧へ移動してブラウザー Back すると、両方とも保存済み会話 API を読み直して表示。入力操作は不要。

1829×928 の回答表示・復元表示で、RGB差分は動画の描画／読み込み領域に限定され、チャットと周囲の UI は一致。

**制限**: API は送信内容を永続化しない。復元する質問は固定データであり、実バックエンドでの永続化を証明しない。空でない履歴・CSV・実際のBFCache・日本語／モバイル送信などは未検証。全面受け入れ完了とはしない。

## ローカル再現

現行アプリをビルドし、旧SPAの比較ビルドを用意したうえで、リポジトリルートから:

```sh
VIDEOQ_ORIGINAL_DIST=/absolute/path/to/original/apps/web/dist node artifacts/server-course-detail-2026-11-30/browser-chat/harness.mjs
```

表示される2つの loopback URL の `/en/videos/courses/42` で比較。合成認証Cookie `better-auth.session_token=member` を使う。ログは `/tmp/videoq-history-browser-requests.jsonl` へ追記する。既存ログとの混在に注意。このハーネスはローカル検証専用で、デプロイしない。

履歴ありを再現する場合は `VIDEOQ_HISTORY=populated`、別のログに分ける場合は `VIDEOQ_BROWSER_LOG=/absolute/path/to/requests.jsonl` を指定する。既定の履歴は空のまま。履歴ありの検証範囲と制限は `../browser-populated-history/` を参照。

削除成功／削除済みURLを再現する場合は `VIDEOQ_COURSE_DELETE=enabled` を指定する。合成講座42のメモリー内状態だけを変更し、再起動で元に戻る。検証範囲は `../browser-delete/` を参照。
