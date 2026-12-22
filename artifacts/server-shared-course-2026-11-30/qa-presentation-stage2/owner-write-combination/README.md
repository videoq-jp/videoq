# 実QA controller/bridge：保留write・responsive親交換・owner A-B-A

base3ec4ae3a、production source9e7a231bは変更しない。既存受入契約内の組合せをJSDOM統合で追加する。対象はSharedCourseLearningQa.integration.test.tsxと証拠だけ。quality固定53c7f44cのproductionと同じ実SharedCourseLearning/Interaction/Access/SharedInteractionIsland/CourseQaPanel/SharedQaPresentationを通す。QA panel/island/controller/bridgeはmockしない。RouterのServer認可応答とtRPC transport、auth identity、responsive表示親とselection/viewerの外部入力だけを合成する。

## 負例と正例

- 同owner正例：QA初回意図前はQA list/API認可0、意図後に実フォームへ入力。ask1の応答を保留してmobile親からdesktop親へ交換、busyと本文保持。解放後実QA詳細見出し/空の回答欄へ移り、ask1/get1/認可1を確認する。成功が常に捨てられる壊れた実装を合格にしない。
- owner破棄：ask1を保留→responsive親交換で本文/busy維持→BをServer認可→Aを再認可。旧formは消え、再openは空。旧writeを解放し、**実TanStack Mutationオブジェクトのstate.status=success**まで待ってから、get0/ask1/空フォーム1個・enabledを確認する。handlerのresolve直後だけを見て成功未配送のまま終わらない。Server認可owner列も[A,B,A]をassert。

queryClient factoryは実factoryを呼んで参照を記録するだけで、旧mutationがclient.clear後も非同期完了したことを検査する。Query cacheの破棄処理をmockしない。初期StrictModeもtest rootに適用する。期待時間を広げたり旧成功を取り消すhandlerへ置き換えていない。

## 限界

## 固定時の検査

関連5 files/51 tests、全回帰210 files/2296 tests成功。全回帰のLines96.08%、Branches87.02%。web typecheckと追加testのeslint成功。生ログはrelated.txt/full.txt/typecheck.txt/lint.txt。production・lockfile・build設定は変更しない。追加組合せはここで止め、既存qualityの53c7→3ec4照合とは別記録にする。

実ブラウザー/Flight/HTTPの配送・Cookie・DB永続化や実viewportはこの検査では証明しない。list応答は独立した空一覧で、共有された投稿そのものを新ownerから見えなくする要件ではない。検査対象は古いcontrollerの成功callbackが新scopeの選択/表示を進めないこと。すでに保存された公開質問のServer再取得は別の正当な表示であり、ロールバックや投稿自体の秘匿を主張しない。

同ownerの実ブラウザーresize/遅い成功、未送信owner A-B-A、失効DOM0は../browser/README.md。今回のJSDOM組合せ成功でブラウザーの未組合せ、遅い旧owner非空read、course/locale切替、独立quality、全体/一般性能/配信先受入を閉じない。新機能/Try/QA追加操作/性能/CSV/公開/merge/deploy/支出なし。
