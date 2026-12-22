# 実UI検証：responsive QA controller

2026-11-30。application source固定9e7a231b600d23b7cad3b24119e86d9bfa620c95、production release e9988887dd47c5626df5749591fafbce359e6a307e57605554b3350557eccdbb。第一段階53acdf8c、修正前の元SPA/RSC同条件再現は../../browser-resize-qa/README.md（両方でform消失）。今回の証拠は修正後RSCのみで、元SPAの仕様を変更していない。

同じ既存harnessにVIDEOQ_QA_WRITE=enabled、VIDEOQ_SHARED_CONTROL、VIDEOQ_BROWSER_LOG、VIDEOQ_ORIGINAL_DIST=/tmp/videoq-perf-baseline-f6b9bb3e/apps/web/distを指定。QAは合成course42/owner member/admin、外部API/DB書込みなし。最初のfixture49191/49192、read用再起動50149/50150。node26.13.1/npm12.2.3。後者はqa-fixtureのholdをreadにも適用し、read-readyとwrite-committedを区別する最小拡張。

| ケース | 結果と証拠 |
| --- | --- |
| 未送信390→1280→390 | 同一probe fc11efd8-33a3-49dd-a042-9848c4cb0293/timeOrigin1796030681424.6。タイトル「幅変更で保持する質問」・本文「幅変更で保持する内容」、QA tab、form1個を保持。API/Flight resource9→9→9、観測eventはresizeだけ。mobile-unsent/desktop-unsent/mobile-returned JSONとAX。 |
| Cancel・再open | Cancel後formは閉じ、再open時title/body空。ここまでwrite0。cancelled AX/JSON/JPEGとsending-mobile前のAX。 |
| 送信中resize→遅い成功 | qa.ask1をfixtureでcommit後response保留。390→1280でもtitle/body/送信/Cancel disabled。解放後、質問詳細「幅変更中の遅い投稿」と空の回答欄へ移る。qa-committed1、qa-response released1、ask再送0。sending-desktop/write-completed、requests.jsonl。 |
| owner member→admin→member | 別fixture identityページの実form操作。旧member draftはadmin側にもmember復帰後にも再表示されず、再openは空。各ownerのqa.list要求を記録。owner-a-draft/owner-b/owner-a-return/owner-a-empty-form AXと最終JSON。瞬間再表示の連続撮影や送信中owner変更の組合せではない。 |
| shared失効 | revokedSlugs=resize-stage2後、同member identityイベントで再認可。エラー表示、video/input/textarea DOM0、旧draftなし。revoked AX/JPEG/JSON。観測時点の確認であり全フレームの連続証明ではない。 |
| 遅いQA read中resize | 新fixture、新文書probe ae2699e2-f3c7-4f0e-b705-1e218c0ff083/timeOrigin1796031083338.1。qa.list1をready状態で保留、390→1280でもLoading。解放後質問0件/質問する表示。要求1/再送0/write0。read-pending-desktop/read-completed AX/JPEG、read-requests.jsonl。same-ownerの空一覧であり、旧ownerの非空payload配送拒否ではない。 |

viewportはheight844固定。終了時にresetして1841x940へ戻したため、read-completed-after-viewport-reset.jsonの最後のresizeはcleanup。実端末/touch/日本語IMEではない。ブラウザーでReact controllerの直接mount計測はしていない。1フォーム・要求非重複・下書き/遅い成功の保持に加え、JSDOMのmock controller lifetime検査でresponsive親置換前後の同一instance/active1個を確認する。実Controllerの全瞬間mount instrumentationと同一視しない。

画像寸法検査でdesktop-unsent.jpgは390x844の古いcaptureと判明したため、desktop表示の証拠から除外する（ファイルは失敗証拠として保持）。desktop-unsent AX/JSONは1280、sending-desktop/write-completedのJPEGは1280x844。mobile-returned JPEG390x844を目視確認済み。

Ego Space450で開始。最初のEgo pressはQAへ未到達、clickはhtml pointer interceptionで失敗し要求なし。その結果を成功へ算入せず、同じtabでChrome native Return/typeTextとviewport capabilityへ引継いだ。Ego evaluateはprobe観測のみ。既存拡張・CSP・browser settingsは変更なし。viewport reset/CUA終了/Space450 finish完了。自分のfixture PID85972/99844はcommand/cwd確認し証拠保存後停止。

再確認: `node artifacts/server-shared-course-2026-11-30/qa-presentation-stage2/browser/verify.mjs`。verification.jsonは保存済みログ・probeを検査する。性能の受入、QA追加機能、全体受入へ拡張しない。次はquality独立確認、未組合せ（送信中owner切替/遅い旧owner payload、course/localeの実UI切替）の必要範囲判断。
