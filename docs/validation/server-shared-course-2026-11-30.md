> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

# 共有コースのServer移行

**最新状態（1abe6f67）**: 日英の共有メイン経路はServer Viewerへ接続済み。以下の前段の「LegacyApp／メイン未接続」は当時の状態で、末尾のメイン接続節が更新する。最終JS目標と実ブラウザー・BFCache・実性能等の受け入れは未完了。

準備ソース `a56f3e67`。Draft #1836 の `4db9ff4e` を基に積み上げる。

共有コースの初期取得・選択動画・メディア表示をServerで用意する。既存 courses.shared の認可を維持し、リクエスト内だけ取得を共用する。次のリクエストではAPIを読み直す。公開共有ページのためだけに個人セッションやプロフィールを取得しない。選択動画は共有APIが返したコースに属するものに限り、動画単体の保護APIを迂回しない。

元のプレイヤー、概要、共有用URL契約を維持。API originの動画URLだけにshare_slugを付け、外部の署名付きURLはバイト単位で変更しない。デモの登録用フィンガープリントは元の表示と同じ条件で除去する。既存の認証後講座詳細の表示契約もテストで維持。

関連26件、全197ファイル／2,175件、型検査、変更ファイルLint、アプリ/RSCビルド、最終ゲート変更後のRSC再ビルド、Node42件、Worker13件成功。Workerには既知HTTP/1切断TODO1件。既存JS回帰上限はすべて据え置きで通過。

## 未完了

共有ページ本体はまだLegacyAppを読み込む。Serverでの共有API確認後にブラウザーでも取得するため、二重取得と初期JSは未解決。共有ページの個別gzip集計は559,206 bytesで最終目標未達。現在の成果を共有ページ移行完了やJS削減の証明として扱わない。

次は元の全画面構成、公開用の選択／再検証、チャットとQAの遅延読み込みを接続する。共有失効、所有者・言語切替、履歴・復帰、実ブラウザーの見た目と操作、転送とCPUの測定も必要。親Issue #1816 と #1820 の残範囲は縮小しない。

証跡: `artifacts/server-shared-course-2026-11-30/`。

## 選択動画リソース（05e6c874）

日英の `/share/:slug/_selection` をアプリ本文レイアウトから独立して登録。匿名で既存共有APIに認可を委ね、view/requestの識別子、slug、courseId、videoIdと、選択動画の準備済み表示だけを返す。セッション・プロフィール・動画単体APIは使わない。共有失効／動画不在の404と障害503を区別し、非公開診断を除去する。

元の動画行を `SharedVideoItemView` に切り出し、旧SPAも同じ表示部品を使う。選択／非選択、完了／処理中／エラーのマークアップが旧版の固定マークアップと一致することを検証。Server側ではIDと準備済みの2状態を用意し、動画レコードをClientへ渡さない。

関連47件、全199ファイル／2,189件（lines96.06%、branches86.81%）、型検査、変更ファイルLint、アプリ/RSCビルド、Node43件、Worker14件＋既知TODO1件が成功。Nodeでは共有APIを1回だけ取得し、個人認証APIを使わないことも実HTTPで確認。Workerでは実Flightと共有失効／動画不在を検証。既存JS回帰上限は維持。

共有画面本体はLegacyAppのままで、この専用経路をまだ使用しない。初期JSは559,244 bytesで最終目標未達。公開用の可視性／失効／選択有効期間の制御と、全Server画面・チャット／QAを接続してから実ブラウザー比較を行う。今回のDOM検査とHTTP結果を全面的な画面移行完了や実性能の証明として扱わない。

## 公開表示の保護と選択制御（8ebaf95f）

個人セッションのAdmissionとは別に、共有キー・コースID・言語で一致する公開スコープだけを有効にする境界を追加。非表示／blur／pagehide／認証通知で保持した部分木を即時に隠し、操作を停止する。Promiseの完了だけでは復帰せず、新しいServer snapshotのコミットが必要。同一スコープの下書きは保持し、スコープ変更では破棄する。失敗・15秒タイムアウト・再試行・古い失敗の無効化も検証。

既存の選択／再生処理を共用しつつ、privateはsubject、sharedはslugを検査する。公開用停止通知では再確認を始める前に古いfetcherをresetして中止。古いnonceのRouter自動再実行を無効にし、新しいServer snapshot後に必要な非初期動画だけを1回取得する。共有動画不在の失敗はcourseIdを含まない形式でも処理し、認可済みの初期動画へ戻る際の不要な取得を除いた。別共有キー／コース／言語へ移動して戻った後の遅い応答を無効化し、停止後は自動再生しない。

実ルーターの検査で古い選択の並行再実行と待機が再現され、停止時の中止と自動再実行の抑制後に解消した。関連45件、全201ファイル／2,210件（lines96.14%、branches86.86%）、型・変更ファイルLint・アプリ/RSCビルド、Node43件、Worker14件＋既知TODO1件成功。既存回帰上限は維持し、認証後の講座詳細もJA179,158 B／EN178,225 Bで180,000 B以内。

共有ページ本体はまだLegacyAppで、今回の公開境界と選択制御を未接続。共有JS559,244 Bで目標未達。JSDOM／実memory-routerの検証を、実ブラウザーのRSC通信やBFCacheの証明として扱わない。元の全画面Server構成・公開チャット／QAを接続し、残るブラウザーと実性能の受け入れを続ける。

## Q&Aの再確認中の操作（b78115a2）

公開用の遅延Q&Aをつなぐ前の点検で、既存のactive=falseは自動取得だけを停止し、確認待ちの削除や手動再試行を止めないことが分かった。admittedを追加し、個人用のCourseQaIslandにも接続した。既定値trueで元の表示・通常操作を維持する。

停止中は部分木をinertにし、自動取得・書き込み開始・手動再試行・引用を停止。対応するcourse/shareだけのQA取得をcancelし、tRPCにもquery signalを渡す。確認後には当初のadmission epochを確認し、停止を挟んだ古い確認からは削除しない。成功済みの書き込みは同じマウントスコープでの再確認後に反映し、勝手に再送信しない。別コース／ユーザー等への移動で破棄し、古い失敗は新しいUIに反映しない。

関連24件、全201ファイル／2,220件（lines96.16%、branches86.92%）、型・Lint・アプリ/RSCビルド、Node43件、Worker14件＋既知TODO1件成功。既存回帰上限は維持。個人講座詳細の初期gzipは179,178 B／178,246 Bで180,000 B以内。

共有ページはLegacyAppのままで559,667 B、最終目標未達。公開チャット／QAの所有者別キャッシュと最小のServer確認境界、全Server画面への接続、実ブラウザー検証はまだ必要。ブラウザーで全共有コースレコードを再取得する方式でServer境界を戻さないようにする。今回の修正だけで共有コース移行や物理操作の受け入れを完了にしない。

## 公開操作の所有者確認（4bdb4a3b）

日英の `_access` は共有APIとCookieのセッションをリクエスト内で確認し、nonce・共有キー・コースID・所有者ID・期限だけを返す。プロフィールやコースレコードは渡さず、private,no-storeを維持。個人セッション403は従来の公開リンクと同じvisitorとして扱うが、共有API自体の認可は省略しない。

Client境界は公開Admissionと所有者スコープの両方を確認。停止時の中止、遅い応答の無効化、同一所有者の下書き保持、所有者変更時の部分木破棄、期限切れ・再試行・タイムアウトを検証。所有者不一致時には無限再取得せず、検証済みsession adapterの更新か明示再試行を待つ。

関連28件、全203ファイル／2,248件（lines96.19%、branches87.07%）、型・変更ファイルLint・アプリ/RSCビルド、Node44件、Worker15件＋既知TODO1件成功。Nodeの呼び出し数はrenderer request IDで分離し、直前の失敗リクエストの遅い通信を誤集計しない。既存JS回帰上限は維持。個人講座詳細JA179,229 B／EN178,299 B。

共有画面本体はLegacyAppのままで559,667 B、最終目標未達。この境界はまだ公開Chat/QAへ未接続。検証済みlazy session adapter、所有者ごとに独立したキャッシュ、所有者変更時の準備済み下書き破棄、全Server画面接続と実ブラウザー・転送/CPU検証を続ける。単体・HTTP検査をBFCacheや実バックエンド永続化の証明として扱わない。

## 共有チャット・Q&Aの所有者別アダプター（40bf1c45）

元のChatPanelとCourseQaPanelを公開用に包み、共有キー／コース／言語／検証済み所有者ごとに独立したQueryClientを使う。アプリ全体のキャッシュを取得・置換しない。Cookieの所有者と期待する所有者の一致、最小Server確認のAdmissionの両方を検査する。セッション待機・未知の障害はvisitorに読み替えない。

所有者不一致を観測した時点で古い部分木を外し、親がまだ古い所有者を保持しているA→B→Aでも古いキャッシュと下書きを再使用しない。同一所有者のAdmission再確認では下書きを維持し、取得・送信・引用等を停止。元のChatPanelによる合成ストリームの1回送信と共有キー、コース全体の再取得なしを検証。

関連10件、全205ファイル／2,258件（lines96.20%、branches87.08%）、型・変更ファイルLint・アプリ/RSCビルド・既存JS回帰上限が成功。今回の変更はまだ本体経路から未使用のため、既存のHTTP経路の結果を新アダプターの接続完了の証明にしない。

共有本体はLegacyAppのまま。次は遅延ロードと検証済みセッションをServer確認へ接続し、準備済みcomposerの下書き／initialSendも所有者変更時に破棄する。その後に全Server画面へ接続する。物理ブラウザーの所有者切替・BFCache・実性能・残りのIssue範囲は未完了。

## 遅延操作とCookie／Server確認の接続（ec823077）

操作用の遅延entryを追加。Better AuthのCookie所有者を確認してから最小Server確認へ接続し、新しいServer応答が共有キーと所有者を認可した後だけ元のChat/QAを有効にする。ChatとQA自体も別lazy importで、選択しない操作を同時に読み込まない。未知のセッション障害には再試行を用意し、Server所有者不一致のCookie再取得は重複をまとめる。

準備済み入力／送信は明示したsubjectに束縛し、異なる所有者には渡さない。同じスコープで所有者変更を一度観測すると古いhandoffを使わず、A→B→Aでも再利用しない。受理済み送信IDをentry側にも記録し、セッション障害からの再マウントで再送しない。古い所有者の保留accessは中止し、遅い結果で新しい所有者を上書きしない。同じ所有者の公開権限再確認では既存inputを保持。

実memory-router関連10件、全206ファイル／2,268件（lines96.22%、branches87.13%）、型・変更ファイルLint・アプリ/RSCビルド・既存JS回帰上限が成功。今回のruntimeは制御したsession/island probeと実Routerで検証し、実ブラウザーのRSC通信・アカウント切替・BFCacheの証明にはしない。HTTP経路を変更していないため、前段のNode44件／Worker15件＋TODO1件を今回の新runtimeの接続試験とは扱わない。

共有本体はLegacyAppのまま。準備済みcomposer/QAの薄い操作controllerで遅延entryを起動し、入力／送信を検証済み所有者に束縛する接続と、元の全Server画面構成を続ける。初期JS削減、実ブラウザー・転送/CPU・他のIssue範囲は未完了。

## 準備済み入力・Q&Aタブからの起動（83a2dcc3）

元の公開ChatPanelの初期DOMと同じ挨拶・入力・送信をServerで組み立てる。薄いClient制御はfocus／入力／送信まで重いentryを読み込まない。読込中の質問を1回だけ保持し、検証した所有者に束縛して新しいServer認可後に元のChatPanelへ渡す。連続Enterでも送信は1回。ServerがキャッシュされたAと異なるCookie所有者Bを検出した場合は送信せず、B検証後には古い入力と待機質問を破棄する。

入力のfocus・選択開始／終了／方向を準備済みinputから本来のinputへ引き継ぐ。Q&Aは最初のタブ選択で遅延entryを起動し、概要へ戻るとactive=falseで保持する。選択動画が変わっても同じQA下書きを保持し、videoId／titleを更新する。

関連9件、全208ファイル／2,277件（lines96.15%、branches87.01%）、型・変更ファイルLint・アプリ/RSCビルド・既存JS回帰上限が成功。入力は実memory-router／StrictModeと元ChatPanel、合成streamで検証。QAは実Router・元のタブ表示と制御したselection/island probe。部品検証を物理ブラウザーの受け入れとは扱わない。

共有本体はまだLegacyAppで、全Server Viewerの組み立てと日英のメイン経路接続が残る。保存済み共有会話を入力操作なしで復元する所有者発見、元の全画面・操作のブラウザー比較、共有失効・BFCache・実転送/CPU、他Issue範囲も継続する。今回の未接続部品を初期JS削減完了の証明にしない。

## 日英メインServer Viewerの接続（1abe6f67）

`/share/:slug` と `/en/share/:slug` をルートへ接続し、LegacyAppの本文を元のヘッダー／公開バッジ・プレイヤー・概要・動画一覧・チャット・Q&AのServer構成へ置き換えた。共有APIをリクエスト内1回だけ読む。初期表示の個人セッション／プロフィール取得とブラウザーでの全コース再取得は行わず、操作時のCookie／最小Server認可へ分ける。共有キーはAPIメディアだけに付け、外部署名URLの契約を維持する。

保存された同コース／共有キーの会話メタデータは遅延起動のヒントに限る。実際の会話は検証済み所有者のstorage keyで元ChatPanelが選ぶ。他人のUUIDを復元しない。匿名／メンバーの操作不要な復元を実memory-routerと合成query handlerで検証し、StrictModeの中止可能な再取得を許しつつ、すべての試行が正しいUUID／共有キーであることを検査した。

タブの選択／非選択の不変要素を翻訳関数ごとに再利用し、retry/loading要素とspinnerのstyle要素も共用。元のマークアップを変えずFlight重複を減らし、個人講座詳細の180KB回帰上限を維持した。共有集計は旧SPAのsource指定から、実際の匿名Server HTML・初期Flight（祖先パッチを含む）へ変更。英語にも同じ上限と禁止依存を適用した。上限は緩めていない。

型・変更ファイルLint・アプリ/RSCビルド、関連12件、全208ファイル／2,280件（lines96.09%、branches86.96%）、Node45件、Worker16件＋既知TODO1件、JS集計ロジック9件が成功。Workerのブラウザーhydration probeは無効で、HTTP/Flight検証の範囲。最初の並行全体実行では既存の非同期2テストとESLint hookが失敗し、同じ3ファイルの50件は個別に成功。テスト・タイムアウトを変更せず、Worker終了後の `--maxWorkers=4` 全体実行ですべて成功した。

Node/Workerは日英のHTML/Flightと失効404、非公開診断／viewer非表示を検証。Nodeのrequest ID単位の集計では初期APIがcourses.shared 1回のみ。

最新の個別gzip集計は共有JA150,950 B／EN150,547 B、個人講座詳細JA177,799 B／EN177,024 B。既存回帰上限は通過したが、共有150,000 B目標はJA950 B／EN547 B超過して未達。静的集計であり実転送／CPU／CWVではない。保存会話・操作時の後続importも初期clean documentの値には含まない。

次は実ブラウザーで元の共有画面と日英・PC／モバイルの全表示／操作を照合し、残るJS超過、共有失効・所有者変更・引用・QA書込み・実BFCache／遅いFlight、実転送/CPUを確認する。他の#1816範囲も継続し、共有移行の全面受け入れや親Issue完了にはしない。

## 共有画面の実ブラウザー比較（再起動後に継続）

元SPAとRSCのEN PC／JAモバイルを同じEgo Page・合成APIで比較。EN PC初期表示は動画内のbuffering表示以外の画像差なし、回答領域の画像差0。フォームのQ&A下書き保持、引用の0.1秒再生、両方のモバイルで入力時折りたたみ・タブ往復の下書き保持・動画再表示を確認した。fixtureのmedia判定をpathnameへ直し、共有キーquery付き動画を配信できるようにした。

証拠・条件・撮影状態差・未確認範囲は `artifacts/server-shared-course-2026-11-30/browser-comparison/README.md`。全画面の完全一致、実永続化、実権限変更、BFCache、全操作の網羅、性能目標達成とは扱わない。前段で残した受け入れ項目とJS超過は継続する。

## 初期依存と不変SVG要素の整理

タブのSVG形状を不変要素として再利用し、元lucideとのSVG属性／クラス／ノード一致テストを対象4種にも拡張した。引用時刻の変換を専用モジュールへ移し、既存video utilityの再exportを保持。保存会話の形状検証も共通の小さいモジュールへ移し、復元ヒントが会話一覧の更新・削除処理を初期ロードしないようにした。検証済み所有者による会話選択と認可の契約は維持。

日英共有の初期closureで `src/lib/utils/video.ts` と `src/application/conversation-selection.ts` を禁止する検査を追加した。予算・集計方法は緩めていない。最終アプリ/RSC build、型検査、変更ファイルLint、関連8ファイル79件、Node45件、JS集計9件が成功。全coverage／Workerは今回再実行しておらず、前段mainの結果と区別する。

共有の静的個別gzip合計はJA150,154 B（従来比796 B削減）／EN149,758 B（789 B削減）。ENは150KB目標内、JAは154 B超過で未達。個人講座詳細はJA177,500 B／EN176,672 Bで既存180KB上限内。全既存回帰上限を通過。実転送／CPUの値ではなく、今回の変更後の新しい実ブラウザー受け入れも未実行。証拠は `javascript-initial-dependencies.json` と `verification-initial-dependencies.json`。共有失効・所有者変更・実BFCache・遅いFlight・QA書込み・他Issue範囲は引き続き未完了。

## 共有150KB目標と表示中の失効確認

認証付きCourseSelectionのAdmissionアダプターを、共有の選択／再生core（PreparedCourseSelection）から分離した。既存exportを互換で保持し、状態・認可・再生・応答照合の実装は移動のみ。共有の初期closureではprivateアダプターも禁止。MessageAlertの不変の空本文を再利用し、元のHTMLを保ってFlight重複を減らした。

最終集計は共有JA149,858 B／EN149,492 Bで、両方150,000 B目標内。回帰上限も両方579,000 Bから150,000 Bへ厳格化。個人講座詳細JA177,331 B／EN176,498 Bで180,000 B上限内。全既存回帰予算が成功。静的個別gzip集計で、実転送／CPUではない。

アプリ/RSC build、型・変更ファイルLint、関連8ファイル86件、全208ファイル2,284件（lines96.10%、branches86.95%）、Node45件、Worker16件＋既知TODO1件、集計9件が成功。Workerのhydration probeは無効。最初の関連実行で旧モジュールをmockしていたQAテストが失敗したため移動先へmockを更新し、assertionを変えず関連／全体とも成功した。

実ブラウザーで日英の共有ページを表示後、合成APIの同slugを404へ切り替え、明示したsession-check通知から実Flight再確認を実行。両方で元の共有エラーに切り替わり、video/inputがDOMから消え、非公開診断は文書へ出なかった。Egoのclick前のvisibility変更が繰り返し再認可を起こしたことを観測し、通常クリックの証明とは区別する。詳細は `browser-revocation/README.md`。

最新証拠は `javascript-target.json`／`verification-target.json`。実所有者変更、QA書込み、実BFCache／遅いFlight、日英PC/モバイルの全操作、実転送/CPU、他Issue範囲は継続し、共有移行の全面受け入れ／親Issue完了にはしない。

## 共有の古い実Flightと失効の競合（93baefdd build）

ローカルfixtureに、実rendererが完成させたFlight本文を保留するgateを追加。日英の共有画面で、認可された古い200本文をreadyまで保留し、共有APIを404へ変更して次の再確認を先に確定させた。次の確認は古いrequestを中止し、共有エラーへ遷移。古い本文をその後に解放してもvideo/inputはDOM数0のままで、MutationObserverにも復活はなかった。

実通信の中止経路の確認であり、中止されず配送された旧結果のnonce拒否や実BFCacheの証明ではない。起動は明示したsession-check通知で、通常の別タブ認証通知／物理clickの網羅とも区別。証拠・再現手順・制限は `browser-late-flight/README.md`。本番コードは変更せず、fixture構文検査と実行で検証した。所有者切替、QA書込み、実BFCache、他の遅延競合、実転送/CPU、他Issue範囲は継続する。

アプリ実装93baefddの[CI 46373027242](https://github.com/videoq-jp/videoq/actions/runs/46373027242)は成功。head SHAを照合し、各jobの状態を `ci-93baefdd.json` へ保存した。これは今回の後続fixture／証拠だけのcommitや、未実施のブラウザー受け入れ全体の結果には読み替えない。

## 別タブの所有者切替・チャット／QA下書き

Chromeの実UIで、loopbackの別タブから合成member/admin/visitorのHttpOnly Cookieを切り替え、既存Better Auth形式のlocalStorage通知を発行した。共有ページへテスト側でイベントをdispatchせず、実storageイベントとCookie／Serverアクセス再確認を通した。Egoの入力操作がvisibility変更を繰り返すためChromeを使用。

英語PCでmember→admin→memberの未送信チャット下書き破棄、戻ったmemberから新しい質問1回の送信、adminへ切替時のmemberの質問／回答破棄を確認。QAもadmin→visitor→adminで未送信のタイトル・詳細が復活せず、再び開いたフォームが空で投稿無効になることを確認した。QA書込みは行っていない。ログのstreamは新しい質問1回だけで、共有キーqueryとcourse_idも確認。

証拠・再現手順は `browser-owner/README.md`。実バックエンド、送信待ち／stream中の切替、QA書込み、他言語／端末の全操作、実BFCache等の全面受け入れとは区別。本番コード変更なし、fixture構文検査とブラウザー操作を実行した。前段d5972c04の[CI 46373704883](https://github.com/videoq-jp/videoq/actions/runs/46373704883)はhead SHAを照合して成功を記録（`ci-d5972c04.json`）。今回の後続fixtureや全未完了項目のCIと読み替えない。

## 回答生成中の所有者切替（英語PC・Chrome）

前段と同じアプリ93baefdd buildで、合成SSEの最初のtext_deltaを表示してから別タブのCookie/storage通知でmember→adminへ変更した。旧Request signalのabort、旧質問と途中回答の破棄を観測。API側で遅いtail/doneを生成しても旧内容は復活せず、新しいadmin質問は別conversation_idで1回だけ送信され、元の合成回答を表示した。stream要求は各質問1回、合計2回で再送なし。

ReadableStream.cancel callbackは観測していない。生ログのtailDeliveredはAPIローカルのenqueueだけを示すため、fixtureソースの記録名をtailEnqueuedへ訂正し、生ログは改変していない。中止されたHTTP要求へ生成したtailのブラウザー到達や、未中止で届いた旧chunkの拒否の証明にはしない。別タブのfocus移動も伴うため、abort原因をblur/storageそれぞれへ分離してもいない。

証拠・再現手順・制限は `browser-stream-owner/README.md` と `verification.json`。本番コード変更なし、fixture構文検査と英語PC実操作を実施。送信待ちhandoff、QA書込み、実BFCache、その他の遅いFlight競合、日英全操作、実転送/CPU、CSV保存、残る#1816/#1820範囲は継続する。前段3779e242の[CI 46374547798](https://github.com/videoq-jp/videoq/actions/runs/46374547798)はhead SHAを照合し成功を `ci-3779e242.json` に保存。後続fixtureや全体受入の証明とはしない。

## 送信待ちhandoffの所有者切替（英語PC・Chrome）

member認可の実Flightを完成後に保留し、質問Enter後のdisabled入力を確認して別タブでadminへ変更。旧要求は中止され、旧質問は消えた。期限前の旧Flight解放後も旧質問streamは0件、新admin質問のみ1回送信され元の合成回答が表示された。証拠と再現は `browser-pending-owner/README.md`。中止済み要求の経路であり未中止の遅い配送を検証したものではない。本番コード変更なし。前段2a02a896のCI Success/Frontend各検査/CodeQL成功を確認。QA書込み、実BFCache、他の競合、日英全操作、実転送/CPU、CSV保存、親Issue範囲は引き続き未完了。

## 共有Q&Aの合成書込み（英語PC・Chrome）

質問/回答の通常投稿、保存後に応答を保留してmember→admin切替時の旧フォーム/選択破棄、同じadminの再認可Flight待ち中に書込みが成功した後の反映を実UIで確認。書込みはask1/reply4、各固有本文1回で再送なし。公開保存済みのmember回答はadminが開き直せば読めるがmember編集ボタンはない。再認可後の読取りは2回あり、重複読取り削減の証明にはしない。

詳細/再現/限界は `browser-qa-write/README.md` とログ/AX/PNG。qa-pauseという途中ケースは単なる別タブ見出しクリックで再認可を観測しなかったため、一時停止の証明から除外。別ケースqa-readmitで実storage通知/保留access Flight/Loadingを確認した。本番コード変更なし。実DB/認証、全書込操作/失敗、実BFCache、日英全操作、実転送/CPU、CSV、#1816/#1820全体は継続。

## 実BFCache復帰の不具合と修正

固定af8b5201（アプリ93baefdd build）で同じ文書のpagehide/pageshow両persisted=trueを観測したが、許可共有ページの復帰後に共有エラーとなった。React render boundaryが捕捉したAbortErrorのstackはrouter.revalidate→共有pageshow handler。復帰visibilitychangeとpageshowの各checkがRouterの進行中Flightをabortしていた。

固定bc667f51で同じ復帰に属するvisibility/pageshow/focusは進行中checkを共有するよう修正。新たなsuspend/認証通知の再検証、失敗時の非表示、新しいServer snapshotによる再表示は維持し、AbortErrorの一律無視は行っていない。関連13テスト、型、変更Lint、RSC build、静的JS回帰予算成功。共有JA149883/EN149508で150000以内（実転送/CPUではない）。

修正後、許可維持と離脱中の共有失効は各々新しい文書で実BFCache復帰が成立。許可は元の動画/概要/入力へ復帰、失効は再確認後の共有エラーでvideo/input DOM0。member下書き入力→離脱中admin切替→戻るは旧下書きなしだが、ブラウザーがno-store/JS networkを理由にBFCacheを使わず再読込したため、BFCache内所有者変更の受入にはしない。詳細/固定SHA/probe/除外ケース/画像は `browser-bfcache/README.md`。前段af8b5201 CI成功を保存。全体未完了。

## 古い実Flight本文の実配送とnonce拒否

4df00195 buildの英語PCで、実rendererの前のvideo8選択応答Aを保存し、新nonceの生きた要求Bへ遅れて返すstale-cache再現を実施。Bはaborted=false/response finish=true。ブラウザーの応答clone全量読取後に8569bytes/SHA256一致、要求nonce=B/配送本文nonce=Aを記録し、実配送をNode enqueueと区別した。

画面は動画/概要を採用せず元のエラー/Retry。新nonceでRetryすると正常なcontrols/概要へ戻った。元要求Aそのものの未中止遅延配送ではなく、古い本文を別の生きた要求へ返した実験。全フレーム監視/DOM数/日英全操作/複合競合を主張しない。証拠と再現は `browser-replayed-flight/README.md`。本番コード変更なし、fixture構文3件成功。4df00195 CI Success成功を確認。実転送CPU等と全体受入は未完了。
