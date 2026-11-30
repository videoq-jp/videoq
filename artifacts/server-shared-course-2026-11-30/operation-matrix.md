# 共有コースの主要操作・証拠matrix

2026-11-30、base a3c7f976（JA mobile追記）。限定=その記載範囲の合成実ブラウザー証拠あり、未=未確認。古い証拠の全項目を最新headへ自動的に昇格しない。端末はdesktopまたはviewport emulationであり実機網羅ではない。全体受入は未完了。

| 操作 | JA PC | EN PC | JA mobile | EN mobile | 固定証拠/範囲 |
| --- | --- | --- | --- | --- | --- |
| 元SPAとの初期主要配置比較 | 未 | 限定 | 限定 | 未 | [browser-comparison](browser-comparison/README.md),1abe6f67。全画素一致でない |
| AI質問/回答・数式/表/引用 | 未 | 限定 | 未 | 未 | 同上。EN回答領域画素差0、引用0.1秒再生 |
| チャット入力時動画折畳/タブ往復下書き/動画再表示 | 未 | 未 | 限定 | 未 | 同上390x844。物理タッチでない |
| QAフォーム/Overview往復の下書き保持 | 未 | 限定 | 限定・今回追加 | 限定 | EN PC同上。EN mobile [browser-mobile-qa](browser-mobile-qa/README.md)/JA mobile [browser-ja-mobile-qa](browser-ja-mobile-qa/README.md),8b38f328 build、390x844、Cancelまで/write0。JAは最終キーボードflow、viewport変化を伴う中断試行は合格から除外 |
| QA質問/回答投稿 | 未 | 限定 | 未 | 未 | [browser-qa-write](browser-qa-write/README.md),af8b5201。ask1/reply4、合成永続化のみ |
| QA保存応答待ちowner切替/同owner再認可 | 未 | 限定 | 未 | 未 | 同上。単なる見出しclickケースは再認可証明から除外 |
| QA responsive下書き/Cancel/遅いread・write | 限定・今回追加 | 未 | 限定・今回追加 | 未 | [第二段階](qa-presentation-stage2/browser/README.md),source9e7a231b。JA390→1280→390、write1/read1の応答保留。元SPAの問題は未変更、quality独立未完了 |
| QA編集/削除/投票/失敗再試行 | 未 | 未 | 未 | 未 | fixture未対応、全操作未完了 |
| チャット/QA下書きowner A-B-A | 未 | 限定 | 未 | 未 | [browser-owner](browser-owner/README.md),3779e242。合成Cookie/storage |
| 送信待ちowner切替/stream途中owner切替 | 未 | 限定 | 未 | 未 | [pending](browser-pending-owner/README.md),909d760d / [stream](browser-stream-owner/README.md),2a02a896。旧要求abort経路 |
| 表示中失効→video/input DOM0 | 限定 | 限定 | 未 | 未 | [revocation](browser-revocation/README.md),93baefdd。明示session-check通知、通常click証明でない |
| 実BFCache許可維持/失効 | 未 | 限定 | 未 | 未 | [BFCache](browser-bfcache/README.md),4df00195。persisted両true。owner変更はcoldで未成立 |
| 生存要求への旧nonce本文配送拒否/Retry復帰 | 未 | 限定 | 未 | 未 | [replayed Flight](browser-replayed-flight/README.md),8b38f328。元要求Aの遅延生存ではない |
| 元要求自体の未中止遅延配送/実BFCache中owner切替 | 未 | 未 | 未 | 未 | 既存限定結果から拡張しない |
| 複数動画選択/一覧/通常動画操作全般 | 未 | 未 | 未 | 未 | nonce実験の動画選択はあるが主要操作全体未受入 |
| CSV保存完了 | 未 | 未 | 未 | 未 | 前段request証拠のみ。既存拒否を迂回しない |

## 残件のリスク順

1. 所有者/共有権限：実BFCache中owner変更、元要求そのものの未中止遅延配送。古い非公開状態を戻さないことを、既存のabort/別生存要求replayと分けて確認する。
2. 書込み整合：QA編集/削除/投票/失敗・再試行とowner切替。現在のfixtureはask/replyまでで、この受入を代替しない。
3. UI/下書き保持：[resize比較](browser-resize-qa/README.md)で元SPA/RSCともform消失を再現後、RSCのみpersistent controllerへ修正（第一段階53acdf8c、第二段階source9e7a231b）。[実UI限定結果](qa-presentation-stage2/browser/README.md)でJA390→1280→390の保持/Cancel、送信中と遅い成功、遅いsame-owner空一覧、owner A-B-Aでdraft破棄、失効DOM0を確認。quality独立、送信中owner切替との組合せ/遅い旧owner非空payload、course/locale実UI切替は未確認。元SPAの挙動変更・全端末の他主要操作・実機操作・全画面の旧SPA比較は残る。
4. 目的の実測：一般性能の転送/CPU・操作後追加JSは未受入。DOM除去対照を昇格せず、現在の環境での反復測定は終了。
5. CSV保存完了：既存拒否を迂回しない。要求だけの証拠を保存完了へ昇格しない。

c3abbbd6のCI dialog不在は原因未確定。単独/関連/全体/同SHA再実行の成功を保持し、a3c7f976は初回CI成功。新しい検証を際限なく増やさず、このJA flow固定で区切る。動画詳細/設定・管理等のServer移行と配信先最終受入は、この共有画面matrix外の親Issue残件。

性能：固定production群の一般受入は失敗/未完了、[browser-performance](browser-performance/README.md)のDOM除去初期3回は診断対照のみ。同環境の反復測定は終了。所有性能PID79310と診断PID90346はcommand/cwd確認後停止。他担当process/build/cacheは操作していない。
