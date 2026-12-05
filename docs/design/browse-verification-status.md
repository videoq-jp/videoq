# 閲覧UIの検証状況

> 2026-12-05方針訂正: 本番はSPA、RSCは不採用。RSC専用変更はcbb72d60でmainへ戻した。以下のRSCの記述・証拠は履歴であり、現リリースの要件やSPA検証結果にはしない。現在の必須条件は[最終確認ゲート](dads-browse-final-gates.md)を優先する。

2026-12-05時点。対象は #1909・#1910・#1911・#1912・#1897・#1898、PR #1913。実装・検証・本番公開は別の状態として扱う。完了条件は [最終確認ゲート](dads-browse-final-gates.md) を維持し、この文書で縮小しない。

## 最新のローカル検証

398780c2までの製品変更を、指定Node26.14.0で統合検査した。後続8296dd04のリンク修正は下段の個別検査と区別し、この全体成功を自動で引き継がない。

| 検査 | 最新の結果 |
| --- | --- |
| 単体・カバレッジ | 228ファイル・2,392件成功。Statements93.69%、Branches88.01%、Functions91.45%、Lines96.49%。除外・しきい値を維持 |
| Storybook | 67ファイル・921件成功。既定タイムアウトとa11y設定を維持 |
| 型・全体Lint・通常SPAビルド | 全成功。単体終了後に実行し、一時TSファイルとの競合を避けた |
| JS予算 | 指定版のNodeで11経路すべて既存上限内。dashboard／video-library407,730bytes、admin423,158bytes。150,000bytes目標は未達 |

ログは `/tmp/videoq-spa-courses-final-{coverage,story,types,lint,build,budget}.log`。このローカル成功をリモートCIや本番配信の結果とはしない。

### 8b584a7aまでの部分検証

8b584a7aで、CIのJS容量失敗へ対応した。指定Node26.14.0で関連単体35件・Storybook112件、型検査・通常SPAビルド・既存11経路のJS予算が成功し、対象Lintも成功。全体2,385件・921件は下記21075c67までの履歴であり、この追加変更の全体実行結果へは読み替えない。

### 21075c67までの全体検証

18d747caの製品変更と、一覧失敗案内に追従したApp navigation／Storybookの期待値修正を含む全体検査が成功した。

| 検査 | 最新の結果 |
| --- | --- |
| 単体・カバレッジ | 227ファイル・2,385件成功。Statements93.70%、Branches88.02%、Functions91.45%、Lines96.48%。除外・しきい値は変更していない |
| Storybook | 67ファイル・921件成功。既定のタイムアウトとa11y設定を維持 |
| 型・全体Lint・通常SPAビルド | 全成功 |
| JS予算 | 既存11経路すべて成功。dashboard／video-library416,753bytes、admin421,684bytes。150,000bytes目標は未達 |

ログは `/tmp/videoq-spa-retry-final-{coverage-fixed,story-fixed,types,lint,build,budget}.log`。最初の全体検査は、利用者向け案内へ変更した一覧の失敗表示に対し、App navigationとFailedLibrary Storyが生のAPIエラーを探して各1件失敗した。名前付き結果region内のalertと翻訳済み案内、生エラーの非表示を確認する検査へ直し、既存のナビゲーション維持・移動の検査は残して、全体を再実行した。テスト中に生成される一時TSファイルと競合しないよう、単体終了後に型・ビルドを実行した。

RSC／serverの機能ソースはmainとの差分なし。残存RSCの既存操作契約テストだけfixtureの差分を保持する。チャット専用コンポーネントとuseChatには差分がないが、共有シェルの最終回帰全体の証明とはしない。リモートc25ae363のCI47501606497とCodeQLは成功済みであり、この後のローカル変更のCIとは区別する。

### SPA方針へ整理した時点の全体検査

b4f1eacaの全体検査も成功した。

| 検査 | 現在の結果 |
| --- | --- |
| 単体全体 | 226ファイル・2,363件成功。RSC専用の追加機能・テストをmainへ戻したため、以前の2,387件とは集合が異なる。削除した検査をSPAの確認済み件数に算入しない |
| Storybook全体 | 67ファイル・921件成功。a11yの既定設定・既存タイムアウトは変更していない |
| 型・Lint・SPAビルド・JS予算 | 全成功。video-library 415,945 bytes、admin 421,192 bytesで既存上限内。150,000 bytes目標を達成した結果ではない |

ログは `/tmp/videoq-spa-scope-{unit-final,story,types-final,lint,build,budget}.log`。最新のカバレッジ率は再計測しておらず、過去の率を引き継がない。最初の全体実行ではSPA検索テストのRSC依存と、旧rendererテストの新toolbarへの結合で3件失敗。SPA検索のfixtureをSPAの更新・リセット契約に合わせ、旧renderer側は既存の委譲イベントだけを検査するfixtureへ分離してから、全体を再実行した。検索文保持・条件保持・全解除・履歴・旧委譲の検査は維持した。

本番のSPA経路はWorkerのapp-shellとnginxのapp-shell.html。RSC機能コード・serverコード・RSC固有ビルド／HTTPスクリプトはmainと一致する。型互換性のため既存の未配信sort triggerと旧optional propsを保持し、配信経路を増やしていない。関連6件のIssueもSPA前提へ修正した。

### 方針訂正前の検証履歴

検証対象HEADは0272bc17。タグ管理の文字サイズ修正と、初回ガイド取得失敗のアイコン名修正を含めて再実行した。

| 検査 | 結果・範囲 |
| --- | --- |
| Web全体・カバレッジ | 228ファイル・2,387テスト成功。レポーター表示はLines 96.20%、Statements 93.50%、Branches 87.70%、Functions 91.18%。除外・しきい値は変更していない |
| Storybook全体 | 67ファイル・921テスト成功。a11yの既定todo・一部errorは変更せず、実機や全DADS仕様の代わりにしない |
| 型・Lint・ビルド・予算 | Web型検査、全体Lint、通常SPA／RSCビルドと11経路の既存JS予算が成功。video-libraryは415,774 bytes、adminは421,151 bytes。150,000 bytesの目標は未達 |
| HTTP | 修正後のRSCビルドでNode HTTP／fixture26件成功。10経路の独立描画は今回再実行していない |

ログは `/tmp/videoq-final-027-{coverage,story,types,lint,build,budget}.log` と `/tmp/videoq-guide-error-{rsc,http}.log`。全体カバレッジ終了後に型検査・Lint・SPAビルドを実行し、検査用一時ファイルの競合を避けた。リモート27f69b42のCI結果とは区別し、このローカル成功だけで公開しない。

ページ内フォーム4経路のキャンセル表示をtextへ揃える後続修正は、関連Storybook92件・型検査・対象Lintが成功。これは上表の全体検査後の変更であり、ボタンの優先度・配置の残件は[照合記録](dads-browse-review.md)に残す。

その後、閲覧のフォーム起動ボタン・折畳みガイドをoutlineへ統一し、タグ作成中の動画送信もoutlineとして、solidを確定操作へ集中させた。VideoUploadModal 36件とAppDesign 89件、型検査・対象Lint・通常SPA／RSCビルド・11経路JS予算・Node HTTP26件が成功。ログは `/tmp/videoq-browse-priority-{story,app-story,types,lint,build,budget,rsc,http}.log`。上表の全体検査をこれら後続のスタイル変更へ拡張しない。

### 直前の統合検査

検証対象HEADはe2b21cbe、最後の製品ソース変更は71a724d0。前回失敗した全体実行の成功件数を合算せず、修正後に全体を再実行した。

| 検査 | 結果・範囲 |
| --- | --- |
| Web全体・カバレッジ | 227ファイル・2,385テスト成功。Lines 96.28%（6,683/6,941）、Statements 93.58%、Branches 87.85%、Functions 91.24%。既存の除外・しきい値は変更していない |
| Storybook全体 | 同じHEADで67ファイル・921テスト成功。既定のa11yはtodo、一部ページはerror。この成功だけで全画面・全状態の完全準拠とは判定しない |
| 型・Lint・ビルド・HTTP | 型検査、全体Lint、通常SPA／RSCビルド、既存11経路のJS予算、Node HTTP／fixture26件が成功。10経路の独立描画検査は今回再実行していない。150,000 bytesのJS削減目標は未達 |

記録は `/tmp/videoq-integrated-final-{coverage,story,types,lint,build,budget,rsc,node}.log`。Web全体のカバレッジ実行後に型検査・ビルドを実行し、一時的なESLintテスト用ファイルとの競合を避けた。前の全体実行で発生したDesignReviewタイムアウトは、設定を緩めず今回の全体再実行でも成功した。単発成功を原因分析完了とは扱わない。

この統合検査以後、ページ内タグ管理の名前表示を14pxから16N170へ変更した。関連単体22件・タグ管理Storybook30件、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算が成功。長い和英の名前を含むスマホStoryで16px／27.2pxと横幅の維持を確認した。記録は `/tmp/videoq-tag-identity-{unit,story,types,lint,build,budget,rsc}.log`。この後続の局所変更を含む全体検査は冒頭0272bc17で完了した。タグ管理の実RSC再撮影はまだ行っていない。

## 最新SPAの実変換・中止・失敗後再試行

c25ae363の通常SPAビルドで、JA／EN × 390／1440pxの4条件ずつ、実変換の中止と送信失敗後の再試行を確認した。実pathnameとhtml langが一致する。前の確認で保存された英語表示の設定があったため、公式の言語メニューから日本語へ切り替えて開始した。APIはループバックの検証用予約・PUT・確定・タグ付与で、実バックエンドやRSCレンダラーは使用していない。

- [実変換の中止・再送4条件](browse-spa-compression-cancel-audit.json): 60秒・1280×720・30fpsのMP4をWorker／WebCodecsで変換し、1〜2%で中止。予約・PUT・確定・タグ付与は0件、元のファイルと入力・品質・タグを保持し、OPFSのmp4／crswapが処理前の一覧へ戻った。そのまま再送すると各要求が1回ずつ成功し、フォームが閉じた。受信出力はffprobeでH.264・60秒・1800フレームを確認した。
- [送信失敗・再送4条件](browse-spa-file-form-audit.json): 2秒のVP9 WebMを実変換して署名URLへのPUTを500にした。待機中のreadonly・理由・本文の選択値・FileList保持、送信→キャンセルのTab順、全制限ボタンのEnter／Space／click拒否を確認。失敗後は元のFileList・タイトル・複数行説明・言語・720p・Researchタグを保持し、ファイルを再選択せず再送が成功した。OPFSも処理前へ戻った。受信出力はH.264・320×180・12fps・2秒。1931→6241bytesとなる小さい入力のため、容量削減の証明にはしない。

[英語390pxの中止後](spa-compression-canceled-en-390.png)と[送信失敗後](spa-file-failed-en-390.png)を保存・目視した。専用ブラウザーとサーバーは終了した。本番ストレージ・永続化・文字起こし、音声トラック、大容量・容量不足・decoder停止・実端末の証拠へ拡張しない。この確認後、署名URLへの送信失敗の案内は後段3da964beで修正した。

## 送信失敗の利用者向け案内

3da964beで、署名URLへの送信失敗をUPLOAD_TRANSFER_FAILEDとして識別し、画面では日英の「入力とファイルを保持している」「接続を確認して再試行する」案内へ対応付けた。HTTP status等の診断情報はエラー内部に残す。分割送信の既存retryable判定・上限・中止処理は維持し、エラー型に共通の識別コードを持たせた。未知の業務エラーを一律にこの案内へ置き換えていない。

関連API・分割送信・実アップロードフックの単体89件、Web型検査・対象Lint、通常SPAビルドと既存11経路のJS予算が成功。HTTP403／500・通信error・abortの識別、変換結果のdisposeと元ファイルの保持・明示再送を検査した。ログは `/tmp/videoq-transfer-guidance-{unit,types,lint,build,budget}.log`。この後続修正を含む全体カバレッジ・Storybook全体は未実行で、先の2,363件へ件数を足さない。

ビルド済みSPAのJA／EN × 390／1440pxでPUTを500にし、rawのstatus表示が出ず、それぞれの翻訳に一致する案内を確認した。元FileList、タイトル・複数行説明・言語・720p・タグを保って再送すると成功し、OPFSも処理前の一覧へ戻った。[4条件の結果](browse-spa-transfer-guidance-audit.json)と[英語390px](spa-transfer-guidance-en-390.png)を保存・目視した。実pathname・langを照合し、横はみ出しなし。実通信断・ブラウザーでの分割送信・本番永続化の証明にはしない。専用ブラウザーと検証サーバーは終了した。

## 初回読み込みの件数表示

SPAの初回取得ではuseVideosの既定totalCount=0が見出し下に出て、応答前に「0本」と読める経路があった。認証／一覧の取得中は「動画の件数を確認しています」、取得失敗で一覧データがない場合は件数取得不能の案内とし、確定した件数と分けた。既に一覧データがある状態では保持した件数を使う。空状態は従来どおり取得成功時だけ表示する。

修正前に取得待ち・初回失敗の2ケースが失敗することを確認し、修正後は関連単体25件・AppDesign Storybook89件、Web型検査・対象Lint・通常SPAビルド・11経路の既存JS予算が成功した。ログは `/tmp/videoq-library-count-{before,unit,story,types,lint,build,budget}.log`。取得待ち・失敗の個別表示は単体の状態検証であり、AppDesign89件すべてがこの遅延状態を検査しているという意味ではない。最終SPAでの明示的な一覧再取得・待機時のフォーカスなどの照合は継続する。

## SPAの動画一覧の再取得

SPAの取得失敗表示に明示的な再試行がなかったため、動画結果region内へ再取得操作を追加した。初回失敗ではrefetch、追加ページだけの失敗ではfetchNextPageを呼ぶ。後者では既存VideoListを同じ位置に残す。取得中はボタンと理由へフォーカスでき、aria-disabled・in-flight guardで二重送信を拒否する。初回のerrorが取得開始時に消えても、完了まで再試行操作を保持して偽の空状態へ切り替えない。

成功後は、操作位置が再試行ボタンまたはbodyに残っていた場合だけ名前付き結果regionへ移し、固定ヘッダー分の余白を付けて表示する。再失敗では再試行ボタンへ戻る。待機中に外側へ移った場合はそのフォーカスを保持する。通知は上流のrawエラーではなく日英の取得失敗案内とする。URL・検索文・選択条件の更新をこの処理で行わない。

関連単体30件・AppDesign Storybook89件、Web型検査・対象Lint・通常SPAビルド・11経路JS予算が成功。追加単体5条件で初回／追加ページの成功・再失敗、外へ移ったフォーカス、二重要求なし、既存カードDOM保持を検査した。初回テストでガイド側の同名再試行ボタンにも一致したため、結果region内へ限定して再実行した。ログは `/tmp/videoq-library-retry-{unit,story,types,lint,build,budget}.log`。実query・実ブラウザーでの応答保留と復帰、全体テスト・実読み上げは後続の確認として残す。

## SPA再取得の実ブラウザー確認と未解決の位置問題

f30c8a61の通常SPAでJA／EN×390／1440px×初回／追加ページ×成功／再失敗／外側フォーカスの24条件を実行した。検証APIの応答を実際に保留・失敗させ、初回は0→24件、追加ページは24件を保持して48件へ復旧、再失敗では再試行ボタン、外側へ移った場合はアップロードの入力欄と文面を保持した。待機中のEnter／Space／clickで要求が増えず、URL・実lang・先頭カードDOM・横幅も維持した。最初の検証用APIはoffsetだけを見て追加ページを失敗にできなかったため、実通信で確認したcursorへ対応させて24条件を再実行した。

ただし、PCの復旧後に結果regionの先頭が固定ヘッダーへ重なる観測があった。より厳しい再計測でもJA・1440px・追加ページ成功時に、regionはフォーカス済みでtop=-88.921875px、ヘッダー下端100.890625pxとなり、安定した非重複の条件を満たさなかった。別の単独再現ではtop218.078125pxで重ならなかったため、原因は未確定である。スクロール入力・レイアウト更新・スクロールアンカーなどの切り分けを継続する。スタイルの指定値だけで解決済みにはしない。

[24条件と未解決事項](browse-spa-list-retry-audit.json)、[英語390pxの再失敗](spa-list-retry-failed-en-390.png)、[英語390pxの復旧後](spa-list-retry-success-en-390.png)、[日本語1440pxの重なり](spa-list-retry-overlap-ja-1440.png)を保存・目視した。データ復旧の証拠と、復旧位置の未達を区別し、再試行全体の完了・DADS準拠とは報告しない。検証用APIであり本番への送信はしていない。問題調査のため専用ブラウザーと検証サーバーを継続使用中。

## 以前の統合・個別検証

検証対象のHEADは702c04b9、最後の製品ソース変更は0b4e9531。以下の成功を、異なるコミットでの成功件数の合算で表していない。HTTP検査のナビゲーション名1件は、この検証後に旧名から現在のPrimary navigationへ更新し、26件を再実行した。製品ソースは変更していない。

| 検査 | 結果・範囲 |
| --- | --- |
| Web全体・カバレッジ | 227ファイル、2,382テスト成功。Lines 96.34%（6,676/6,929）、Statements 93.66%、Branches 87.66%、Functions 91.26%。既存の除外・しきい値は変更していない |
| Storybook全体 | 同じ製品ソースで67ファイル・916テスト成功。a11yの既定はtodo、一部のページはerror指定であり、この全体成功を全画面の完全準拠と解釈しない |
| 型検査・全体Lint・通常ビルド・予算・HTTP | 型検査、全体Lint、通常SPA／RSCビルド、11経路の既存JS予算、Node HTTP／fixture26テストがすべて成功。10経路の独立描画検査は今回再実行していない。150,000 bytesのJS目標を達成したという意味ではない |

ローカルの記録は `/tmp/videoq-final-702-{coverage,story,types,lint,build,budget,rsc}.log` と `/tmp/videoq-final-702-node-fixed.log`。最初のHTTP検査は旧名の期待値で25/26件だったため、その失敗を修正前の記録として区別する。

この全体検査後、動画カードの代替画像アイコンを閲覧画面だけ濃い色へ変更した。関連単体18件・VideoCard Storybook16件（1件追加）・型検査・対象Lint・通常SPA／RSCビルド・11経路の既存JS予算・Node HTTP26件が成功。ログは `/tmp/videoq-icon-contrast-{unit,story,types,lint,build,budget,rsc,node}.log`。この後続変更を含む全体Storybook917件の再実行はまだしていない。配色の根拠と適用境界は[基本デザイン照合](dads-browse-foundations-review.md)に記録した。

さらに、ページ内フォームの項目エラー7箇所を静的な説明に変更し、入力との関連付けを維持した。関連単体72件・Storybook118件、型検査・全体Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。ログは `/tmp/videoq-static-field-errors-all-unit-fixed.log`、`/tmp/videoq-static-field-errors-all-story-final.log`、`/tmp/videoq-static-field-errors-all-{types,lint}.log`、`/tmp/videoq-static-field-errors-{build,budget,rsc,node}.log`。初回のテスト更新では実在しない翻訳キーと旧alert期待値が残っていたため、実装のキーと説明の関連付けへ訂正して再実行した。実読み上げ、maxlength・disabledを含む全入力仕様への対応完了とは扱わない。

ページ内タグ作成・名前変更はmaxlengthで切り捨てず、保存時に50文字上限と超過文字数を説明する方式へ変更した。関連単体21件、Storybook47件、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。記録は `/tmp/videoq-tag-length-{unit,types,lint,build,budget,rsc,node}.log` と `/tmp/videoq-tag-length-story-final.log`。52文字の貼り付け保持・未送信・説明・訂正後保存を検証。動画タイトル・講座名・処理中disabledと実IMEは引き続き未達である。

その後、ページ内のファイル／YouTubeタイトルと講座名も、maxlengthで切り捨てず送信時に255上限・超過数を説明する方式へ変更した。関連単体51件・Storybook71件、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。記録は `/tmp/videoq-title-length-{unit,story,types,lint,build,budget,rsc,node}.log`。260文字の貼り付け保持とAPI未送信、YouTube／講座の訂正後送信を検証した。これで上段のタイトル・講座名のmaxlength対応を補うが、処理中のdisabledと実IMEは未達のままである。

タグ作成・名前変更・講座作成のページ内テキスト入力は、保存中にreadonly・編集不可表示・理由・点線境界を使う方式へ変更した。関連単体39件、Storybook63件（講座の保存中1件追加）、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。記録は `/tmp/videoq-saving-readonly-{unit,story,types,build,budget,rsc,node}.log` と `/tmp/videoq-saving-readonly-lint-fixed.log`。最初のLintでStoryの不要な型アサーション1件を検出し、型引数へ訂正した。実Chromiumでフォーカス可能・値保持・点線境界・理由・Enterで追加送信しないことを確認。アップロード・選択部品・ボタンの処理中制御は引き続き未完了である。

ページ内アップロードのテキスト入力も処理中readonlyへ変更した。関連単体33件・Storybook58件（ファイル／YouTubeの処理中2件追加）、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。記録は `/tmp/videoq-upload-readonly-{unit,story,types,lint,build,budget,rsc,node}.log`。実Chromiumで理由・フォーカス・値保持・点線境界・Enterで追加送信しないことを検証。ファイル入力、言語・品質・色・タグの選択、操作ボタンと実機・実読み上げの確認は残る。

処理中の言語・品質・タグ作成の色は、選択済みの値と理由を本文で示す構成へ変更した。関連単体33件・Storybook75件、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。ログは `/tmp/videoq-processing-choices-unit-final.log`、`/tmp/videoq-processing-choices-story-fixed.log` と `/tmp/videoq-processing-choices-{types,lint,build,budget,rsc,node}.log`。最初のStorybookでは新しい言語regionにより名前なしregion取得が曖昧になったため、アップロードフォームの名前を指定して検証した。言語の処理後の選択UI復帰も単体で確認。ファイル入力・タグ選択・操作ボタンと実機の残件は維持する。

処理中のファイル名・タグ選択も本文表示へ変更した。実フックを含む単体68件・Storybook72件、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。ログは `/tmp/videoq-pending-selection-unit-verified.log`、`/tmp/videoq-pending-selection-story-final.log`、`/tmp/videoq-pending-selection-types-final.log` と `/tmp/videoq-pending-selection-{lint,build,budget,rsc,node}.log`。追加した元ファイル名の公開プロパティに合わせてフックの戻り型とfixtureも更新した。元ファイル入力は非表示でDOMとFileListを保持し、処理後の再試行を妨げない。タグ未選択と選択した名前の取得不能を区別し、処理後は保持したIDで選択UIへ戻る。操作ボタン・実機・読み上げの残件は維持する。

タグ作成・管理・講座作成のページ内操作ボタンは、制限時もTab順を保ち理由を参照できるaria-disabledへ変更した。関連単体39件・Storybook63件、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。ログは `/tmp/videoq-focusable-actions-{unit,types,lint,build,budget,rsc,node}.log` と `/tmp/videoq-focusable-actions-story-fixed.log`。作成のTab順、管理の入力→保存のTab移動と全制限ボタンのフォーカス・tabIndex、Enter／Space／button.click()で追加実行しないことを確認。最初の管理Storyは編集中の行が先頭と仮定していたため、実際の行順序に合わせて検証した。アップロードの操作ボタンと実機・読み上げは残る。

ページ内アップロードの方式切り替え・キャンセル・送信も、制限時にaria-disabledと理由を持ちTab順を保つ構成へ変更した。圧縮の中止は使用できる状態を維持。関連単体74件・Storybook66件（ページ内圧縮中止1件追加）、型検査・対象Lint・通常SPA／RSCビルド・既存11経路のJS予算・Node HTTP26件が成功。ログは `/tmp/videoq-upload-actions-{unit,types,lint,build,budget,rsc,node}.log` と `/tmp/videoq-upload-actions-story-fixed.log`。説明欄→キャンセル→送信のTab順、理由、Enter／Space／button.click()で再送・方式変更・閉じるを起こさないこと、圧縮中止後のタイトル保持を確認。最初の新規Storyは従来モーダル用のタイトルラベルを参照したため、ページ内表示のラベルへ訂正した。全体検査と実機・読み上げは別途残る。

## 実ブラウザーの証拠

| 製品ソース | 範囲と記録 | 検証の限界 |
| --- | --- | --- |
| ad61f339 | SPA／RSC×2画面×日英×7幅の通常56条件、長文・空状態等48条件。[RSC](browse-width-matrix.json)・[SPA](browse-spa-width-matrix.json)・[追加データ条件](browse-data-scenarios.json) | 実pathname・lang・scrollYを照合。横はみ出し・ヘッダー操作の重なりなし。動画カードの状態・タグ432サンプルは16px。長い動画題名の全文には縦スクロールが必要 |
| c7302c64 | [タグ絞り込み8条件](browse-tag-checkbox-audit.json)。SPA／RSC・日英・320／1440pxでラベルクリック・Space・未送信検索文とURL保持 | 後続の状態／タグ文字サイズ変更とは検証対象を区別する |
| 3c8dcf6d | [講座再試行6条件](course-retry-focus-audit.json)。日本語1440px・英語390pxで成功・再失敗・待機中のShift+Tabによるフォーカス移動 | 実ブラウザーでは初回取得のポインター再試行を確認。追加ページの再試行は単体テストの証拠。背景タブのセッション再確認は完了を待ち、安全機構を変更していない |
| aa61fad7 | [axe-core 4.13.0の40条件](browse-final-accessibility-audit.json)。SPA／RSC・日英・320／1440px、通常16・フィルター8・メニュー16条件 | 違反0件。メニュー16条件のcolor-contrast incompleteは保持し、確認済みへ読み替えない。修正前はPCメニュー8条件でlandmark-unique違反があった |
| aa61fad7 | [メニューの重なり290件の切り分け](browse-menu-overlap-review.json) | 全対象・祖先の配色／合成指定は開閉で同一。確認点126件は不透明メニュー、164件は完全透明の外側領域の下。静止状態のこの条件で新たなコントラスト不足とは判定しないが、axeのincompleteは保持する |
| aa61fad7 | [共有チャットの前後比較](browse-chat-boundary-audit.json)。390／1440px、入力・タブ切り替え・画像4枚を照合 | e2dc42b3のDescriptionブランチとの比較であり、純粋なmainビルドとの比較ではない。入力欄・タブの矩形が一致し、入力を保持。実送信のブラウザー操作は行っていない |
| 0b4e9531 | [RSC追加読込の8条件](browse-rsc-loading-audit.json)。動画／講座・日英・390／1440pxで応答を保留・再開 | 待機中は24件・処理名付き静止インジケーター・statusを保持。再開後48件、既存カードのDOMを保持し進捗は消える。フォーム島の準備状態・実読み上げの代替ではない |
| d14616d3 | [説明欄のドラッグ拡大と60段落内のキーボード移動](dads-browse-foundations-review.md) | ローカルStorybookの390px。実IME・物理タッチの代替ではない |

実装と公式仕様の対応、その他の以前の操作検証は [基本デザイン照合](dads-browse-foundations-review.md) と [部品照合](dads-browse-review.md) を参照する。

27f69b42（製品ソース71a724d0）の通常RSCビルドで、YouTube登録フォームを[日英・390／1440pxの4条件](browse-rsc-upload-form-audit.json)で検証した。タイトル260文字を保持して255上限・超過5を案内し、過長時の登録要求は0回。訂正後はURL・タイトル・複数行説明をreadonlyで保持し、選択タグ名を本文表示。説明欄→キャンセルのTab移動、制限理由と全ボタンのEnter／Space／button.click()による再実行・方式変更・閉じるの阻止を確認した。失敗後は全入力・タグ選択を保持し、明示的な再試行の成功後にフォームが閉じる。登録要求は各条件2回、タグ付与要求は成功後の1回だけで、横はみ出しなし。

[日本語1440pxの処理中](images/rsc-upload-pending-ja-1440.png)・[英語390pxの登録失敗](images/rsc-upload-failed-en-390.png)を保存・目視した。検証スクリプトの送信対象が一覧検索の送信ボタンにも一致したため、YouTube URLを持つフォーム内へ限定して全4条件を再実行した。API応答はローカルfixtureで、実YouTubeの取得・永続化・文字起こし・本番への登録ではない。ファイルアップロード／圧縮、実IME・タッチ・読み上げの証拠へ拡張しない。専用ブラウザーとfixtureサーバーは終了した。

27f69b42（製品ソース71a724d0）の通常RSCビルドで、タグ名変更を[日英・390／1440pxの4条件](browse-rsc-tag-form-audit.json)で検証した。52文字を保持して50上限・超過2を静的な説明として関連付け、超過時は送信0回。訂正後はreadonly・点線境界・理由・入力→保存のTab移動を確認し、Enter／Space／button.click()で再実行・キャンセル・閉じる等が起きないことを照合した。失敗後も名前を保持し、明示的な再試行の成功後には並び替わった同じタグの名前変更ボタンへフォーカスが戻った。各条件の送信は初回失敗と成功した再試行の2回で、横はみ出しなし。

[英語390pxの保存中](images/rsc-tag-pending-en-390.png)・[日本語1440pxの保存成功](images/rsc-tag-success-ja-1440.png)を保存・目視した。実行前のテストスクリプトではfixtureのタグIDを取り違えていたため、実DOMで確認した名前変更inputを対象にして全4条件を再実行した。API応答はローカルfixtureで、実バックエンド永続化・本番データ変更・実IME・実タッチ・読み上げを証明するものではない。専用ブラウザーとfixtureサーバーは終了した。

27f69b42（製品ソース71a724d0）の通常RSCビルドで、講座作成を[日英・390／1440pxの4条件](browse-rsc-course-form-audit.json)で検証した。260文字を切り捨てず、255上限・超過5を静的な説明と関連付け、過長時の送信は0回。訂正後の応答を保留し、readonly・点線境界・制限理由・Tabでキャンセルへの到達・Enter／Space／button.click()による追加実行の阻止を確認した。失敗応答後は入力を保持して編集へ戻り、明示的な再試行で成功するとフォームが閉じた。各条件の送信は失敗した初回と成功した再試行の計2回。横はみ出しなし。

[日本語PCの保存中](images/rsc-course-pending-ja-1440.png)・[英語スマホの保存失敗](images/rsc-course-failed-en-390.png)を保存・目視した。API応答はローカルfixtureであり、実バックエンドの永続化・本番データ操作を検証したものではない。最初の検証はreadonly表示直後にAPI受信件数を読んだため早過ぎた。受信件数の条件を明示して4条件すべて再実行した。専用ブラウザーとfixtureサーバーは終了した。アップロード・タグ操作、実IME・実タッチ・読み上げの証拠へ拡張しない。

0b4e9531の通常RSCビルドで、アップロード／講座作成・日英・390／1440pxの[フォーム準備8条件](browse-rsc-island-loading-audit.json)も確認した。遅延モジュールの応答保留中は処理名付き静止インジケーターとstatusを表示し、既存24件と先頭カードDOMを保持。再開後は待機表示が消え、ページ内フォームへ切り替わった。role=dialogと横はみ出しはなかった。[英語390px](images/rsc-island-upload-390.png)・[日本語1440px](images/rsc-island-course-1440.png)の画像を保存した。

初回の検証スクリプトは講座の説明欄をtextareaと誤認して待機した。実装はinputのためセレクターを訂正して全8条件を再実行した。製品コードは変更していない。モジュール読込後のロケール準備だけを個別に遅延させた検証や実読み上げとは区別する。フォーム送信・実データ変更は行っていない。専用ブラウザーとfixtureサーバーは終了した。

### 実RSCの動画ファイル変換・失敗後の再試行

f6e46542の通常RSCビルドを使い、JA／EN × 390／1440pxの4条件で、実際のVP9 WebM（320×180、12fps、2秒、1931bytes）を選択し、ChromiumのWorker・WebCodecs・OPFSで変換した。署名URLの予約・PUT・確定・タグ付与はローカルの検証用APIで受信した。受信MP4は6241bytesで、ffprobeでもH.264／avc1、320×180、12fps、24フレーム、2秒を確認した。この小さい入力では出力サイズが増えるため、容量削減の証明とはしない。

送信待機中は元のfile inputノードとFileListを保持し、タイトル・説明を読み取り専用、選択中の品質・タグをテキストで提示した。フォーカス可能な操作不可ボタンのEnter／SpaceとDOM clickで追加送信・モード変更・閉じるが起きないことを確認。PUTを500で失敗させると同じファイル・タイトル・複数行説明・言語・720p設定・Researchタグが戻り、ファイルを再選択せず2回目の送信・確定・タグ付与が成功した。各ケースで失敗後・成功後ともOPFSの一時ファイルが処理前の一覧へ戻った。

記録: [4条件の結果と受信動画の解析](./browse-rsc-file-form-audit.json)、[日本語PCの待機中](./rsc-file-pending-ja-1440.png)、[英語スマホの失敗後](./rsc-file-failed-en-390.png)。本番ストレージ、バックエンド永続化、文字起こし、大容量・容量不足・実変換のキャンセル、実IME・タッチ・読み上げは今回の証拠に含めない。

### 実変換の中止と同じファイルでの再試行

f6e46542の通常RSCビルドで、合成した60秒・1280×720・30fpsのMP4を実際のWorker／WebCodecsへ渡し、JA／EN × 390／1440pxの4条件を確認した。進捗1〜2%で画面の「圧縮を中止／Stop compression」を押した。中止時にアップロード予約・PUT・確定・タグ付与はすべて0件。エラーalertではなく中止statusを表示し、元のfile input・FileList、タイトル、複数行説明、720p設定、選択タグを保持した。OPFSには変換中のmp4とChromiumのcrswapが観測されたが、中止後は処理前の一覧へ戻った。

そのまま同じファイルを再選択せず送信すると、各条件で予約・PUT・確定・タグ付与が1回ずつ成功し、フォームが閉じ、一時ファイルも消えた。受信した再試行出力のffprobeはH.264、1280×720、30fps、1800フレーム、60秒を示した。[4条件の記録](browse-rsc-compression-cancel-audit.json)と[英語390pxの中止後](rsc-compression-canceled-en-390.png)を保存した。

最初の検証スクリプトは変換中の一時ファイルがmp4だけと仮定し、crswapも存在したため失敗した。許容する新規名をUUID.mp4とそのcrswapに限定して修正し、処理後の完全な一覧復帰の検査は維持した。製品コードの変更は不要だった。この結果は検証用APIでの早期中止に限り、本番ストレージ・大容量・容量不足・停止したdecoderの5秒タイムアウト・実機入力の証拠ではない。

### 認証・所有者・キャッシュ境界の再照合

8ac1865e（製品ソースf6e46542）で、SessionBoundary・動画／講座ページ取得・LibraryResults／CourseResults・cacheInvalidationの単体6ファイル89件と、dashboard・video-library・library-guideのサーバー単体3ファイル23件を再実行し成功した。前者は所有者変更・期限切れ・BFCache／別タブ通知・応答順序の逆転・再試行・一覧の追加取得・キャッシュ更新を、後者は認証済みホームの転送、一覧の認証先行、所有講座だけの履歴取得を対象とする。既存の全体成功へ件数を加算しない。

同じ通常RSCビルドのNode HTTP26件も成功。実HTTPで認証失敗時の閉鎖、並行リクエストの認証・言語分離、HTML／Flightのprivate,no-store、ロケール・戻り先、ページングFlightの分離、共有アクセスの分離を確認する。APIは合成fixtureであり、本番APIの認可・実ブラウザーの全履歴遷移の証明ではない。ログは `/tmp/videoq-final-browse-boundary-{unit,http}.log` と `/tmp/videoq-final-browse-server-unit.log`。

差分比較の基準はローカルorigin/mainのc3b57e4fであり、最新mainとの比較完了とは扱わない。この基準との比較ではSessionBoundary・cacheInvalidation・components/chat本体に差分なし。追加したガイドデータはリクエスト単位のRPCを使用し、共有のアカウントキャッシュを追加していない。SPAのviewerはBrowseSearchProviderより前にreturnし、RSCの共通閲覧シェルは `/`・`/videos`・`/videos/courses` に限定される。設定・チャット全体の最終操作検証をこの部分確認で置き換えない。 その後origin/mainを取得し、最新6f92b0d1までの追加差分は#1919のワークフローだけで、apps/webに変更がないことも確認した。最新mainを実ビルドしてブラウザー比較したという意味ではない。

この照合中、ServerLibraryGuideの取得失敗バナーにiconLabel指定がなく、英語でもアイコン名が日本語になる不備を発見した。実サーバー翻訳とHTML描画を使う日英テストで英語だけ失敗することを確認してから、同じ翻訳の通知種別を渡すよう修正した。関連3ファイル9テスト、全体型検査と対象Lintが成功。新しいテストは再試行リンクの言語・クエリ保持と上流詳細の非表示も検査する。この局所修正後、通常RSCを再ビルドし、Node HTTP26件も再実行して成功した（`/tmp/videoq-guide-error-{rsc,http}.log`）。全体検査も冒頭0272bc17で成功したが、実読み上げは未確認。

### アップロード操作群のスマホ配置

a5a01a97でページ内アップロードの操作群を共通化した。DOMは送信→キャンセル、狭幅は同じ縦順、PCは送信を右・キャンセルを左に表示する。既定のモーダル表示は従来順を維持する。修正前は日英320／390pxでキャンセルの下に送信が折り返した。2列固定も試したが320pxで英語の単語が途中で割れたため採用しなかった。

通常RSCを再ビルドし、日英×320／390／1440px×アップロード／講座作成の12条件を確認した。各ボタンは幅96px以上・高さ48px以上で、横はみ出しなし。アップロードは狭幅で送信が上、PCで右となり、講座作成は今回の条件では横並びを維持した。実pathnameとhtmlのlang属性を照合し、[前後の観測値](browse-rsc-action-layout-audit.json)と[英語320pxの修正後](rsc-upload-actions-en-320.png)を保存した。修正前の8条件ではhtml langを記録できていなかったため、修正後の言語確認へ読み替えない。

関連Storybook59件、Web型検査、対象Lint、通常RSCビルドが成功。処理中のTab順は送信→キャンセルへ更新し、全制限ボタンのEnter／Space／click拒否は維持した。初回テストの一時的な100%ラベル指定はfixtureの進捗に一致せず失敗したため、フォームのsubmitボタンを対象に訂正して再実行した。ログは `/tmp/videoq-action-layout-{story-final,types,lint,rsc}.log`。この後続変更の全体検査・実機操作は未確認である。SPAの追加確認は次段を参照する。以前の実RSCファイル／YouTube処理中記録のTab順は修正前の証拠として区別する。

### 同じ製品ソースのSPA配置確認

a5a01a97の通常SPAビルド・11経路の既存JS予算と、同じ製品ソースのRSC HTTP26件が成功した。video-libraryは415,894 bytesで既存438,000 bytes以内、150,000 bytesの目標は未達。ログは `/tmp/videoq-action-layout-{build,budget,http}.log`。

SPAも日英×320／390／1440px×アップロード／講座作成の12条件を確認した。[観測値](browse-spa-action-layout-audit.json)は実pathnameとlang属性が一致し、横はみ出しなし。ボタンのラベル・幅・高さ・配色・下線・typeを同じ条件のRSC記録と照合し、12条件すべて一致した。アップロードは狭幅で送信→キャンセル、PCで送信が右、講座は2操作の横並びを維持する。[英語320px](spa-upload-actions-en-320.png)を目視し、英語の送信名を1行で確認した。ページ全体の縦位置が一致するという判定ではない。

検証APIは匿名の合成fixtureであり、本番送信・全状態・実端末・読み上げの証拠ではない。専用ブラウザーとサーバーは終了した。最新の配置変更を含む全体テスト・最終CI・全適用仕様の照合・実機確認・リリースは継続する。

### 見出し構造と設定の再試行

261fada4以後、閲覧ページ名と補足をhgroupでまとめ、設定の利用状況の再試行を処理中もフォーカスできるaria-disabledへ修正した。具体的な理由を日英で表示しdescribedbyで関連付け、busy guardと共通Buttonの活性化拒否を維持する。SettingsUsage／SettingsPage単体46件、SettingsPage／AppDesignのStorybook102件、Web型検査・対象Lintが成功した。待機中のフォーカス・標準clickで要求が増えないこと、成功後の復帰、外側フォーカスの維持を確認した。ログは `/tmp/videoq-usage-retry-{unit,story,types,lint}.log`。

見出しの公式節と使用箇所は[部品照合](dads-browse-review.md)へ追加した。この後続修正の全体テスト・SPA／RSC再ビルド・実読み上げの結果には拡張しない。

## CI・公開

27f69b42のCI 47496735784とCodeQL 47496735717は成功。PRのチェック一覧でも失敗・実行中は0件だった。この後のローカル修正と記録をまとめて送信し、新しいHEADのCIを別に確認する。Draft・本番未反映を維持する。

a95bf701のCI 47493864480とCodeQL 47493864414は成功。入力・処理中制御の追加修正はそれ以後のため、最終HEADのCI成功へ読み替えない。ローカルe2b21cbeの全体成功もリモートCIとは区別する。

71a724d0の統合検査では、実フックを使うタグ削除3件に旧native disabledの期待値、AppDesignの講座4件に旧maxlengthの期待値が残っていた。現在のaria-disabledとmaxlengthを持たない入力に合わせ、削除の待機中の閉じる阻止・失敗／成功後の復帰・再表示時のエラー消去は維持した。対象単体3件とAppDesign／DesignReviewの92 Storybookテストが成功。別途DesignReview Overviewのタイムアウトが全体実行で1件発生したが、同じタイムアウト設定の対象再実行は成功した。原因確定や最終全体成功とは扱わず、修正後の統合検査で再確認する。

d14616d3のCI 47486099443とCodeQL 47486099302は全成功。以前のe13703c7もCI 47483137205・CodeQL 47483137100が成功済み。これらの成功を後続コミットへ引き継がず、追加修正を含む最新HEADのCIはPR画面の該当実行を正とする。ローカル80715896の成功をリモートCI成功として扱わない。PRはDraft、本番未反映。

7a0eb1f1のCI 47489857608では、単体・カバレッジ・ビルド・型検査は成功したが、Storybookのナビゲーション5ケースが失敗した。aa61fad7で左ナビを主要ナビゲーションへ改名したのに、テストが旧名を探していたためである。料金ページの既存メニューとスマホの開閉メニューは旧名、閲覧のPC左ナビは新名として区別し、roleと現在地・遷移・DOM保持の検査を維持した。修正後の全67ファイル・914 Storybookテスト、型検査・対象Lintが成功した。製品のナビ名を元へ戻したり、名前による検査を削除したりはしていない。

## 未達の完了条件

- DADS公式の全該当節と、使用部品・独自上書き・全状態との照合を完了する。
- ネイティブ200%ズーム、実IME、実タッチ、実読み上げ、セーフエリア、ソフトウェアキーボードを確認する。viewport変更やAX・axeを代用の証明にしない。
- 最終変更を含むSPAの認証・所有権・キャッシュ・直リンク・履歴、およびチャット維持の証拠を統合して照合する。
- 最終HEADの必要CI、リリース承認、配信後確認を終える。別PRに対する承認を流用しない。

これらの条件が満たされるまで、対象Issueを閉じず、DADS完全準拠・公開完了とは報告しない。

### ネイティブズームの操作手段の再確認

104d09a7の時点で、ego-browserで確認できなかったネイティブズームについて通常ChromeのUI操作も試した。既存タブを変更せず、専用タブと`videoq-native-zoom.localhost:6029`のローカルStorybookを使用。OSアプリのウィンドウ取得は`cgWindowNotFound`で失敗した。タブのリセットと拡大ショートカットを送ったが、前後ともinnerWidth=1841・innerHeight=929・devicePixelRatio=1・visualViewport.scale=1で変化せず、ブラウザーUIの200%表示も観測できなかった。viewport縮小・CSS拡大・page scaleの変更は行っていない。

この試行は200%確認の成功ではなく、現状の操作手段の制約の確認として記録する。絶対倍率の初期値もUIで確認していない。専用タブへリセットを送り、今回作成したタブだけを閉じたことを確認した。上の200%ズームのゲートは未達のままである。

### 一覧復旧位置の慣性スクロール調査（継続中）

73882b1f以後の未公開修正で、即時scrollIntoViewを、100msスクロールと対象位置が変化しなくなるまで待つ処理へ変更した。フォーカスは即時に結果regionへ移し、新しいwheel／touchstart／pointerdown／keydown、ページ離脱・非表示、フォーカス離脱、アンマウントでは予約を中止する。

[修正前のイベント記録](spa-retry-scroll-trace.json)では、正しい位置へ一度移した後、追加の入力なしに慣性スクロールが続いて隠れた。検証ページだけのoverflow-anchor無効化でも再現したため、その指定は製品へ追加していない。[修正後PCの2回](spa-retry-scroll-trace-fixed.json)はtop218.078125px／ヘッダー下端100.890625px、[修正後英語390pxの2回](spa-retry-scroll-trace-mobile-fixed.json)はtop160.078125px／ヘッダー下端72pxだった。

ただし連続24条件の検査は英語390pxの追加ページ成功で停止した。停止後の観測ではカード72件・フォーカス済み、結果top36.078125px／ヘッダー下端100.890625pxで、非重複の条件を満たさなかった。日本語390pxの成功時にも48件から72件へ自動追加される観測があり、検査の待機条件と連続操作のレイアウト変化を切り分ける。単独4回の成功を全24条件の成功へ拡張しない。

関連単体37件、型検査・対象Lint・通常SPAビルドは成功。JS容量はdashboard417,188bytesで既存上限417,000bytesを188bytes超過した。予算値は変更していない。ログは `/tmp/videoq-retry-reveal-{unit,types,lint,build,budget}.log`。全体再検査と容量対応は未完了。リモートc25ae363のCodeQLは成功、CIのAPIが実行中、今回のローカル変更のCIではない。ブラウザーTask202と検証サーバーは調査を継続するため保持している。

### 一覧復旧位置の最終再計測と検証側の訂正

b7452856の通常SPAで、[日英×390／1440px×初回／追加ページ×成功／再失敗／外側フォーカスの24条件](browse-spa-list-retry-settled-audit.json)が成功した。成功8条件は、同じブラウザー呼出し内で実viewportと安定後の結果top・固定ヘッダー下端を記録した。390pxではtop160.078125px／下端72px、1440pxではtop218.078125px／下端100.890625pxで非重複。待機中の重複拒否、先頭カードDOM、URL・言語、再失敗のボタンフォーカス、外側入力の文面とフォーカス保持も維持した。[復旧後](spa-list-retry-success-en-390.png)と[再失敗](spa-list-retry-failed-en-390.png)を目視した。

前段の連続検査の停止は、復旧カード数を48件完全一致で待ったためだった。狭幅でsentinelが表示され続けると次ページも自動取得され、72件になり得る。待機条件を復旧した48件以上とし、既存カード保持・要求重複拒否・フォーカス・非重複の検査は残して全24条件を再実行した。停止後に別のego-browser呼出しで測った値はviewportが既定へ戻っており、390pxの失敗証拠にはできない。前段の「修正後にも重複した」という解釈を撤回する。修正前f30c8a61の同一呼出し内の重複と慣性の記録は引き続き有効である。

### 圧縮処理の遅延読込とJS予算

18d747caで、圧縮Workerの起動・OPFS操作コードを実ファイル圧縮時だけ動的importするよう分離した。対応可否判定は即時に保ち、import待ちの中止は保存領域やWorkerを割り当てる前に再確認する。単体39件、Web型・対象Lint・SPAビルドと11経路の既存JS予算が成功。dashboardは417,188→416,753bytesとなり417,000bytes上限以内へ戻った。150,000bytesの目標は未達である。ログは `/tmp/videoq-lazy-compression-{unit,types,lint,build,budget}.log`。

[実ファイルの失敗／再送4条件](browse-spa-lazy-compression-audit.json)で、通常SPAの初期表示では遅延module要求0件、圧縮後は1件を確認した。日英390／1440pxで実Worker・WebCodecs・OPFSを使い、PUT500の案内・入力とFileList保持・同じファイルの明示再送・OPFS掃除を確認した。入力は2秒の小さいWebMであり、大容量や容量削減、本番永続化の証明にはしない。

遅延読込後も、[60秒ファイルの中止／再送4条件](browse-spa-lazy-compression-cancel-audit.json)が成功した。実圧縮1〜2%で中止し、予約・PUT・確定0件、OPFS掃除・元FileListと文面・品質・タグ保持を確認。そのまま再送すると各要求1件で受理された。[英語390pxの中止後](spa-lazy-compression-canceled-en-390.png)を目視した。Task202と専用fixtureは終了した。実機・本番永続化の結果にはしない。

### 遅延moduleの読み込み失敗と同じファイルでの復旧

bccb58f3で、圧縮起動moduleのimport失敗を既存の日英の圧縮失敗案内へ対応付け、診断エラーはcauseに保持した。読み込み待ちに中止された場合はAbortErrorを優先し、中止を通信エラーへ読み替えない。Workerの処理中エラーの意味や既存の上限・中止処理は変更していない。

関連単体41件、型検査・対象Lint・通常SPAビルドと11経路の既存JS予算が成功。dashboard／video-library416,768bytes、admin421,693bytes。150,000bytesの目標は未達。ログは `/tmp/videoq-compression-load-failure-{unit,types,lint,build,budget}.log`。この追加分を含む全体カバレッジ・Storybookの再実行結果はなく、上の2,385件・921件の全体成功と区別する。

[通常SPAの日英390／1440pxの4条件](browse-spa-module-failure-audit.json)で、遅延moduleだけHTTP503にした。各文書のResourceTimingが503、表示は翻訳済み案内、同じFileオブジェクトと入力DOM・タイトル・説明を保持し、予約・PUTは0件、OPFSは処理前と一致した。moduleを正常へ戻し、ファイルを選び直さず明示再送すると実Worker／WebCodecsで変換し、各条件でPUT1件・確定1件が成功した。[英語390pxの案内](spa-module-failure-en-390.png)を目視した。

最初は検証用サーバーのmodule要求数を1件完全一致で求め、4条件目で停止した。modulepreload等を含む集計値は1〜2件となるため、現在文書のResourceTimingによる503確認と、実アップロードの0→1件を根拠に4条件を再実行した。要求数の集計を利用者の二重送信と混同しない。実機のオフライン・本番保存の証拠へ拡張しない。Task203と専用fixtureは終了した。

リモート21075c67のCI47505077615は実行中で、今回のローカル変更のCIではない。正常な実行を再起動せず、後続の変更をまとめて送信してから新しいHEADを検査する。

### CIの容量失敗・ランタイム差と登録フォームの遅延読込

リモート21075c67のCI47505077615のFrontend Buildは、dashboard417,747bytesが上限417,000bytesを超えて失敗した。主要JSのファイル名・サイズ・ハッシュはローカルの通常ビルドと一致した。CIログでNode26.14.0を確認し、ローカルの26.12.0／zlib1.2.12に対し、指定版26.14.0／zlib1.3.2.1-motley-9f9f52cを使って再検査した。直前までの「ローカルJS予算成功」は26.12上の成功で、CIの成功証拠にはならなかった。

同じ最新ビルドのファイルを読み込ませた[26.12の計測](browse-js-budget-node2612.json)はdashboard406,279bytes、[指定26.14の計測](browse-js-budget-node2614.json)は407,291bytesだった。対象のファイル集合は11経路すべて一致する。gzip実装の差が判定へ影響するため、以後の最終JS予算は.node-versionの指定版を使用する。上限・対象モジュール・gzipレベルは変更していない。

8b584a7aでは登録フォームのJSを初回表示時に読み込み、一度表示した後はコンポーネントを保持する。通常の閉じる操作のresetと、URL由来の閉じる／再表示における従来の寿命を維持し、圧縮中止時のFileListや下書きを捨てない。待機中は既存の名前付き進捗を表示する。指定26.14でdashboard／video-library407,291bytes、admin422,747bytesとなり、11経路が既存上限内。CIで失敗した旧ビルド417,747bytesから10,456bytes減、上限まで9,709bytesの余裕がある。動的コードは初回表示時に別途読み込むため、全操作の総転送量を同量削減したという意味ではない。150,000bytes目標は未達。

指定Node26.14の関連単体35件・Storybook112件、型検査・SPAビルド・11経路予算、対象Lintが成功。通常起動／URL起動、最初の表示前は未マウント、閉じる・再表示後も同じインスタンス、既存の送信・再試行を確認した。最初のLintはeffect内の同期state更新を検出したため、初回表示の状態だけを条件付きで記憶する形に直した。Lint抑制は追加していない。ログは `/tmp/videoq-upload-lazy-node2614-{unit,story-final,types,build,budget}.log` と `/tmp/videoq-upload-lazy-lint-final.log`。

[通常SPAの日英390／1440pxの4条件](browse-spa-lazy-upload-audit.json)では初期表示の登録フォームmodule要求0件、起動後1件を確認した。実変換・PUT500・元FileListと文面保持・明示再送・OPFS掃除も成功。[英語390pxの失敗後](spa-lazy-upload-failure-en-390.png)を目視した。Task204と専用fixtureは終了した。実機・本番保存の証拠へは拡張しない。

### 講座ドラッグの可視ラベルと日英の操作案内

9b9ef923で、ドラッグのGripアイコンに可視ラベルを併記し、上書きされていたDndKitの操作説明IDをactive時に維持した。説明・役割の補足と、開始／移動／範囲外／ドロップ／中止の通知を日英化。ドロップをサーバー保存成功とは案内しない。自身の上という開始直後の無変化は通知を増やさない。

指定Node26.14で関連単体18件・Storybook10件、型・対象Lint・SPAビルド・既存11経路のJS予算が成功。dashboard／video-library407,662bytes、admin423,126bytesで上限内、150,000bytes目標は未達。ログは `/tmp/videoq-course-drag-a11y-{unit,story-fixed,types,lint,build,budget}.log`。以前の全体2,385件・921件へ合算しない。

[アイコンの使用箇所別記録](dads-browse-icon-inventory.md)と通常SPAの8条件を追加した。実読み上げ・物理タッチ・ネイティブズームと全状態の色確認は未完了。Task205と専用fixtureは終了。リモート0a204f6cのCI47506002272はFrontend Buildを含む確認済みジョブが成功し、APIとImage securityが実行中、失敗0件だった。今回の後続変更のCIではない。

### 講座一覧の取得失敗・再試行とカード保持

398780c2で、講座一覧の再試行をフォーカス可能なaria-disabledにし、待機理由・busy状態・即時の重複拒否を追加した。初回／追加ページ／バックグラウンド再取得はuseVideoCoursesの既存の選択を維持する。APIの診断メッセージは利用者向けの日英案内へ置き換え、並べ替え保存のエラーとは別に表示する。待機中のエラー案内・ボタンと既存カードを保持し、成功後は名前付き結果region、再失敗は同じボタンへ復帰、一覧外へ移った入力のフォーカスを奪わない。成功後の表示位置は既存の慣性待ち処理を利用する。

初回・追加ページの成功／再失敗／外側入力、既存カードDOM、バックグラウンド再取得の要求cursorを含む関連単体30件、Storybook78件、指定Node26.14の型検査・対象Lint・SPAビルドと既存11経路JS予算が成功。dashboard／video-library407,730bytes、admin423,158bytes。150,000bytes目標は未達。ログは `/tmp/videoq-course-retry-{unit-final,story-final,types-final,lint-final,build-final,budget-final}.log`。全体テストはこのあと別途確認し、部分件数を足して全体成功にしない。

[通常SPAの日英×390／1440px×初回／追加ページ×成功／再失敗／外側入力の24条件](browse-spa-course-retry-audit.json)が成功した。初回0→24件、追加ページ24→30件、待機中のEnter／Space／clickで要求増加なし、同じボタン・先頭カードDOM・URLとlang、再失敗後と外側入力のフォーカス、復旧regionの安定時の非重複を確認した。[英語390pxの再失敗](spa-course-retry-failed-en-390.png)と[追加ページ復旧後](spa-course-retry-success-en-390.png)を保存・目視した。

最初の検証は講座名と説明の両方がtype=textだったため、一覧外入力の指定が曖昧で停止した。必須の講座名だけを指定して再開した。またPCの追加ページ失敗では、一覧の上に置いた再試行ボタンが固定ヘッダーの下へ隠れ、pointerがheaderに当たった。既存カードの後ろ、失敗した続きの位置へ案内と再試行を配置し、同じ24条件をすべて再実行した。操作を強制したりCSSでヘッダーを隠したりはしていない。

Task206と専用fixtureは終了した。合成APIの結果であり、本番の講座や並び順・物理タッチ・実読み上げ・ネイティブズームの証明にはしない。

### リンク状態・新規タブ案内・余白の照合

8296dd04で、カードのpointer押下中の反応を追加し、focus-visibleでは青＋黄色の組合せを維持した。設定のTranscriptAPIとMoodle案内リンクの新規タブ通知を日英化し、明示的なリンク名で語の連結を避けた。行先や業務処理は変更していない。

[公式節・使用箇所・状態の記録](dads-browse-link-spacing-review.md)へ、実ブラウザーの2幅のhover／pointer押下／focus、別文書への訪問と履歴で戻った前後の画像、2幅×grid／settingsの余白・リンク領域4条件を保存した。全領域の合格や実端末の証明とはしない。

関連単体49件・Storybook23件、指定Node26.14の型・対象Lint・SPAビルド・11経路JS予算が成功。dashboard／video-library407,782bytes、admin423,178bytes。150,000bytes目標は未達。ログは `/tmp/videoq-link-states-{unit-final,story-final,types-final,lint-final,build,budget}.log`。現在の後続変更を含む全体検査・CIは別途確認する。Task208を終了し、常設Storybookは維持した。

### 文字間隔と書体置換の追加確認

製品ソース581eb762の通常SPAで、[日英2幅5状態の20条件](browse-spa-typography-audit.json)を、通常／行高・段落間・字間・単語間の変更／serif置換の3設定で確認した。横はみ出し、ヘッダーの操作の重なり、対象のhidden／clipはみ出しなし。可視main操作の全配列と入力値、カード数を保持した。h1のCSS weightは700で、実描画faceもnative DevTools APIから記録した。[照合と検査範囲](dads-browse-typography-review.md)を参照する。全WCAG、ネイティブズーム、実機や実読み上げの完了とはしない。

0a204f6cのCI47506002272は全成功。保存済みの変更を581eb762へまとめて送信し、PR本文も更新した。新しいCI47508970171はフロントのテスト・Storybook・型／Lint・ビルド・カバレッジが成功、APIとImage securityが実行中で失敗0件だった。Frontend Buildの実ログでもdashboard／video-library407,782bytes、admin423,178bytesを確認し、指定Node26.14でのローカル計測と一致した。150,000bytes目標は未達である。

追加で新しいCIの完了済みジョブログを確認し、単体テスト228ファイル・2,392件、Storybook67ファイル・921件の全成功を確認した。CodeQL47508970271も成功。CI全体はAPIとImage securityの実行中であり、全成功や本番反映の完了とはしていない。

### Browse menu elevation follow-up (5e31c363)

The browse-only dropdown now uses the DADS shadow-1 token. AppNav Storybook 23 tests passed; normal SPA build under Node26.14.0 and all 11 existing JavaScript ceilings passed. Dashboard/video-library measured 407,777 bytes and admin 423,174 bytes; the 150,000-byte target remains unmet. Logs: `/tmp/videoq-menu-elevation-{story,spa-build,budget}.log`. Normal SPA English/Japanese at 390/1440px retained borders, transparent dismiss area, aligned header/menu edges, and Escape focus return; see `browse-menu-elevation-spa-audit.json`.

These commits are local pending the preceding remote CI47508970171. Its API job remains in the consumer-local ownership negative-control step. The CI workflow uses cancel-in-progress for the PR, so a new push would cancel that live run. Preserve its result before sending this follow-up. This is not final HEAD CI success, release approval, or production deployment.

### Keyboard switching between browse header panels

A new Chromium Storybook regression reproduced two simultaneously expanded panels: open All menus with Enter, focus Language, then Enter. Before the fix the menu retained aria-expanded=true (23 passed, the new case failed). Browse/sidebar trigger handlers now close the other panel before toggling their own; header mode used elsewhere is unchanged. Both switching directions and Escape focus return pass in Japanese and English, with all 25 AppNav stories successful. Node26.14 typecheck and targeted ESLint also succeeded. Logs: `/tmp/videoq-panel-switch-{before,final,types,lint}.log`. This is Storybook evidence; normal SPA follow-up and final HEAD CI are still required.

Normal SPA follow-up at 6a9ee430: [four observations](browse-panel-switch-spa-audit.json) cover Japanese/English at 1280/1440px. Keyboard Enter switching in both directions left only the intended panel mounted; Escape returned focus to Language or All menus, respectively. Unsubmitted search text and the route/locale were retained, with no horizontal overflow. These desktop widths expose both triggers; mobile uses language actions inside the main menu and is not counted as this panel-pair scenario. Node26.14 normal SPA build and all 11 existing JS ceilings passed (dashboard/library407,793; admin423,191 bytes); the150,000-byte target remains unmet. Logs: `/tmp/videoq-panel-switch-{build,budget}.log`. Task212 and the temporary synthetic API server were stopped. Physical devices and final HEAD CI remain outstanding.

### Full frontend regression after panel fixes

At source 2fc8889c (product changes through6a9ee430), Node26.14.0 full coverage completed successfully: 228 files, 2,392 unit tests; Statements93.71%, Branches88.01%, Functions91.45%, Lines96.49%. Full Chromium Storybook completed successfully: 67 files, 923 tests, including both new keyboard panel-switch cases. After unit execution finished, full typecheck and full web ESLint completed successfully. No thresholds, exclusions, accessibility rules or timeouts were weakened. Logs: `/tmp/videoq-final-panels-{coverage,story,types,lint}.log`. This combines the final frontend suite with the same product source's successful normal SPA build/budget recorded above, but does not represent remote final-HEAD CI, manual-device checks, approval or deployment.

### Normal SPA course creation failure and retry

At source5c7851ff (product6a9ee430), [four course-form observations](browse-spa-course-form-audit.json) cover Japanese/English at390/1440px using the normal SPA build and synthetic API. A260-character name retained all text, explained255 maximum/5 excess, focused the invalid input, and caused no mutation. Corrected submissions were held: both inputs remained readonly, focusable, enabled and dashed with reasons; action buttons stayed focusable with aria-disabled and reasons. Enter/Space/DOM click activation while pending caused no extra mutation or close. After synthetic failure both values remained editable; explicit retry produced exactly two total mutation attempts and closed the form on success. No horizontal overflow was observed. Pending desktop and failed mobile screenshots were saved and visually inspected: [Japanese pending](spa-course-form-pending-ja-1440.png), [English failure](spa-course-form-failed-en-390.png).

This reuses only the old fixture's response-control logic, not its RSC renderer or router internals. Static SPA assets are served directly, with a synthetic mutation endpoint held/failed/released locally. Task213 and the temporary fixture were stopped. Backend persistence, new course appearing in the synthetic list, success focus destination, physical touch/IME/readers and native zoom are not established by this record. The displayed synthetic failure message is the supplied API error; localized/generic failure handling remains a separate review item.

CI47508970171 at remote581eb762 completed successfully, including API and image security. The locally verified follow-up can now be pushed without cancelling that completed run. Its new HEAD requires a separate CI result; Draft/release gates remain unchanged.

### Normal SPA tag rename failure and retry

At27f82b52, [four observations](browse-spa-tag-form-audit.json) cover Japanese/English at390/1440px using a normal SPA build with synthetic tags.update responses. A52-character name retained its full value, explained50 maximum/2 excess, focused the invalid input, and caused no mutation. Pending fields remained readonly but focusable, with dashed borders and reasons. Enter/Space/DOM activation while pending caused no additional mutation; failure preserved the edited value and restored editing. Explicit retry resulted in exactly two mutation attempts. Synthetic success updated the local row, announced success, and focused Rename for that renamed tag. No horizontal overflow was observed. The [Japanese desktop result](spa-tag-rename-success-ja-1440.png) was visually inspected.

The initial harness used a data attribute belonging to the historical RSC entry point. After inspecting the SPA, it was changed to the actual visible disclosure and Manage tags button; all four cases then passed. No product change or synthetic RSC routing was used. This proves local UI response to a supplied result, not production persistence or cache re-fetch consistency against a real backend. Task214 and the temporary fixture were stopped. Physical IME/touch/readers and native zoom remain unverified.

### Normal SPA YouTube registration failure and retry

At27f82b52, [four observations](browse-spa-youtube-form-audit.json) cover Japanese/English at390/1440px using normal SPA static assets and synthetic videos.createYoutube/memberships.addTags responses. A260-character title retained all text, explained255 maximum/5 excess, focused the invalid title and caused no mutation. During a held submission, URL/title/multiline description remained readonly, enabled and dashed with referenced reasons. Selected tags became text; all four panel buttons remained focusable with unavailable reasons. Enter/Space/DOM activation while pending did not create another registration. Failure retained URL, title, multiline description and the selected tag. Explicit retry caused exactly two registration attempts total, one tag attachment after success, displayed success and closed the form. No horizontal overflow was observed. The [English mobile failure](spa-youtube-form-failed-en-390.png) was visually inspected; the native URL input scrolls its long value, while the full stored value was checked separately.

The initial historical harness expected Cancel immediately after description; actual SPA BrowseFormActions intentionally places submit first in DOM reading order. After observing the current component, the harness verified submit then Cancel and reran all four cases. Product ordering and guards were not changed. Task215 and its temporary fixture were stopped. This verifies UI response to synthetic results, not real YouTube download, transcription, backend persistence, production tag attachment, real IME/touch/readers or native zoom. The fixture diagnostic is displayed as the supplied API error; generic/localized error policy remains a separate review item.

### Localized course creation failure guidance

Inline VideoCourseCreateModal now displays a translated retry message explaining that entries are kept, rather than rendering the thrown API diagnostic. Legacy modal behavior is preserved. Two new Japanese/English Chromium stories inject a private diagnostic, verify its absence, verify the translated message and both retained fields, retry successfully, and assert exactly two calls. All18 course-create stories, Node26.14 typecheck and targeted ESLint passed. Logs: `/tmp/videoq-course-error-{story,types,lint}.log`. The earlier SPA fixture image deliberately showing its supplied diagnostic predates this change; a new SPA check and final HEAD regression/CI are required before claiming final behavior.

Normal SPA follow-up at eb461f52: [four updated course-form observations](browse-spa-localized-course-form-audit.json) reran the full invalid/held/failure/retry sequence in Japanese/English at390/1440px. Failure included createRetryError in the current locale and excluded the supplied fixture diagnostic. Both fields were retained, exactly two synthetic calls were made, and retry success closed the form. The [English mobile localized notice](spa-course-localized-failure-en-390.png) was visually inspected. Earlier diagnostic screenshots remain historical. Normal SPA build and all11 existing JS ceilings passed under Node26.14 (`/tmp/videoq-course-error-{build,budget}.log`). Task216 and its temporary fixture were stopped. This still does not establish production persistence, physical-device behavior or final-HEAD CI.

### Classified inline tag-rename guidance

useRenameTag now retains the structured error code alongside its existing message. Inline TagManagementModal translates unknown/internal/timeout/gateway/unavailable rename errors into retained-input retry guidance; CONFLICT uses a distinct instruction to choose another name. Other business codes, catalog/create/delete error precedence, and legacy-dialog messages are preserved. No private message matching is used. Storybook's typed response helper gained409/CONFLICT support to exercise the real tRPC classification.

All32 tag-management Chromium stories passed, including Japanese/English internal-failure retry and409 correction to a different name before saving. Existing raw-message expectations in inline retry/cancel tests were updated to the localized notice and absence of the diagnostic. Node26.14 typecheck and targeted ESLint passed before the final story-only correction step; final32 stories then passed again. Logs: `/tmp/videoq-tag-error-{corrected-story,final-types,final-lint}.log`. Normal SPA follow-up, final typecheck after the story adjustment, build/budget and final HEAD CI remain outstanding. The historical SPA diagnostics remain earlier behavior, not the current expected notice.

Normal SPA follow-up at713f5e72: [eight classified tag-error observations](browse-spa-classified-tag-form-audit.json) cover Japanese/English at390/1440px for INTERNAL_SERVER_ERROR and CONFLICT separately. Both supplied private diagnostics were absent; the correct locale's retry or duplicate-name guidance was present. The full upper-limit/pending/failure/retry sequence passed; conflict cases changed to a distinct name before retrying. Each case made exactly two synthetic mutations, retained the edited input after failure, announced success, and returned focus to Rename for the final name. No horizontal overflow was observed. This is synthetic API/UI evidence rather than database uniqueness/persistence proof. Task217 and its fixture were stopped.

The final story-adjustment typecheck, normal SPA build and all11 existing JavaScript ceilings also succeeded under Node26.14.0; logs `/tmp/videoq-tag-error-{verified-types,build,budget}.log`. The150,000-byte target and final HEAD CI are still separate unmet gates. Earlier raw-diagnostic screenshots remain historical.

### Inline upload unknown-error guidance

VideoUploadModal passes inlineFeedback to useVideoUpload only for its page form. Unknown/internal/timeout/gateway/unavailable mutation failures now produce the translated requestFailed key, explaining retained entries/selections and explicit retry. FILE_TOO_LARGE params, monthly/storage limits and transfer failure retain existing mappings. Other business codes and legacy modal behavior remain unchanged; no API message-text matching is used.

All39 useVideoUpload unit tests passed, including a new seven-code matrix checking notice selection and retained title/description/file. All36 VideoUploadModal Chromium stories, Node26.14 typecheck and targeted ESLint also passed. Logs: `/tmp/videoq-upload-guidance-{unit-final,story,types,lint}.log`. Real SPA YouTube/failure follow-up, build/budget, full final regression and remote final-HEAD CI remain outstanding. Earlier synthetic raw-error images predate this behavior.

Normal SPA follow-up at035ffdf1: [four updated YouTube-form observations](browse-spa-localized-youtube-form-audit.json) cover Japanese/English at390/1440px. The full overlong-title, held submission, failure and retry sequence passed again. Failure displayed requestFailed in the current locale and excluded the fixture diagnostic. URL/title/multiline description/tag selection were retained. Exactly two synthetic registration attempts and one tag attachment occurred, followed by success and form closure. The [English mobile notice](spa-youtube-localized-failure-en-390.png) was visually inspected. Node26.14 normal SPA build and all11 existing JS ceilings passed (`/tmp/videoq-upload-guidance-{build,budget}.log`). Earlier raw-error images remain historical. Task218 and its fixture were stopped. Real YouTube processing, production persistence, physical input/accessibility checks and final full regression/remote HEAD CI remain outstanding.

### Full frontend regression after classified form guidance

At792944d5 (product035ffdf1), full Node26.14 coverage succeeded:228 files/2,399 unit tests; Statements93.78%, Branches88.02%, Functions91.45%, Lines96.58%. Full Chromium Storybook succeeded:67 files/927 tests. After unit execution finished, full typecheck and full web ESLint also succeeded. No exclusion, threshold, accessibility rule or timeout was weakened. Logs: `/tmp/videoq-final-guidance-{coverage,story,types,lint}.log`. Normal SPA build and all11 existing JS ceilings at the same product source were already successful above. This establishes the full frontend suite at the identified source, not current remote HEAD CI, production integration, physical input/accessibility conditions, approval or deployment.

### Current SPA long-data width matrix

At386e2319 (product035ffdf1), [28 current SPA observations](browse-spa-final-width-matrix.json) cover Japanese/English video/course lists at320/360/390/430/768/1280/1440px. Heights were844px except1280x800 and1440x900. Synthetic data contained216 long-title videos,30 long-title courses and30 tags;24 loaded cards were measured per view. After font readiness and stable header geometry, every observation retained the expected route/locale, scrollY0, no document horizontal overflow, no overlapping visible header controls, and the page heading below the fixed header. The first card title's beginning was inside the initial viewport in all28 conditions; this does not mean every long title was fully visible without scrolling.

This is a new SPA measurement at the identified source, not a reassignment of the older ad61f339 matrix. It does not cover empty/single data, every expanded control state, native200% zoom, physical touch, real IME/readers or software keyboards. Task219 and the temporary fixture were stopped. No product source was changed during this measurement.

### Current SPA empty/single width matrix

At4433d1c9 (product035ffdf1), [56 new observations](browse-spa-final-empty-single-widths.json) cover empty/single synthetic video/course lists, Japanese/English, and320/360/390/430/768/1280/1440px. Tags were0. Heights match the28-condition long-data matrix. Empty conditions waited for the translated empty-state heading; single conditions waited for exactly one card, and all observations required no remaining main progressbar. Font readiness and stable header geometry were awaited before measuring.

All56 retained expected locale/route, scrollY0, correct card count, no horizontal overflow and the page heading below the fixed header. Single-card title beginnings were in the initial viewport. This matrix did not repeat the header-control overlap scan or all expanded states; those must not be inferred from the long-data record. Task220 and the temporary fixture were stopped. No product source changed. Native zoom, real device/input/readers, backend persistence and final remote HEAD CI remain separate gates.

### Current SPA automated accessibility and overlap review

At10cdb82a (product035ffdf1), axe-core4.13.0 scanned the full document with wcag2a/wcag2aa/wcag21aa/wcag22aa/best-practice tags. [Twenty observations](browse-current-spa-accessibility-audit.json) cover Japanese/English video/course lists at320/1440px: eight closed, four expanded video filters, eight open menus. Synthetic data:216 long videos/30 long courses/30 tags. Violations:0. Closed/filter conditions had no incomplete items; menu conditions retained color-contrast incomplete items rather than being rewritten as passes.

[Eight overlap follow-ups](browse-current-spa-menu-overlap.json) traced all120 incomplete targets and their ancestor style chains before/after menu opening: retained nodes,0 changes to color/background/opacity/filter/backdrop-filter/blend. Center-point hit tests found58 under the opaque white menu and62 under the transparent dismiss area. This is not a full-pixel coverage assertion. Menu/backdrop were opacity1, no filters/blending; their backgrounds were white/transparent respectively. These observations explain the reported background ambiguity without treating the incomplete items as new measured contrast failures, and without removing them from the raw report.

The audit uses normal SPA static assets, not RSC. Fonts and product readiness were awaited instead of network-idle for media. Task221 and its temporary fixture were stopped. This is not a complete accessibility conformance statement, all-state/forced-color assessment, physical reader/input proof, native200% zoom or production validation.

### Current SPA search, conditions, resize and URL history

At51f7c521 (product035ffdf1), [four state sequences](browse-current-spa-search-state.json) cover Japanese/English starting1440/390px and resizing to the opposite width. An unsubmitted draft survived ordering, status and two tag selections without entering q in the URL. Conditions and draft survived resize. Explicit Enter submission updated q; reload restored q, ordering, status and both tags. Clear conditions removed q/status/tags while preserving ordering and the unrelated source parameter. Browser back/forward restored the corresponding submitted/cleared URLs. No product source changed; all API data was synthetic.

Initial sampling observed URL commit before checkbox render; after inspecting two selected checkboxes, the harness waited for the actual selected state. The combined filter legitimately produced no matching rows, so reload readiness accepted the translated no-match heading instead of assuming a positive card count. The initial pointer disclosure action after reload was intercepted by the fixed header at the restored scroll position. That pointer path is NOT marked passed: its precise cause and user-pointer recovery remain to investigate. A separate keyboard focus/Enter disclosure path completed all four sequences; no forced click or header-hiding CSS was used. Thus this is state/history and keyboard-disclosure evidence, not proof that the intercepted pointer path works. Task222 and the temporary fixture were stopped.

### Pointer disclosure follow-up at restored scroll position

At0523ee4f (product035ffdf1), [four repeated state/history sequences](browse-current-spa-pointer-search-state.json) use pointer disclosure activation. Of eight disclosure actions, seven completed directly; one English PC1440 action after reload was intercepted. Geometry was captured in the same script/viewport: scrollY314, summary top41.27/bottom89.27, fixed header bottom100.89; the center hit videos-query-header. Thus the summary was behind the header at that restored scroll position, not an unobstructed target rejecting input.

After the failed action and observed geometry, native pointer wheel input over the page scrolled up600px (actual scrollY0); a normal, non-forced click then opened the disclosure. The full four sequences completed, including draft/conditions/resize/reload/clear/back/forward retention. No CSS/DOM workaround or product change was introduced. This establishes ordinary scroll recovery and does not rewrite the original automation click as successful, assert that controls are never occluded while scrolling, or prove all physical pointer/touch conditions. Task223 and its fixture were stopped.

### Settings usage retry: functional checks and discovered mobile reveal failure

At a9fa6148 (product035ffdf1), [12 normal SPA sequences before the reveal fix](browse-spa-usage-before-reveal.json) cover Japanese/English,390/1440px, retry success/re-failure/focus departure. Synthetic statusCounts/course-list failures did not render false zero statistics; four usage rows remained. Retry stayed focusable with aria-disabled/reason; Enter/Space/DOM activation did not increase request count while the retry request was held. Success produced216/200/14/30 statistics and region focus, re-failure retained retry focus, and outside focus was preserved. Usage anchor navigation placed the section below the fixed header.

However, successful mobile retry left section top at-30px against header bottom72px. This is a failed reveal condition despite correct focus; it is not marked fully passed. Desktop success was below the header. The initial request-count probe sampled before the batched retry reached the server; after waiting for that actual request, repeated-activation counts were stable. An ambiguous external-focus selector was narrowed to the brand link; no product workaround was used. Task224 and its fixture were stopped.

SettingsUsage now focuses with preventScroll and reuses revealAfterScrollSettles, cancelling on user input/focus departure/unmount, as the list retry flows already do. Related SettingsUsage/helper15 unit tests, Node26.14 typecheck and targeted ESLint passed. Logs: `/tmp/videoq-usage-reveal-{unit,types,lint}.log`. Normal SPA reveal recheck and build/Storybook are still required; the before-fix JSON preserves the failed geometry.

Normal SPA correction verification at bede88ca: [all12 usage retry sequences](browse-spa-usage-reveal-audit.json) were rerun with the success condition requiring stable section top at least8px below the fixed header. Japanese/English390px now reveal top184px/header72px;1440px reveal top192px/header80px. Success retains region focus; re-failure retains retry focus; outside focus remains outside. Pending guards, retained four quota rows, statistics216/200/14/30 and usage anchors also passed. The [English mobile success](spa-usage-reveal-en-390.png) was visually inspected. The before-fix negative-top JSON remains unchanged.

SettingsPage Chromium Storybook13 tests, Node26.14 normal SPA build and all11 existing JS ceilings passed (`/tmp/videoq-usage-reveal-{story,build,budget}.log`), in addition to the15 related unit tests/typecheck/lint above. Task225 and its fixture were stopped. Final full regression, current remote HEAD CI, real-device/readers/IME/native zoom and production integration remain separate requirements.

### Full regression after usage reveal correction

At6a90bd13 (productbede88ca), the first full coverage run reported two CourseVideos.test.tsx failures waiting for lazy library-picker/dashboard dialogs (checkbox/dialog not found). Preserve `/tmp/videoq-final-usage-coverage.log`; the issue was not fixed by changing RSC product code, timeout, exclusions or assertions. The same file's25 tests passed on targeted rerun with unchanged settings (`/tmp/videoq-final-usage-course-rerun.log`). Full coverage rerun after Storybook ended then passed all228 files/2,399 tests; Statements93.78%, Branches88.01%, Functions91.46%, Lines96.58% (`/tmp/videoq-final-usage-coverage-rerun.log`). This demonstrates a passing full rerun, not an established root cause or a claim that the initial failure never occurred.

Full Chromium Storybook at the same product source passed67 files/927 tests (`/tmp/videoq-final-usage-story.log`). The related normal SPA build,11 existing JS ceilings and12 corrected usage-retry sequences are recorded above. Native-device/accessibility conditions, final remote HEAD CI, release approval and production verification remain outstanding.

After the coverage rerun finished, full Node26.14 typecheck and full web ESLint also succeeded (`/tmp/videoq-final-usage-{types,lint}.log`).

CI47511600356 at27f82b52 completed successfully, including API ownership negative controls. The later local form-guidance and usage-reveal fixes have their own full frontend regression above and are now prepared for a new remote HEAD; that new CI result must be checked separately.
