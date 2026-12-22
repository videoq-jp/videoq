# 実BFCache復帰での再検証競合

## 修正前

固定af8b5201（本番実装93baefdd build）、英語PC。Egoのナビゲーションとページ内の観測用listenerで記録。履歴backは実history.back()を使用し、pageshow等を手動dispatchしていない。

共有ページから同originのidentity文書へ離脱して戻ると、同一probe `86062218-f27f-4415-912b-3fa79820a207` が残り、pagehide/pageshow両persisted=true。しかし許可されたままの共有ページがエラー画面になった。別の再現でも同じ結果。実API認可は成功、復帰FlightはHTTP200。ReactのRenderErrorBoundary stateを読取り、AbortError `signal is aborted without reason`、router.revalidate→SharedCourseControlsのpageshow handlerのstackを確認した（before-error.json）。before-errorとbefore-probeは独立した再現で、同じ実行の記録とはしない。

Routerのrevalidateは進行中のnavigation controllerをabortする。SharedCourseBoundaryの復帰visibilitychangeとpageshowが各々checkを開始し、先のFlightを中止していた。catchでAbortErrorだけを握り潰す修正はしていない。

## 修正

固定bc667f51。SharedCourseBoundaryの同じ復帰のvisibility/pageshow/focusは、進行中のcheckを共有する。新しいsuspendは共有を解除し、認証storage/session-checkは従来どおり別のcheckを開始する。古いPromiseの完了で新しいcheckの参照を消さない。認可の可否をPromise完了で決めず、新Server snapshotだけで表示を戻す既存契約は維持。

同じ復帰の複数イベントはrefresh1回、認証変更と次のblur/focusは追加refresh、Promise完了だけでは非表示のまま、という回帰テストを追加した。

## 修正後の実ブラウザー

- 許可維持: probe `3d28994e-789a-4228-95e8-553babe6ab1f`、pagehide/pageshow両persisted=true。動画1、元の概要/タブ/チャット入力へ正常復帰。allowed-after.json/png。
- 失効: 新しい許可文書のprobe `92c6cd53-52c0-4950-8c88-6621f24ba70d` を設置し離脱中に合成APIを404へ変更。戻ると同じprobeで両persisted=true。最初の観測はLoading（旧入力は非表示でDOMには残る）、その後共有エラー、最終video/input DOM0。revoked-fresh-after.json/png。requests-after.jsonlに許可→失効再確認の順を保存。最初のrevoked-after.json/pngはprobeなしのcold履歴復帰だったのでBFCache証明から除外。
- 所有者変更: memberの下書きはChrome実UIで入力し、同じタブでidentityへ離脱、adminへCookie変更後2回back（POST履歴と元GET）。戻った画面は空入力で旧下書きなし。ただしprobeは消え、navigation.type=back_forward、notRestoredReasonsはresponse-cache-control-no-store / response-cache-control-no-store-with-js-network-request。**BFCache内の所有者変更は成立せず未検証**。owner-draft/return.ax.txt、owner-after.json/png。Ego fillはdisabledで失敗したためChromeへ引継いだ。失敗入力の成功主張はしない。

一瞬の再表示を全フレーム監視した検査、全端末/言語、実認証/永続DB、他の未中止Flight競合は未完了。今回の実BFCacheは匿名共有表示の許可維持/失効に限定。Cookie変更や操作用JS取得後にもBFCacheを強制するためのブラウザー設定変更は行っていない。

## 再現

既存browser-chat/harnessをVIDEOQ_SHARED_CONTROL/VIDEOQ_BROWSER_LOG/VIDEOQ_ORIGINAL_DIST付きで起動。共有URLで観測probeを設定（ランダムUUIDとpagehide/pageshowのpersisted/timeだけを保存）。identityへ文書ナビゲーション後、history.back。失効は離脱中にcontrol.revokedSlugsへ対象slugを追加。戻ったprobe/実イベントが残らなければBFCache合格にはしない。

静的JS個別gzipは共有JA149883/EN149508、両150000以内。実転送/CPUではない。型、変更Lint、関連13テスト、RSC build成功。全体回帰の最終結果は後続validation/verification記録を参照。
