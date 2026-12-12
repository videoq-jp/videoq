# Worker内部API秘密値のローテーション

`WORKER_INTERNAL_API_SECRET` は、AWS Lambda Worker（`apps/worker`）がCloudflare Worker
`videoq-api` の `/internal/worker/*` へ送るHMAC署名の共有鍵です。
APIは任意の `WORKER_INTERNAL_API_SECRET_PREVIOUS` も受け付け、現行鍵または旧鍵のどちらかで
署名が一致すれば認証します（鍵ごとにHMAC verifyで比較し、32バイト未満の鍵は無視）。
これにより、APIとLambdaの切替が同時でなくても停止せずに鍵を入れ替えられます。

Lambdaは `APP_PARAM_NAME`（本番は `/videoq/prod/app`）のJSONをコールドスタート時に一度だけ読み込み、
`WORKER_INTERNAL_API_SECRET` で署名します。稼働中の実行環境は旧値を持ち続けます。

`WORKER_INTERNAL_API_SECRET_PREVIOUS` 未設定時の動作は従来と同じです。
オンプレ（Nodeランタイム、Helm）はこの署名付きAPIを使わず、両変数とも読み込みません。

## 手順

秘密値は端末履歴やログへ出さないでください。新しい値は32バイト以上のランダム値にします。

1. **旧値をPREVIOUSへ入れる**: 現在の値と同じものを `videoq-api` の
   `WORKER_INTERNAL_API_SECRET_PREVIOUS` に設定する
   （`wrangler secret put WORKER_INTERNAL_API_SECRET_PREVIOUS --env production`）。
2. **APIの現行値を新値へ変える**: `wrangler secret put WORKER_INTERNAL_API_SECRET --env production`。
   この時点でAPIは新旧どちらの署名も受け付ける。
3. **SSMを更新しLambdaをコールドスタートさせる**: `/videoq/prod/app` のJSONの
   `WORKER_INTERNAL_API_SECRET` だけを新値にし、他のフィールドは保持する。
   その後、Workerの各Lambda関数（`videoq-worker-prod`、`videoq-worker-search-prod`、
   `videoq-worker-account-prod`）の設定を更新（例: 無害な環境変数の追加・変更）して新しい実行環境を強制する。
4. **実行中の呼び出しの終了を待つ**: 旧実行環境で走っている呼び出しは旧鍵で署名し続ける。
   各関数のタイムアウト以上待ち、APIへの内部リクエストで401が増えていないこと、
   新しい実行環境で処理が成功していることを確認する。
5. **PREVIOUSを削除する**: `wrangler secret delete WORKER_INTERNAL_API_SECRET_PREVIOUS --env production`。
   以後は旧鍵の署名を拒否する。

途中で問題があれば、PREVIOUSを残したままSSMを旧値に戻せば、両方の鍵が受け付けられる状態に戻れます。

## カットオーバースクリプトとの関係

`.github/scripts/cutover-backend-handoff.cjs`、`cutover-d1-alias-reconcile.cjs`、
`cutover-internal-auth.cjs` は `WORKER_INTERNAL_API_SECRET` という名前の `secret_text` が
ちょうど1つであることを要求します。`WORKER_INTERNAL_API_SECRET_PREVIOUS` は別名のため、
その検査を崩さず、他のバインディングと同様に継承されます。ただし、ローテーション中に
カットオーバーを実行するとバインディング一覧のハッシュが変わるため、ローテーションと
カットオーバーは同時に行わないでください。
