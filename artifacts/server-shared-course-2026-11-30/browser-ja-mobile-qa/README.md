# 日本語mobile Q&A下書きの往復・キャンセル

2026-11-30、application/build固定8b38f328、release516e0692a27d11a311947f453238591d1f9449904b0ebab35f00a7f123a9a4c6。証拠base a3c7f976。英語mobileと同じ既存production snapshot/harness、VIDEOQ_QA_WRITE=enabled、合成member/course42。RSC61063の `/share/ja-mobile-qa-matrix`。本番アプリ変更・性能測定・CSV操作なし。

## 限定結果

Chrome viewport390x844、講座情報→Q&A空一覧→質問する→質問タイトル/内容を入力→概要→Q&A→キャンセル。最終の観測probe付き確認では、`モバイルの未送信質問` / `モバイルの未送信内容`が両方残り、質問を投稿ボタンがenabled。キャンセル後は元の質問0件/質問するボタン/検索・絞り込み・並び順が表示された。投稿しない。clean-draft-before/clean-overview/clean-draft-retained/clean-cancelledのAX/JPEG。

probe `4c469ce9-25fa-418a-b232-8e272d396699` とtimeOrigin1796028427862.1が終わりまで同一。開始390x844。観測イベントは終了時のviewport.resetによる1841x940 resize1件のみで、それ以前のresize/pagehide/pageshow/visibilitychangeなし（document-probe.json）。probeはこの最終確認だけを覆い、先行中断試行は覆わない。viewportを固定した同じ文書のflowであり、実機タッチ/日本語IME/ソフトキーボードの証明ではない。タブ/キャンセルはReturnの実キーボード操作、入力はChrome typeText。

## ENとの差・中断試行

- UI文言：Course info→講座情報、Overview→概要、Ask a question→質問する、Question title/details→質問のタイトル/内容、Cancel→キャンセル。390pxの配置と往復保持/キャンセルの挙動は今回の限定範囲で同じ。ピクセル一致や旧SPA比較は実施していない。
- ENはポインター操作で完了。JAの先行試行ではQ&A初回clickがInput.dispatchMouseEvent timeout432msで未切替、状態確認後の1回のclickでQ&Aへ入った。その後Overview clickはtimeout54msだが、観測ではOverviewへ切替済みなので再送しなかった。Q&A復帰clickはtimeout18msで、次の観測はdesktop構成/AIタブへ戻り、mobile幅を復元後Q&Aを開くとformが閉じていた。draft-missing-after-timeoutのAX/JPEGを保存。**この試行を下書き保持合格に数えず、アプリ起因/リロード/viewport変化の単独因果も断定しない。** viewport変化中の下書き保持は未確認として残す。
- 表示幅を390へ戻した同文書にprobeを設置し、タイムアウトしたポインター経路を避けて同じflowをキーボードで確認した。追加機能/別flowの検証ではない。
- 要求ログ全体はqa.list3（中断試行も含む）、ENは2。全要求owner member/courseId42/shareSlug ja-mobile-qa-matrix。qa.ask/reply/その他write0。読み取り回数差の原因分離や重複削減の証明はしない。

Egoは初期日本語ページの表示/最終probe読取に使用。前段で確認済みのpointer遮断を反復せずChrome実UIへ引継いだ。Chrome側read-only evaluateでperformance参照はscopeに存在せず失敗したため、その値は使わずEgoの観測APIでprobeを保存。設定/認可/CSPは変更なし。viewport reset、TaskSpace441 finish、所有fixture PID26339をcommand/cwd確認後停止。

a3c7f976のCI46384368404はattempt1 success（ci-a3c7f976.json）。過去c3abbbd6のdialog不在は原因未確定のまま。全体受入、QA書込み/編集/削除/投票/失敗、性能、実端末網羅へ拡張しない。

保存形式の訂正：Chrome getScreenshotの返却はJPEGだったため、当初pngとして保存した拡張子をjpgへ訂正（画像の内容は変更していない）。PNGヘッダーとして寸法を読む最初の検査はViewport mismatchで失敗したが、原因は形式の誤判定。fileのJPEG認識でclean3画像が各390x844であることを確認した。要求3read/write0とAXの両下書き値、diff検査も確認。
