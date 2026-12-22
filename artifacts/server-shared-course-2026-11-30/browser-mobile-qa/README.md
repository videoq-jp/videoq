# 英語mobile Q&Aの最小操作flow

2026-11-30、application/build固定8b38f328（release516e0692a27d11a311947f453238591d1f9449904b0ebab35f00a7f123a9a4c6）、証拠base c3abbbd6。別snapshot `/tmp/videoq-perf-candidate-8b38f328` の既存production buildを使用。本番変更なし、性能測定なし。loopback合成member/course42、既存VIDEOQ_QA_WRITE fixture。RSC59337/SPA59338のうちRSCのみ使用。

Chromeのviewport capabilityで390x844へ設定し、英語 `/en/share/mobile-qa-matrix` を実UI操作した（実端末/物理タッチ/モバイルキーボードの証明ではない）。

1. Course info→Q&Aで空一覧/質問0件/元の質問ボタンを確認。
2. Ask a questionで元の質問フォームを開き、title=`Mobile unsent question`、details=`Mobile unsent details`を入力。
3. Overviewへ切替後Q&Aへ戻ると両下書きが残りPost questionがenabled。draft-retained.ax.txt/png。
4. Cancelで質問フォームを閉じ、質問0件の一覧へ戻る。cancelled.ax.txt/png。投稿はしない。

requests.jsonlではqa.list2回、owner member/courseId42/shareSlug mobile-qa-matrix。qa.ask/replyその他write0件。読み取り重複削減の合格とはしない。Cookieは既存の合成memberであり実認証の証明ではない。

Egoを優先したが、Emulation CDP後に古いrefを使った1回はstale ref（操作未送信）、snapshotを更新したCourse infoクリックは3344msでhtml intercept pointer eventsにより失敗。反復せず既存Chrome CUAへ引継いだ。Egoのこの失敗をアプリの操作合格に数えない。Chromeへ引継いだ直後はdesktopに戻っていたため、Chrome capabilityで明示的に390x844を再設定してからflowを開始した。検証後viewportをreset、TaskSpace440 finish、所有fixtureも停止。

旧SPAとの同条件画素比較、投稿/回答/編集/削除/投票/エラー、別所有者、JA mobile同flow、EN mobileの他操作は未確認。LCP/CPU/一般性能、全体受入へ拡張しない。
