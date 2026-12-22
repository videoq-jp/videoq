# Resize修正前の責務と受入条件

base6dd2973a、2026-11-30。実ブラウザーの元SPA/RSC再現はREADME参照。この文書は修正前の設計境界で、実装完了の証拠ではない。

## 固定したcontroller契約（管理msg_d6d218ea58da）

controller keyはJSON.stringify([認証確認済subject（匿名はnull）,slug,courseId,locale])。public shared scope内で最初のQA意図とServerアクセス確認が成立した後にだけQA bundle/queryを起動し、responsive slotより上で1 controllerをmountする。resize/learning tab変更/同ownerの一時pauseはunmountしない。観測owner不一致やA→B→A、slug/course/locale変更、共有失効によるscope終了はunmountし、旧controller keyの状態を再利用しない。

presentationは認可状態と一体のsnapshot。pending/access再確認ではemptyまたは元のLoadingだけを表示し、paused/不一致/expiredの旧QA本文・入力を認可ゲート外へ残さない。表示slotの変更はcontrollerを作り直さず、旧slotを残す二重mountもしない。provider間で表示を出す際は翻訳/feedback等のcontextとfallback/retryも含めて点検する。

mutation/waiterはcontrollerのmounted lifetimeに所有させる。resizeはepochを変更しない。同scopeでpause中に成功した書込みは一度だけreadmissionを待つ。guarded action/失敗のepochはpauseで失効し、scope終了時はactive=false・epoch増加・waiter(false)・read cancel、旧成功のapplyを拒否する。writeそのものの再送・取り消しをresizeから起動しない。

第一段階はCourseQaPanelの状態/要求controllerが生成するviewへのpure presentation adapterと関連検査を追加し、adapter未指定のSPA出力/挙動を変えない。第二段階で上記RSC専用のpersistent配置とbridgeへ接続する。第一段階だけではresponsive修正完了とは扱わない。

## 下書きだけの外出しでは不足する理由

CourseQaPanel.tsxのQaSessionはlocal draftに加えquery/mutationとlifetimeを持つ。unmount cleanupでactive=false/epoch増加/waiter(false)/cancelReadsを行い、completeはactiveな同じscopeだけへ成功を反映する。responsive配置の切替でこのcontrollerをunmountしたままdraftだけ復元しても、受理された書込みの遅い成功反映を失う。逆にcleanupを無条件に弱めると旧owner/scopeへ処理を持ち越す。

既存CourseQaPanel.test.tsxの「same scope is re-admitted」（218行付近）はmountedのままpauseして成功を保持する検査、「leaving its course」（238行付近）はscopeを離れると成功を捨てる検査。resizeは前者の寿命へ分類すべきだが、現在は後者を起こしている。修正はこの区別を保つ必要がある。

## 必要な構成と影響範囲

- 共有scopeごとのlightweight learning controllerをresponsive分岐より上へ1回だけ置く。tab/requestedを保持する。
- auth/query/mutationを含む重いQA controllerも最初のQA意図以後は同scope内で1回だけmountし、resizeで破棄しない。初期公開HTML/Flightの匿名取得とlazy境界を維持する。
- 元のdesktop/mobile表示slotと表示部品は維持する。表示部のmount位置変更をcontrollerのlifetime変更にしない。表示bridgeを使うならそのsnapshotはowner/scope/epoch/admittedと一体で、認可前・pause・owner不一致時は旧本文を表示しない。raw JSXだけを無条件に復元するbridgeは不可。
- controllerは認証済みowner/slug/course/localeへ束縛し、観測owner A→B→A・scope変更・共有失効で破棄。明示Cancelはformを閉じる。global永続cache/URL/localStorage保存/DOM reparent/二重QA mountは使わない。
- 影響候補はServerSharedCourseView/ServerSharedCourseLearning/SharedCourseLearning、CourseQaPanel/SharedCourseQaIsland、SharedCourseInteraction/Accessのfallbackと表示adapter、type契約と関連tests。単なるlocal state3項目の修正より広いので、増大時先に範囲を返す管理指示に従い、msg_495562d5e41cで通知。本番source/testはこの時点で未変更。

## 完了を証明する検査

| ケース | 必要な証拠 |
| --- | --- |
| 未送信title/body/tab/form open、390→1280→390 | 同一文書probe、同じ文字列・状態、QA controller mount1回/同時instance1、write0 |
| resize後Cancel | form閉鎖、意図しないwrite0、再度開いた初期フォームの契約 |
| 送信受理後の応答保留→resize→解放 | fixture commit/response順、write1/再送0、同scopeで成功1回反映、入力クリア |
| resize中に遅いQA readが返る | queryの所属scopeを維持し、fresh結果や選択を古いscopeへ置換しない |
| owner A→B→A | 旧draft/選択/保留write結果/表示bridgeが復活しない。新ownerは認可後だけ操作可 |
| slug/course/locale変更 | controller寿命切替、旧処理の反映なし |
| 共有失効 | 再確認後エラー、video/input DOM0、旧本文のbridge復活なし |
| 初期負担・表示 | 初期auth/query重依存の逆流なし、共有JA/EN gzip150000以内、元表示部品/配置維持 |

JSDOM統合と実ブラウザー証拠を区別する。resize保持だけの成功で送信/owner/失効を合格へ拡張しない。Try短文、QA他機能、性能再測定、CSVは今回の範囲外。merge/deploy/支出の許可追加なし。
