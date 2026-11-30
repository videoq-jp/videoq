# 共有コースの主要操作・証拠matrix

2026-11-30、base c3abbbd6。限定=その記載範囲の合成実ブラウザー証拠あり、未=未確認。古い証拠の全項目を最新headへ自動的に昇格しない。端末はdesktopまたはviewport emulationであり実機網羅ではない。全体受入は未完了。

| 操作 | JA PC | EN PC | JA mobile | EN mobile | 固定証拠/範囲 |
| --- | --- | --- | --- | --- | --- |
| 元SPAとの初期主要配置比較 | 未 | 限定 | 限定 | 未 | [browser-comparison](browser-comparison/README.md),1abe6f67。全画素一致でない |
| AI質問/回答・数式/表/引用 | 未 | 限定 | 未 | 未 | 同上。EN回答領域画素差0、引用0.1秒再生 |
| チャット入力時動画折畳/タブ往復下書き/動画再表示 | 未 | 未 | 限定 | 未 | 同上390x844。物理タッチでない |
| QAフォーム/Overview往復の下書き保持 | 未 | 限定 | 未 | 限定・今回追加 | EN PC同上。EN mobile [browser-mobile-qa](browser-mobile-qa/README.md),8b38f328 build、390x844、Cancelまで/write0 |
| QA質問/回答投稿 | 未 | 限定 | 未 | 未 | [browser-qa-write](browser-qa-write/README.md),af8b5201。ask1/reply4、合成永続化のみ |
| QA保存応答待ちowner切替/同owner再認可 | 未 | 限定 | 未 | 未 | 同上。単なる見出しclickケースは再認可証明から除外 |
| QA編集/削除/投票/失敗再試行 | 未 | 未 | 未 | 未 | fixture未対応、全操作未完了 |
| チャット/QA下書きowner A-B-A | 未 | 限定 | 未 | 未 | [browser-owner](browser-owner/README.md),3779e242。合成Cookie/storage |
| 送信待ちowner切替/stream途中owner切替 | 未 | 限定 | 未 | 未 | [pending](browser-pending-owner/README.md),909d760d / [stream](browser-stream-owner/README.md),2a02a896。旧要求abort経路 |
| 表示中失効→video/input DOM0 | 限定 | 限定 | 未 | 未 | [revocation](browser-revocation/README.md),93baefdd。明示session-check通知、通常click証明でない |
| 実BFCache許可維持/失効 | 未 | 限定 | 未 | 未 | [BFCache](browser-bfcache/README.md),4df00195。persisted両true。owner変更はcoldで未成立 |
| 生存要求への旧nonce本文配送拒否/Retry復帰 | 未 | 限定 | 未 | 未 | [replayed Flight](browser-replayed-flight/README.md),8b38f328。元要求Aの遅延生存ではない |
| 元要求自体の未中止遅延配送/実BFCache中owner切替 | 未 | 未 | 未 | 未 | 既存限定結果から拡張しない |
| 複数動画選択/一覧/通常動画操作全般 | 未 | 未 | 未 | 未 | nonce実験の動画選択はあるが主要操作全体未受入 |
| CSV保存完了 | 未 | 未 | 未 | 未 | 前段request証拠のみ。既存拒否を迂回しない |

次の最小未確認候補はJA mobileの同じQAフォーム往復（書込みなし）、またはEN PCのQA編集等。ただし今回は新flow追加は行わず、最新CI失敗の調査を優先する。

性能：固定production群の一般受入は失敗/未完了、[browser-performance](browser-performance/README.md)のDOM除去初期3回は診断対照のみ。同環境の反復測定は終了。所有性能PID79310と診断PID90346はcommand/cwd確認後停止。他担当process/build/cacheは操作していない。
