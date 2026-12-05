# 動画ホーム・講座一覧のDADS照合記録

基本照合の対象コード: `844fbb1f`。後続修正は「追加で見つかった修正」に記録する。参照日は2026-12-05、公式サイトの表記はv2.18.3。これは確認した仕様項目と証拠の対応表であり、全体の準拠宣言ではない。ネイティブ200%ズーム、実読み上げソフト、実端末のセーフエリア／ソフトウェアキーボードは未確認。

## カード

[公式「使い方」](https://design.digital.go.jp/dads/components/card/usage/)（2026-11-27更新）の各節を照合。入口は `apps/web/src/components/browse/BrowseCard.tsx`、`BrowseCourseCard.tsx`、動画の `VideoCard` / `ServerVideoRows`。

| 公式の節・項目 | 実装と証拠 | 判定範囲 |
| --- | --- | --- |
| 構成：コンテナ・メインが必須 | article内に画像とタイトル・メタデータを配置 | コード確認 |
| 画像とサブ領域を隣接させない | 画像→メイン→任意の管理操作。主リンクを囲む管理領域ではない | コード、カード単体3件 |
| 背景色・外周 | 白背景、gray-600の1px外周。白背景との比5.742:1 | CSS、既存17組のコントラスト計算、実画像 |
| 角・エレベーション | 8px、画像は上角内に収める。各領域へ独立した影を付けない | コード、PC・スマホ画像 |
| メインのタイトルと下線 | h2（参加講座はセクション内h3）、17B/170、リンク名は全文、常時下線 | 単体、実レンダリング、実ブラウザー |
| メインの分類・コンテンツ | 動画の状態・日付・タグ、講座の説明・共有状態・参加区分をテキストで表示 | fixture、権限・未取得状態のテスト |
| イメージと画像リンク | 画像は主リンク内、画像領域全体から同じ詳細へ遷移。操作の重ね置きはしない | コード、単体の入れ子検査 |
| イメージのラベル・機能 | 講座本数は非リンクの重ねラベル。画像上に機能ボタンは置かない | コード、講座画像 |
| サブ領域の操作 | 所有講座だけ並び替えの詳細領域と操作ボタン。参加講座には管理操作なし | API権限、Storybook、単体・実ブラウザー |
| クリッカブル領域の制約 | article全体をリンクにしない。画像＋メインの主リンク内に別リンク・フォーム操作を置かず、管理領域は独立 | `BrowseCard.test.tsx`、実DOM確認 |

実読み上げでのリンク名・状態・本数の読み順は未確認。画像に隣接するタイトルと重複する装飾画像は空alt等で扱っているが、これだけで読み上げの全確認を代替しない。

## 検索と詳細条件

[検索ボックス](https://design.digital.go.jp/dads/components/search-box/)（2026-11-27更新）は概要ページのみであり、存在しない `/usage/` の仕様を確認済みとはしない。

| 公式の項目 | 実装と証拠 | 判定範囲 |
| --- | --- | --- |
| 一覧のキーワード検索 | 可視labelと検索ボタン、native GET form。PCヘッダー／スマホ本文で1フォームだけ表示 | `LibrarySearchForm`、実Node RSC、Storybook |
| 複数条件の詳細パネル | 状態・タグ候補検索・並び順を同じ一覧条件として扱う。左の主要ナビとは分ける | `VideoLibraryToolbar`、URL条件・履歴テスト |
| 原則として無効化しない | 検索欄・送信・条件選択を取得待機だけでdisabledにしない | コード確認、ロードfixture |
| 条件とキーワードの表示 | 適用数を閉じた詳細領域の外に表示。タグ候補の文字入力は動画条件を変更しない | `BrowseTagFilter`、検索共有状態3件、タグ回帰 |
| 定番キーワード・対象選択 | VideoQに対応する要件がないので追加しない | 適用外。架空の検索対象や人気語を作らない |

## ディスクロージャー

[概要](https://design.digital.go.jp/dads/components/disclosure/)／[使い方](https://design.digital.go.jp/dads/components/disclosure/usage/)（2026-11-27更新）を照合。入口は `BrowseDisclosure.tsx`。

| 公式の節 | 実装と証拠 | 判定範囲 |
| --- | --- | --- |
| 用途 | 詳細検索・講座順の追加操作・任意の導入ガイドに使用。動画タイトル・状態・作成操作等は折りたたまない | 各画面コード、実画像 |
| 必須要素 | 開閉矢印、簡潔なタイトル、内容。native details/summary | コード、Storybook開閉・キーボード |
| タイトル | 「状態・タグの詳細条件」「並び替え」「はじめかた」。開閉で文言を変えない | 日英翻訳と画面 |
| 配置 | 内部にアコーディオンを置かない | コード確認 |
| 実装 | native detailsに委ね、重複した独自aria-expandedや開閉キー処理を追加しない | コード、実ブラウザー |
| リターンリンク | 任意。タグ候補だけを高さ制限し、閉じるsummaryはパネル外に残す。現在は不採用 | キーボード移動確認あり。実ソフトウェアキーボードは未確認 |

## ヘッダー、メニュー、分類ラベル

すべて下記の2026-11-27更新ページを確認した。

| 公式仕様 | 採用と確認 | 未確認・適用外 |
| --- | --- | --- |
| [ヘッダーコンテナ](https://design.digital.go.jp/dads/components/header-container/usage/) | ロゴ左・検索等の汎用領域・右端メニュー。狭い幅はロゴ＋ラベル付きメニュー。SPA/RSC共通 `AppHeaderView` | フル幅水平メニューは採用せず、PC主要ナビは左へ配置 |
| [ハンバーガーメニュー](https://design.digital.go.jp/dads/components/hamburger-menu-button/) | アイコン右に可視ラベル、44px以上、開閉状態・対象を公開。`AppNav` / `ApplicationHeader` の回帰確認 | PCは検索と左ナビを優先し、全メニューは補助入口として残す |
| [モバイルメニュー](https://design.digital.go.jp/dads/components/mobile-menu/usage/) | 1段階のオーバーレイ。多段スライド／アコーディオン混在なし。遷移リンクとログアウトを区別。Esc・背景・本文focusで閉じる | 実端末のセーフエリア・ソフトウェアキーボードは未確認 |
| [メニューリスト](https://design.digital.go.jp/dads/components/menu-list/usage/) | 左ナビに現在地、移動リンクは一貫した表示。開閉とページ移動に同じシェブロンを混在させない | サブメニューなし。リンク強調のエンドアイコンは不採用 |
| [チップラベル](https://design.digital.go.jp/dads/components/chip-label/) | 動画状態・分類にテキストを併記。カードでは非操作。条件選択は別のbuttonがaria-pressedを持つ | 生の色だけによる意味伝達なし。全タグ色の既存17組監査を参照 |

## 残るレビュー

### ランゲージセレクター

[概要](https://design.digital.go.jp/dads/components/language-selector/)と[使い方](https://design.digital.go.jp/dads/components/language-selector/usage/)（ともに2026-11-27更新）の全見出しを照合した。

| 仕様項目 | 採用・コードの対応 | 証拠の範囲 |
| --- | --- | --- |
| 用途・注意点 | 表示言語だけを切り替える。フォームの文字起こし言語は別のnative selectで扱う | AppNav / ServerAppShellとVideoUploadFormFieldsの実装を照合 |
| 配置 | ワイドは上部右側、狭い幅はモバイルメニュー内の言語一覧 | 既存PC／スマホの画像・メニュー確認。下部固定バーは追加しない |
| 言語表示 | 表示言語にかかわらずLanguage、候補はEnglish／日本語。現在の言語は太字・背景・チェックとaria-currentで表す | 既存部品とSPA／RSCの準備HTML。PC候補にもlang/hreflangを閲覧画面限定で追加 |
| スタイルのバリエーション | 共通LanguageSelectorを使う。既存digital-site.cssの公開サイト用上書きは、後述の公式実装との照合で閲覧画面限定の値へ補正。操作領域は44px以上 | AppHeaderViewのbrowse適用境界と既存サイズ確認。補正後の実測、全色・全実機は未確認 |

PCのSPA候補は通常クリックで検索・フラグメントを保持していたが、リンク自体のhrefから条件が欠落していた。閲覧画面のhrefも検索・フラグメントを保持し、Ctrl等の修飾クリックは標準リンク動作に委ねるよう修正した。標準ヘッダー（チャット等）の既存動作は変更しない。RSCの候補は既存の検索保持・通常クリックでのフラグメント保持を継続する。言語リストでの実読み上げは未確認。メニューリストボックスの全仕様は別途照合する。

ヘッダー関連26件で既存の開閉・Esc／選択時の復帰と、閲覧画面のlang/hreflang・条件付きhref・修飾クリックの非横取りを確認した。型・変更箇所Lint、RSC build、Node HTTP24件、10経路描画・11経路JS上限が成功。新しい修飾クリックで実ブラウザーの別タブを開く確認は未完了で、単体テストのdefaultPrevented確認をその代用とはしない。

[メニューリストボックス概要](https://design.digital.go.jp/dads/components/menu-list-box/)と[使い方](https://design.digital.go.jp/dads/components/menu-list-box/usage/)（2026-11-27更新）も照合した。言語用はLanguageSelector、入力値用はnative selectに分ける。テキストラベルと開閉アイコン、クリックでの展開、起点の左端とパネル左端の対応をコードで確認した。後者はLanguageSelectorのrelativeとパネルのabsolute/top-full、digital-site.cssのleft:0/right:autoによる。複数階層のパネルは採用しない。公式React版の提供予定表記を、既存部品の準拠証拠とは扱わない。

併せて閲覧画面の言語パネルをフォーカスが外へ出たときに閉じるよう改善した。これは上記使い方ページに明記された追加要件ではなく、開いたパネルが次の操作を覆わないための操作上の判断である。Esc／選択では従来どおり起点へ戻し、フォーカス移動で閉じる際は移動先を保持する。SPA／RSCの関連28件で内側のフォーカス中は開いたまま・外へ移ると閉じることを確認。標準ヘッダーの動作は変更しない。

ego-browserでもSPAの選択済みfixtureとビルド済みRSCを1440×900で確認。最後の言語リンクからTabすると、両方でパネルのaria-expanded=false、フォーカスは「ログアウト」になった。SPAの言語hrefはstatus=completed&tags=1,2を保持する。RSCではCommandクリックで英語版を別タブに開き、URLと検索欄のlecture・タイトル昇順が保持された。元タブは日本語の条件付きURLのまま。別タブのRSCリンクにはサーバーが知り得ない元ページのフラグメントは含まれず、通常クリックでのフラグメント保持とは区別する。SPAの修飾クリックでの別タブ表示までは今回確認していない。検証は合成APIのみを使い、終了後に通常ビルド設定へ戻す。

#### 公式実装との文字・余白の照合

公式ページからリンクされるReact実装のcommit `e637c6820a8ceb5b1c28719e3260afdab89c2b57` をGitHub APIとrawソースで確認した。`components/ui/language-selector.tsx` のボタン・メニュー・候補はそのクラス値と対応しているが、digital-site.cssの公開サイト用バリアントが文字14px、候補の行間1、左右余白、候補アイコン20px等へ上書きしていた。閲覧画面限定で次を公式部品の値へ戻す。

| 対象 | 公式値・対応 |
| --- | --- |
| [Button.tsx](https://github.com/digital-go-jp/design-system-example-components-react/blob/e637c6820a8ceb5b1c28719e3260afdab89c2b57/src/components/LanguageSelector/parts/Button.tsx) | 16N/100、字間.02em、角8px、hover下線オフセット3px、44px以上。黒4px・黄色2pxの既存focusを保持 |
| [MenuItem.tsx](https://github.com/digital-go-jp/design-system-example-components-react/blob/e637c6820a8ceb5b1c28719e3260afdab89c2b57/src/components/LanguageSelector/parts/MenuItem.tsx) | 16N/130、字間0、上下10px・左右16px、アイコン24px、現在項目hoverはkey-50/key-900。候補は44px以上 |
| [Menu.tsx](https://github.com/digital-go-jp/design-system-example-components-react/blob/e637c6820a8ceb5b1c28719e3260afdab89c2b57/src/components/LanguageSelector/parts/Menu.tsx) | 既存の角8px、上下8px、gray-420境界・白背景・shadow-1を保持。2言語なので7項目以上の分岐は非適用 |

地球マークのcurrentColor/.9と矢印16pxも部品の指定へ戻した。これは閲覧画面のスタイル調整であり、公開ページ・標準ヘッダー・チャットのCSSは維持する。調整後の文字サイズ・パネルの実画面計測と代表画像更新は未完了。角や色の調整が許容されることと、文字・行間の縮小を無検証で準拠扱いすることは区別する。

変更後のApplication/Design coverage全87件、SPA/RSC build・10経路描画・11経路JS上限が成功した。既存の容量上限は維持する。

ego-browserの1440×900で調整後を実測した。言語ボタンはfont-size/line-height=16/16px、角8px、高さ44px。候補は16px/20.8px、字間normal（0）、padding10px 16px、高さ44px、チェックアイコン24pxだった。横幅scrollWidth/clientWidthは1425/1425。216動画・長文・30タグ、および30講座・長文の代表fixtureを390×844でも確認し、横幅390/390。代表画像4枚を再撮影して目視し、PC2枚を更新した。スマホ2枚は既存画像と同一だった。調整後のメニュー画像は `/tmp/videoq-dads-language-menu-1440.png`。これはSPA fixtureのスタイル確認であり、RSC実画面の再計測・実機読み上げ・200%ネイティブズームを含まない。

通知アイコン名・言語リンク・フォーカス退出・部品の文字／余白補正を統合した3b72f892で、Web全体2,360件（221ファイル）とStorybook全875件（67ファイル）が成功した。最終headのCIと、上記で未完了として残した項目は引き続き確認する。

### セレクトのOS標準UI

[セレクトの使い方](https://design.digital.go.jp/dads/components/select/usage/)（2026-11-27更新）は、展開した選択肢をOS標準UIにする仕様である。既存Radix部品の存在だけではこの要件を満たさないため、動画一覧の並び替えを共通 `VideoLibrarySortView` のnative selectへ変更した。可視labelと48pxのコントロール、3つのoptionを初期HTMLに含める。RSCの独自リスト遅延読み込み・開閉再生・代替comboboxボタンは削除し、選択変更のURL更新だけを強化する。チャット等で使う共通Selectは変更しない。

関連29件・Storybook95件で動画一覧／詳細条件を確認。ネイティブselectの選択変更が検索・状態・タグ・追加クエリを保持し、ページ番号を消すこと、未送信検索を適用しないこと、戻る／進むでも同じselect DOMと値が復元することを検査した。ビルド済みNode RSCのHTTP検証24件でも、初期HTMLのselectと3つのoption、認証後ホームへの302・Flight転送、空結果のグリッド保持、失敗時の現在のページ名を確認した。後者の期待値は旧ダッシュボード／行表示から現在の仕様へ更新し、認証・秘密値不在・private cache・エラー非漏洩の検査は保持した。

ego-browserのStorybookで1440×900と390×844の表示を確認。3項目の選択変更が反映され、スマホ幅では選択後もSELECTにフォーカスが残る。横幅はそれぞれscrollWidth/clientWidthが1425/1425、390/390だった。これはSPAのfixtureによる表示・操作の証拠であり、実端末のOSピッカーやビルド済みRSCのブラウザー操作の証拠には含めない。

アップロードの文字起こし言語もnative selectへ変更。日本語・英語・自動判定の選択、説明との関連付け、アップロード中の無効化を保持した。関連unit18件とStorybook19件が成功。共通Selectやチャットの言語選択は変更していない。アップロードの実ブラウザー表示と対象フローの他の部品の照合は継続中で、共通UI全体の準拠完了とは扱わない。

両select変更後のWeb全体2,353件・Storybook全体872件、型チェック・変更箇所Lint・SPA/RSC build・Node HTTP24件・実描画10経路とJS上限11経路が成功した。JS上限は既存値を保持。ホーム画像2枚も216動画・長いタイトル・30タグの代表fixtureで再撮影し、native selectを反映した。

ビルド済みNode RSCと合成APIをlocalhostで起動し、実ブラウザーでタイトル順→アップロード昇順→履歴を戻す操作を確認。URLと選択値がタイトル順へ復元した。1440pxでは1425/1425、320pxでは320/320で横はみ出しなし。320pxでもSELECTへフォーカスできる。検証用API設定を使ったビルドは検証後に通常設定へ戻し、10経路描画と11経路JS上限を再確認した。本番データや本番APIは使用していない。

アップロードモーダルの390×844表示では英語→自動判定への変更、説明参照、内部スクロールと下部の操作領域を確認。横幅390/390。OSが開くピッカーの実機表示、実ソフトウェアキーボード・読み上げは未確認。

### 追加で見つかった修正

設定usageの使用量／上限を区切る文字はgray-420（#949494）で、白とのコントラストが3.033:1だった。gray-600（#666666、5.742:1）へ変更した。[DADSカラーの要件](https://design.digital.go.jp/dads/foundations/color/accessibility/)（2026-08-05更新）の4.5:1以上に合わせる。見出し・本文・単位は従来のgray-800／700のまま。

[ボタンの使い方](https://design.digital.go.jp/dads/components/button/usage/)（2026-11-27更新）の無効化時の案内に照らし、講座の先頭／末尾の移動不可と、並び順保存中の理由を操作の隣へ表示する。無効な操作はaria-describedbyでその説明を参照する。SPA/RSCは同じ判定を使い、楽観的な順序変更・保存失敗の巻き戻しに説明と参照先も追従する。読み上げ通知をカード数分発生させるライブ領域は追加しない。

設定usageは再取得ボタンの読み込み中表示・aria-busyを追加し、再取得完了までボタンと説明を保持する。関連27件で境界説明、保存中の参照、失敗復元、再取得中の説明を確認した。Web全体2,352件、型・Lint、SPA/RSC build、10経路実描画、11経路JS上限が成功。講座・設定のStorybook22件も成功した。既存上限を引き上げていない。

### 追加で照合した入力・ボタンの範囲

[インプットテキスト](https://design.digital.go.jp/dads/components/input-text/usage/)（2026-11-27更新）について、動画検索・タグ候補検索の可視label、48pxのmd入力、幅の折り返し、placeholderで説明を代用しないこと、文字種を制限せずNFKC照合だけに用いることを確認した。検索に必須入力・readonly・入力形式エラーはない。登録・講座作成・タグ管理のダイアログ内にある入力までは、この確認を拡張しない。

ボタンはmdの48px／最小96pxと可変幅・折り返し、主操作とoutline補助操作、フォーカスの黒枠・黄色背景を既存実画面とコードで確認した。ダイアログの確定／キャンセルの配置と、全状態・全対象の44px以上の実測は引き続き必要。状態選択の塗りは選択状態を表すため、主操作の視覚的階層との関係も最終レビューに含める。

講座作成ダイアログも確認し、未入力時の作成ボタン無効化をやめた。名前に※必須・aria-required、説明に※任意を付ける。空欄／空白だけで作成を押すと、具体的な入力案内（全角＊から始まる文）・aria-invalid・エラー参照を付け、名前欄へフォーカスする。訂正後はエラーを解除し、既存のトリム・任意説明・保存中の重複拒否・保存失敗後の再試行を保つ。

講座作成のStorybook14件とページ単体18件が成功。SPA/RSC build、10経路実描画、11経路JS上限も成功。ego-browserで日本語390×844と英語320×640を確認し、入力エラー・参照ID・訂正時の解除・Escで元の作成ボタンへ戻る動作を確認した。scrollWidth/clientWidthは390/390、320/320。画像 `/tmp/videoq-course-create-validation-390.png`、`/tmp/videoq-course-create-validation-en-320.png` を目視した。これは実機のソフトウェアキーボードや読み上げソフトの検証ではない。

### 通知・進捗の照合

[ノティフィケーションバナーの使い方](https://design.digital.go.jp/dads/components/notification-banner/usage/)（2026-11-27更新）のタイプ・必須パーツ・リンク／アクション・配置・コントラストを照合した。`MessageAlert` と `ErrorMessageView` は標準スタイルのアイコン＋タイトルを使い、任意の本文を別枠に置く。成功・失敗・警告の種別は呼び出し側で区別する。今回の一覧・作成・アップロードの通知はリンク・閉じる操作を持たないため、バナー全体へのリンク化や非表示の永続化は適用外。settings usageの再取得はバナーの外にある補助操作である。

アップロード結果はファイル／YouTubeの両モードでフォーム上部へ集約し、重複表示をなくした。新しい通知が出た際にのみ、その領域を即時スクロールで表示し、フォーカスを移す処理は追加しない。スクロール位置の丸めで枠が欠けないようscroll marginを付ける。エラーはalert、成功・警告・圧縮取消はstatusに区別し、既存の成功後終了タイマーや再試行は保持する。フォーム単体では従来どおり通知を表示する。

単体30件、フォーム単体Storybook19件、モーダルStorybook26件が成功。追加した日英スマホの失敗ケースでは、失敗バナーが内部スクロール領域内に収まることと1件だけ表示されることを実Chromiumの矩形で検査する。ネイティブscrollの整数ピクセル丸めを考慮し、比較先の矩形端をfloor/ceilした。実利用画面での確認は継続する。全セマンティック色の実測は追加確認が必要。共有部品の一括変更でチャット表示を変えない。

ego-browserで同じ失敗フローを表示し、日本語390×844ではバナーtop/bottom=146.78/261.56、内部領域73/683、英語320×640では146.78/290.45、内部領域73/479だった。いずれも通知1件、横幅390/390・320/320で、下部のキャンセル／再試行操作を確認。画像 `/tmp/videoq-upload-failure-visible-ja-390.png` と `/tmp/videoq-upload-failure-visible-en-320.png` を目視した。失敗文はfixtureが意図的に返す日英併記文である。一方、英語画面でもアイコンのaccessible nameが「エラー」になることは実際に再現し、修正対象として残す。これは実スクリーンリーダーや本番アップロードの検証ではない。

静止した進捗表示・settings usage・通知の変更を統合した3fbbcea8で、Web全体2,353件とStorybook全体875件が成功した。最終headのCI結果、残る全適用仕様、実機入力・読み上げ・ネイティブズームは引き続き別の未完了事項である。

再現した英語時のアイコン名は、`NotificationBanner` とラッパーに任意のiconLabelを追加して修正した。既定の日本語ラベルは保持し、動画／講座一覧（SPA・RSC）、アップロード、講座作成、タグ作成、settings usageからだけ画面言語のError/Success/Warningまたはエラー/成功/警告を渡す。共通部品に翻訳フックを追加せず、チャット・認証等の既存呼び出しの既定表示は変えない。単体テストでは既定名の維持と3タイプの明示ラベル、タイトル・本文の保持を検査した。英語スマホ失敗storyでもアイコンの名前がErrorであることを検査する。これらはaccessible nameの検査であり、読み上げソフトの実行証拠ではない。

アイコン名変更後は通知／アップロード／settingsの単体39件、エラー表示／一覧の単体47件（共通通知5件は重複）、対象Storybook85件と一覧／共通通知28件が成功。英語スマホ失敗を含むモーダル26件も型に適合する厳密な名前照合へ修正して再確認した。全体型チェック・Lint、SPA/RSC build、Node HTTP24件、10経路描画・11経路JS上限も成功した。旧既定名を明示ラベルなしの単体テストでも確認し、チャット等の表示が変わる一括翻訳化は行っていない。

[プログレスインジケーター概要](https://design.digital.go.jp/dads/components/progress-indicator/)（2026-09-09更新）は、全画面の待機と部分処理を区別し、部分処理では静止砂時計を指定する。独立した使い方ページは公開されていないため、存在しないusageの要件を参照しない。動画・講座一覧、講座作成ボタン、アップロードボタン／進捗を `BrowseProgress` / `BrowseProgressIcon` へ変更した。砂時計は装飾扱いで、処理の名前と既知の進捗率をテキストとprogressbar属性で保持する。不明な進捗率はaria-valuenowを持たない。共通LoadingSpinner・InlineSpinnerやチャットは変更しない。

関連unit56件・Storybook41件、型・変更箇所Lint、SPA/RSC build・10経路描画・11経路JS上限が成功。設定usageも同じ静止表示のinlineレイアウトへ変更し、単体4件・Storybook13件が成功。新しいUsageLoadingのstoryは、アカウント取得後も動画／講座件数が待機中である場合の4表示を検査し、既知でない数値を出さないことと各表示のアニメーション0件を確認する。

ego-browserの390×844で圧縮中36%のprogressbarと2つの砂時計、設定usageの4つの読み込み表示を確認。圧縮中表示はaria-valuenow=36、件数取得中はaria-valuenowなしで、対象内のgetAnimations({subtree:true})はいずれも0件。scrollWidth/clientWidthは390/390。画像 `/tmp/videoq-static-upload-390.png` と `/tmp/videoq-static-settings-390.png` を目視した。前者はフォーム単体fixture、後者は設定ページfixtureであり、実機・読み上げ検証とは区別する。講座詳細／共有／参加者／動画追加の部分処理には共通の回転表示が残り、適用範囲を確認して対応する。スケルトンを追加していない。

この表で基本デザイン・全適用部品を網羅したとは扱わない。Input、Select、Button、Language selector、Modal、Notification、Progress、見出し、色・フォーカス・余白・画像と設定usage部品の全仕様を、現在の実装箇所と対応付ける作業が残る。チャット維持の根拠、認証・URL・API権限の証拠は [共通設計](youtube-home-dads.md) に記録する。

各Issueは未完了のまま維持する。特に実読み上げ、ネイティブ200%ズーム、実端末入力を、AXスナップショット・文字拡大・viewport縮小だけで成功としない。
