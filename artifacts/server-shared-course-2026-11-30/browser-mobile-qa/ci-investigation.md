# c3abbbd6のCI失敗の切り分け

固定head c3abbbd602a2363567375c3f67d04b75699d62ca、CI46382801489 attempt1。Frontend Testsは208files中207成功、2285tests中2284成功。最初のCourseExitAdmission.test.tsxケースがconfirmDeletion line51でrole=dialog不在。削除の実行/404競合のassertion到達前。失敗DOMはdelete menu buttonだけで、errorやfeedback loadingも表示されていない。全ログをci-c3abbbd6-failed.logに保持。

コード読解：実MemoryRouterの初期root/course loader、StrictMode、SessionBoundary、CourseOperations lock、CourseFeedback lazy islandと実FeedbackProvider/dialogを使用。mockはcourse-exit-loaderのwriteだけ。delete click→admitted/lock検査→feedback service読込/登録→confirmation dialogの経路。JSDOM showModal/close polyfillと共通setupのFeedbackProviderがある。単にdialog表示のtimeoutと断定せず、どの段階で止まったかは元CIログだけでは未確定。

本番/テスト/待機/mock/timeoutは変更していない。過去CI成功の8b38f328と今回c3abbbd6はapps/web/src・vitest設定・lockfileの差分なし。証拠/harnessだけの変更だが、これをflake確定の根拠にはしない。

無変更の検査（Node26.13.1/npm12.2.3、main worktreeの既存依存）：

- 単独CourseExitAdmission：2件成功、1.61s。
- 関連CourseExitAdmission/CourseExit/CourseFeedback/SessionBoundary：4files45件成功、6.41s。実dialog/loader/再検証経路を通過。
- 全体coverageはmaxWorkers4、他のbuild/lint/fixture停止後に実行。208files/2285件成功、52.74s、lines96.10/branches86.97%。local-full-coverage.logに全ログ。これはローカルで未到達だった404/書込み完了順序のassertionを含む成功で、元CI失敗を消すものではない。
- 同じ固定headの失敗CIを1回だけ無変更再実行（gh run rerun46382801489 --failed）。理由：単独/関連で再現せず、実際のCI条件でassertionまで到達するか確認するため。成功を得るまで反復する運用にはしない。元attempt1は保持。attempt2はFrontend Tests/coverage/CI Successを含めsuccessで完了（ci-attempt2.json、test全ログ保存）。

root causeは未確定。後続成功でも失敗原因の解消や安定性の証明に読み替えない。テストのassertion/待機を弱めて通す変更はしていない。
