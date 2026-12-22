# 固定lockfileの性能比較（一般性能の受入未完了）

baseline f6b9bb3eとcandidate8b38f328を別snapshotへgit archiveし、各npm ci/build成功、lockfile SHA不変。視覚比較用SPAや既存node_modulesは使っていない。provenance.jsonへSHA/lock/build fingerprint/環境を保存。

同一の通常Chrome/Ego、1440x1000、CPU4x、150ms/200000Bps、cache disabled、両identity encoding。clone scriptなし。同じ合成API/質問/SSE回答。各3試行、baseline1/candidate1/baseline2/candidate2/baseline3/candidate3の順。初期表示/操作直前/回答後のJSONを保存し、同じEgo roundの中でCDP計測を維持してfill/Enter/回答完了まで実行。操作直前までの自動route discoveryも初期分へ含める。

**候補1と3でReact hydration error418を検出したためsummarize.mjsは集計を拒否する。比較合格/性能改善は主張しない。** baseline3件はエラー0、candidate2は0。全試行で合成回答/数式/引用は表示されたが、hydration再生成を含む結果を正常群へ読み替えない。元の失敗データを保持する。

diagnostic-vsc-*.jsonは後続の原因調査で、同じ条件の候補初期表示のみ。vsc-controller挿入を観測したが、エラー時の不在だけでは原因を判定しなかった。development-diagnostic/console-{1,2}.jsonでは別snapshotのRSCビルドを診断用developmentへ変更し、2回ともReactのHTML差分が期待するSuspenseに対する`vsc-controller class="vsc-controller"`挿入を指した。Video Speed Controller拡張によるhydration前のDOM書換えが、この診断で再現した失敗原因。診断ビルドは性能群に混ぜない。CSPのunsafe-eval警告も保存し、CSPは緩めていない。[React公式418説明](https://react.dev/errors/418)も拡張によるHTML変更を原因候補に挙げる。

Egoのchrome-extension由来cursor-chat.pngがLCP候補へ混入しているため、**全群のLCPを製品性能の指標から除外**する。

## DOM除去の診断対照：初期表示だけ各3回

neutralized-*は両productionビルドで同じMutationObserverがvsc-controllerを局所除去する別群。拡張はインストール・実行されたままなので、拡張なし環境でも一般性能の受入baselineでもない。元失敗群を置換しない。baseline1の回答までは完了したが、candidate1のfillはhidden/inertで3138ms後に失敗。操作を繰り返さず、残り2/3は初期表示だけ測定して打ち切った。初期6件のerrorsは0。操作後追加JS/CPUの対比較は未完了。

初期表示の待機条件は講座h1一致、composer input存在・enabled、inputのown property名が`__reactFiber`で始まること。最大60000msで待機し、各capture前にrequestAnimationFrameを2回待つ。React内部実装に依存し、公開hydration完了APIや全画面のready保証ではない。個別の待機経過msは未記録。元通常群のserver input存在だけの待機はこれより弱いため、エラーなし試行も最終hydration完了baselineへ読み替えない。

`node .../summarize-diagnostic-initial.mjs`で診断初期値のみを集計（生ログは各before-action.json、全行はdiagnostic-initial-summary.json）。中央値 [min, max]：

| 指標 | baseline | candidate |
| --- | ---: | ---: |
| JS encoded bytes / identity | 1,805,675 [同値] | 408,360 [同値] |
| JS transfer bytes | 1,813,475 [同値] | 414,960 [同値] |
| Document + JS encoded bytes | 1,810,485 [同値] | 480,228 [同値] |
| CDP ScriptDuration ms | 1017.600 [964.572,1194.980] | 508.659 [473.063,930.783] |
| CDP TaskDuration ms | 4719.365 [3706.495,4984.519] | 2562.477 [2482.535,4071.424] |

この条件付きの値から一般性能改善・受入合格は断定しない。JSの非圧縮実転送と静的gzip予算を区別する。PNGは診断初期表示後、CDP viewport/CPU等を元へ戻した画面で、測定viewportそのものの証明ではない。

## 専用contextの制約

2026-11-30T08:32Z前後、既存設定を変更しない専用contextをcurrent Ego skill APIで試した。`Target.createBrowserContext({disposeOnDetach:true})`は成功したが、`Target.createTarget`が`Target.createTarget is not allowed`で拒否された。その後のdisposeは`Failed to find context with id ...`で、round終了時に既に失われたcontextと整合する（寿命の独立確認はしていない）。別entry pointへの迂回、既存profile選択、拡張設定変更、別browser起動は行わなかった。この経路では操作可能な拡張なし環境を確立できず、一般性能の受入は未完了。3回の節目で追加試行を終了した。

baseline-dry-run-*はCDPを別Ego roundで読んだため回答後CPU metricsが空で除外。excluded-cross-tool-*は連続計測と別CUA接続を併用した失敗試行で除外。excluded-compression-*は旧SPAのみgzipの不一致を発見する前の予備群で除外。これらは最終3試行群へ混ぜない。

Performance Resource TimingのencodedBodySize/transferSizeとCDP ScriptDuration/TaskDuration等を取得する。CPU値は4x制限下のJS/タスク時間でOS CPU利用率やhydration単体ではない。ローカルlab、同じ拡張あり環境、cache無効のみ。warm cache、全端末/操作、実ネットワーク/本番CWV/INPの証明ではない。

共通harnessをcandidate snapshotから起動する際はVIDEOQ_FORCE_IDENTITY_ENCODING=enabledと新baselineのVIDEOQ_ORIGINAL_DISTを指定する。観測clone/複数動画/保留gateの各flagは指定しない。setupは各roundでCDP条件を設定、cleanupで同round内に戻す。localStorage削除はこの測定originの合成course42/share performance/既知fixture ownerの選択キーだけ。ユーザー全体のcookie/cacheを消していない。
