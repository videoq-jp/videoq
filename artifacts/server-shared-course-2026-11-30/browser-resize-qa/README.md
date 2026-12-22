# 幅変更時のQ&Aフォーム消失：元SPA/RSCの比較

2026-11-30、証拠base9a0a659f。RSC固定build8b38f328（release516e0692a27d11a311947f453238591d1f9449904b0ebab35f00a7f123a9a4c6）、元SPAは固定f6b9bb3eの別snapshot build。同じ既存harness/合成member/course42/QA API。RSC62304、SPA62305。性能/CSV/他QA操作なし。本番ソース未変更。

## 結果

両方で日本語共有ページを390x844へ設定し、講座情報→Q&A→質問するからtitle=`幅変更で保持する質問`、body=`幅変更で保持する内容`を入力。probeを設置してから、Chrome viewport capabilityで幅だけ1280へ変更（高さ844のまま）。両方とも概要タブへ戻りフォームが消え、Q&A→質問するを開き直すと両入力は空だった。

| 証拠 | RSC | 元SPA |
| --- | --- | --- |
| 文書probe | 8c819b05-6bf7-448f-8bef-664108b31ff0 | dbb001eb-2b0b-4816-ab0e-b571b0402b9d |
| timeOrigin | 1796028900013 | 1796029081384.4 |
| 直前→直後のprobe/timeOrigin | 同一 | 同一 |
| 直後までのイベント | resize1280x844だけ | resize1280x844だけ |
| 観測API/Flight ResourceTiming件数 | 5→5 | 3→3 |
| 開き直したtitle/body | 空/空 | 空/空 |

resize直後までreload/離脱/visibility/focus変化や新しい認可通信を観測せず、普通のbreakpoint変更だけで再現した。最終Q&A再有効化に伴うアクセス/QA取得は別段階。ResourceTimingは観測対象のHTTP要求で、サーバー内部処理全体を網羅するログではない。実際のウィンドウ手動resize/物理端末回転は未実施。

rsc-mobile-before/desktop/desktop-form.json、spa-mobile-before/desktop.jsonを参照。SPA最終desktop-form-after-reset.jsonは撮影後の設定復元（1841x940）も含むため、1280直後の因果確認にはspa-desktop.jsonを使う。rsc/spa-before.jpgは390x844、after.jpgは1280x844で撮影。afterの入力欄は画面下にあるため空値はAXとJSONでも記録した。

## 原因と分類

これは**元SPAから存在する下書き消失**で、この比較ではRSC移行による新しい差ではない。仕様として意図されたという根拠はない。通常resizeで入力を失う既存アプリ問題として扱う。

- 元SPA f6b9bb3eのSharePage.tsx line131で同じlearningDetails要素を作り、line183の`!isMobile`側とline190の`isMobile`側へ条件配置する。配置先が変わるとCourseLearningDetails/CourseQaPanelがunmount/remountされる。
- RSC ServerSharedCourseView.tsxは同様にdetailsをCourseViewerDesktopDetailsとCourseViewerPanel(details)へ置く。CourseViewer.tsxの両wrapperはisMobileに応じnullを返す。SharedCourseLearningのtab/requested、CourseQaPanelのQaSessionのasking/title/bodyは各mounted instanceのlocal stateなので初期化される。
- 同じJSXオブジェクト/keyを使っても、別の親ツリー間で同一mounted instanceにはならない。Server側のデータ取得/認可失敗やBrowser reloadを原因に置き換えない。

## 最小修正案（未実装）

元の表示部品/配置は維持し、質問フォームのopen/title/bodyとlearning tabの状態だけをbreakpoint条件の外にあるcontrollerへ移す。Q&Aの認証済みownerとslug/course/localeに有効期間を結び、同じownerのresizeでだけ再利用する。owner変更/A→B→A・共有失効・scope変更時は旧状態を破棄し、認可前に復元しない。状態をURL/localStorage/アプリglobal cacheへ保存しない。

SharedCourseLearning providerだけの移動では、下位QaSessionのlocal stateが残るため修正にならない。実フォームをcontrolledにするか、Q&Aの状態を持つinstanceそのものを安定した境界で維持する必要がある。初期公開viewにauth/query依存を戻す修正、QAを二重mountして隠すだけの修正、DOMを手動reparentする回避は候補にしない。

次の実装時は実resizeの回帰（同じ下書き・tab・フォーム状態）、owner A→B→Aでの破棄、失効時の非表示、元DOM/初期JS予算を確認する。今回は比較と修正案の区切りで、本番変更や修正完了を主張しない。

## 操作上の制約・終了

Egoを優先して表示/観測。入力/タブ/resizeは前段の既知pointer遮断により既存Chrome実UIを使用。元SPAへのEgo gotoは15秒/45秒の両方でcommit前timeout、HTTP GET/HEAD200を確認後、同じタブのChrome gotoで移動した。SPAは/ja/shareから/shareへ正規化された。既存設定変更/別browser起動/拒否迂回なし。

viewport reset、TaskSpace444 finish、所有fixture PID44189をcommand/cwd確認後停止。他担当process/cache/buildは操作なし。9a0a659fのCI46385476943はattempt1 success（JSON保存）。過去CI dialog不在は原因未確定のまま。Try短文は別の所有/base照合回答のみで実装していない。
