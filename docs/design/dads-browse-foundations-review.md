# 基本デザインの照合記録

> 2026-12-05方針訂正: 本番はSPA、RSCは不採用。RSC専用変更はcbb72d60でmainへ戻した。以下のRSCの記述・証拠は履歴であり、現リリースの要件やSPA検証結果にはしない。現在の必須条件は[最終確認ゲート](dads-browse-final-gates.md)を優先する。

対象は動画ホーム・講座一覧・その閲覧シェル・変更した設定利用状況とページ内フォーム。DADS v2.18.3を2026-12-05に参照した。これは分野別の根拠と残件であり、[最終確認ゲート](dads-browse-final-gates.md)の全項目を完了とするものではない。

## 文字

581eb762で[書体・トークン・利用者による変更の追加照合](dads-browse-typography-review.md)を行った。日英2幅5状態の20条件で、3設定の表示・入力保持・h1の実描画faceを確認した。CSSによる間隔とserifの置換を、ネイティブ200%や実機設定変更の代用にしない。以下は以前の修正履歴である。

参照: [タイポグラフィ概要](https://design.digital.go.jp/dads/foundations/typography/)と[アクセシビリティ](https://design.digital.go.jp/dads/foundations/typography/accessibility/)（2026-08-05更新）。書体・太さ・大きさ・行高・トークン構成・5種類のスタイル・その他の書式・装飾と、閲覧者による変更・イタリック・テキスト表示の各節を読んだ。UIの基本は16px以上であり、14pxは制約のある補足用として扱う。文字変更・拡大と実機確認は別のゲートである。

| 使用箇所 | コードと検証 | 判定の範囲 |
| --- | --- | --- |
| 書体 | `index.css` と `digital-agency.css` にNoto Sans JPとOSフォールバック、Noto Sans Monoを宣言 | CSSの宣言。実際に選ばれたフォント・フォント変更時は別途確認 |
| 見出し | `BrowsePageHeader` は24B/150・PCでは32B/150、カード題名は17B/170 | 同じ役割で共通部品を使用。実画面の可読性は既存画像と幅別検証も参照 |
| 本文・メタ情報 | カードの日付・メタ情報の親は16N/170、進捗は17N/170、入力説明は16N/170。状態ラベル内部は下記の14px指定を持つ | 親の16px指定だけで子の状態文字も16pxと判定しない |
| タグ選択 | 閲覧画面の選択肢はチェックボックスと16N/170のラベルに変更 | 実Chromiumで16px・27.2pxの行高、長文の折り返しを検査 |
| 言語選択 | ボタン16N/100、候補16N/130 | 公式React実装との寸法照合・実測を照合記録に記載 |
| 補足分類 | カード等の14px分類表示は主操作・本文と区別する | 使用箇所ごとに領域制約と用途を明示する作業が残る。14pxを全体へ許容したとは扱わない |
| 未使用の書式 | 対象の一覧本文にイタリック・ルビ・コード引用・Displayの長文は追加していない | 公開ランディング・チャット等の既存書式へ変更を波及させない |

コードの追跡補足（d14616d3）: `Label size="sm"`は16B170であり14pxではない。`BrowseVideoTags`から`TagBadgeView size="sm"`への経路は14N100で、最大2件を補足分類として表示し、残数と詳細画面への到達を別に示す。`StatusBadgeWithIcon`内部も14N100であり、BrowseCard親の16N170を上書きする。状態表示の14pxに領域制約の根拠を付けるか、閲覧カードに限って基本サイズへ揃えるかは未解決である。既存の行表示`VideoCardView`の日付14N130と、閲覧カードの16N170の日付を混同しない。

上記への修正: 閲覧カードの状態名・表示タグ名を16N170へ揃えた。状態部品は任意classNameで指定し、SPA、RSCの直接表示、RSCの状態ラベル再利用の3経路に適用する。タグは閲覧用BrowseVideoTagsだけで指定する。既存の行表示・共通ChipLabel・TagBadgeViewの既定値は維持した。親の継承だけに頼らず、Storybookの閲覧カードで状態1件・タグ2件の実computed font-sizeとline-heightを確認する。

関連単体15件・VideoCard Storybook15件、型検査・対象Lint・SPA／RSCビルド・11経路の既存JS予算・10経路の描画・Node HTTP／fixture26件が成功した。Chromiumで状態1件・タグ2件すべて16px／27.2pxを確認し、ホバー再生と装飾プレビューの既存検査も維持した。この変更後の全幅・実端末確認は別途必要である。

ad61f339での幅別再検証: 上記の全幅の残件について、実ビルドしたSPA／RSCの通常56条件・長文や空状態等48条件を再確認した。現在のbrowse-width-matrix.json、browse-spa-width-matrix.json、browse-data-scenarios.jsonはこの製品ソースへ更新している。後段のe13703c7の説明は検証履歴であり、現在のJSONのsourceとは区別する。実pathname・lang・scrollY=0を照合し、104条件で横はみ出し・可視ヘッダー操作の重なりなし。通常の短い先頭題名は全体が初期表示内、長い動画題名は冒頭が初期表示内で全文には縦スクロールが必要だった。動画カードの状態・タグから432サンプルを取得し、すべて16pxだった。Web全体2,379テストも成功した。物理端末等の残件は引き続き未確認である。

## タグ部品の使い分け

タグ管理の本文の追加照合（2026-12-05）: ページ内タグ管理の名前は管理対象を識別する主要な内容であり、14pxを使う領域制約の根拠がなかった。TagBadgeの共通既定値は変更せず、inline表示だけ16N170へ揃えた。関連単体22件、タグ管理Storybook30件、型検査・対象Lintが成功。長い和英の名前を含むスマホStoryで2つの名前が実computed font-size=16px・line-height=27.2pxとなり、カード内の操作と横幅の既存検査も成功した。以前の71a724d0の実RSC画像はこの文字サイズ修正前の証拠として区別する。

参照: [チップラベル](https://design.digital.go.jp/dads/components/chip-label/)（2026-11-27更新）、[チップタグ](https://design.digital.go.jp/dads/components/chip-tag/)（2026-09-09更新）、[チェックボックスの使い方](https://design.digital.go.jp/dads/components/checkbox/usage/)（2026-11-27更新）。チップラベルは分類・状態の表示用であり、選択・入力値の一覧とは用途を分ける。独立したchip-label/usageページは確認できず、存在する概要ページを根拠にした。

ページ内アップロードのタグ候補は、表示用ラベルを押す方式から既存のCheckbox部品へ変更した。候補の左にチェック状態、右に16pxの名前を置き、色は装飾として補助する。選択ID・API・再取得時の選択保持は維持する。選択済み値を別のチップ列として追加していない。カード等に表示する既存の分類ラベルは別用途であり、共通部品の既定表示は変更しない。

関連Storybook136件、単体3件、型チェック・変更箇所Lint、SPA/RSC build・10経路描画・SPAの11経路JS上限が成功。マウス・Space・Tab、無効状態、長文と44pxの領域、再取得での選択・入力保持を検査した。全タグ関連UIの準拠完了や実機入力の証拠とはしない。色の単一選択と、他の分類／選択部品の使用箇所を引き続き照合する。

## アイコン

9b9ef923の[使用箇所別の照合](dads-browse-icon-inventory.md)を追加した。配信される14分類の入口、位置・寸法・名前・同じ操作範囲、通常色の根拠と全状態の残件を分けた。講座ドラッグの可視ラベル・日英の操作説明と通知・description参照を修正し、通常SPA8条件を確認した。下記はそれ以前の修正履歴である。

参照: [概要](https://design.digital.go.jp/dads/foundations/icon/)・[アクセシビリティ](https://design.digital.go.jp/dads/foundations/icon/accessibility/)（2025-07-30更新）。位置による4分類、ラベルとの組み合わせ・代替テキスト・リンクの範囲・単独使用・コントラストの各節を読んだ。

静止進捗は可視テキストとprogressbarの名前を持ち、砂時計は装飾として隠す。タグ削除は可視ラベルを付け、対象の名前をボタンのaccessible nameにも含める。通知アイコンの日英は個別検証済み。インストール済みLucide実装にも、独立したアクセシビリティ属性を指定しない場合のaria-hiddenがあり、既に隠れているアイコンへ一括した改変は行っていない。全使用箇所の位置・色・単独使用の照合は継続する。

### 動画カードの代替画像アイコンの色

2026-12-05に上記公式2ページを再確認した。公式はラベルとの併用、ラベルとアイコンを同じリンク範囲にすること、装飾の代替テキスト、単独使用時の名前と44pxの領域、原則4.5:1以上の配色を指定している。確実に非テキスト用途だけの場合の3:1条件を、他のアイコンへ一括して適用しない。

`VideoPlaceholder`のgray-500／gray-200は2.493:1、`MissingVideoPlaceholder`のgray-420／gray-100は2.431:1だった。閲覧カードでは両方のアイコンをgray-700にし、それぞれ5.264:1／6.773:1へ変更した。色値はdigital-agency.cssの#4d4d4d・#cccccc・#e6e6e6からsRGB相対輝度で計算した。文字ラベルと同じ主リンク内にあり、画像を独立した操作や情報源にはしない。SPAのdecorative経路、RSCの直接表示と再利用表示の3経路へ明示指定し、共通部品の既定色と従来の行表示は維持した。講座代替画像のgray-600／gray-100は4.601:1で、ここは変更していない。

関連単体18件、VideoCard Storybook16件、型検査・対象Lintが成功。追加のBrowseNoMediaでは実Chromiumのcomputed color/backgroundと、装飾扱い・題名付き主リンクを確認した。この局所修正を全アイコン・全状態の照合完了とは扱わない。

## リンクと余白

8296dd04の[該当節・使用箇所・状態・余白の照合](dads-browse-link-spacing-review.md)を追加した。概要とアクセシビリティの全節を確認し、カードの押下・訪問済み・focus、設定の外部案内名、gridとリンク領域を追加検証した。全状態・実機・全領域の完了には拡張しない。以下は以前の確認履歴である。

参照: [リンクテキスト](https://design.digital.go.jp/dads/foundations/link-text/)（2025-10-29更新）、[余白](https://design.digital.go.jp/dads/foundations/spacing/)（2024-05-30更新）。それぞれ基本構造・色・状態・別タブ等と、機能・種類・ルール・例の各節を読んだ。各アクセシビリティページと全使用箇所の照合は別途必要である。

カードの主リンクは画像とタイトルを含み、管理操作はリンクの外に置く。題名には常時下線があり、ホバーでレイアウトが動かない。フォーカスと別タブの言語リンクには既存検査がある。一方、カードの訪問済み表示と、設定等の外部／別タブリンクのアイコン・名前は最終照合を残す。

余白は同種の要素で共通部品を使う。現在はカード内部16px、カード間34px、フォーム説明と入力の間隔等をコードに記録できる。公式の8px例を全要素への固定値とは解釈せず、部品の定義と内容の階層を優先する。最終画面での密度・拡大・フォーカスと領域間の余白は引き続き確認する。
# 色選択の追加検証（2026-12-05）

ページ内タグ作成の色を、fieldset・legendと同じnameを持つネイティブラジオで表現した。既存のapp-radioを再利用し、色名を日本語・英語で表示する。青の初期選択とAPI値は維持し、処理中は変更できない理由を表示する。既存ダイアログの呼び出しは変更していない。

単体2件、Chromium Storybook17件、型チェック、対象Lintが成功。Chromiumでは矢印キーで選択が移り、選択済みが1つであること、操作だけでAPIを呼ばないこと、ラベル全体の44px以上の操作領域、失敗時の色保持を確認した。既存の小さい色ボタンはLinux CIで幅43.078125pxとなっていたため、検査値を緩めずラベルに最小幅・高さ44pxを設定した。

別途、334efc49のCIではdashboardのJavaScript gzipが417444 bytesとなり既存上限417000を超過。ライブラリのタグ管理を開いたときの遅延読み込みへ変更し、読み込み中は既存の静止進捗を表示する。変更後のローカルビルドでは414294 bytesとなり、既存上限を変更せず11経路の回帰チェックに成功した。150000 bytesの目標達成ではない。

全単体2371件、型チェック、対象Lint、SPA/RSC buildと10経路の描画が成功。遅延読み込み後も、削除中の閉じる操作の制限、失敗通知、再表示時のエラー消去を実際のuseTags・query clientを使う3件で検証した。これらのローカル成功はPR全体のCI成功を意味しない。

## カードの訪問済みリンク（2026-12-05）

見出しの固定青色が訪問済みの区別を妨げていたため、親リンクのvisited状態でmagenta-900へ変更する。常時下線、ホバーの下線、フォーカス枠は維持する。共通リンクの既存トークンと合わせ、メタ情報の文字色は変更しない。

ego-browserの実ChromiumでLinkHistory Storyの別文書リンクをクリックし、履歴で戻った前後のスクリーンショットを直接比較した。未訪問の青から訪問済みのマゼンタへ変化し、下線が維持された。画像はローカルの `/tmp/videoq-card-history-before.png`、`/tmp/videoq-card-history-after.png`。computedStyleで訪問履歴を判定した結果ではない。同一文書内のhashだけでは変化を証明できなかったため、専用Storyは実際の別文書へ遷移する。実環境の全履歴状態・端末の検証完了とはしない。

## 説明テキストエリア（2026-12-05）

[公式の使い方](https://design.digital.go.jp/dads/components/textarea/usage/)のパーツ・設計原則・入力フィールドの大きさ・文字数制限を確認した。アップロードの説明は任意入力で、作成経路の文字数上限は設定されていない。MCP等の別経路の上限をここへ持ち込んだり、根拠のない上限カウンターを追加したりしない。文字数以外のtextValueFailure検証は維持する。講座の説明は既存の単一行Inputであり、このTextareaのカウンター条件とは区別する。

ページ内のファイル／YouTubeアップロード説明欄を縦方向に拡大可能とし、初期4行、横方向の画面内制約を保つ。共通Textareaや既存ダイアログの既定値は変更しない。単体18件・関連Storybook54件・型チェック・対象Lintが成功。追加Storyでは和文画面と英語スマホ幅で、ブラウザーのresize: verticalとrows=4、複数行入力の保持を確認した。実際のドラッグや、キーボードだけで長い説明全体を読む操作の最終確認は残る。

追加確認（d14616d3、2026-12-05）: ローカルStorybookのInlineDescriptionをego-browser実Chromiumの390×844pxで表示し、60段落・1,310文字の和文を入力した。Command＋下矢印でselectionEnd=1,310、Command＋上矢印でselectionStart=0・scrollTop=0となり、末尾へ戻った後のTabで送信ボタンへ移れた。右下のサイズ変更ハンドルを実際のポインター操作で65px下へドラッグし、高さ142.75→207px、横幅343pxの維持、全文保持、横はみ出しなしを観測した。[拡大後の説明欄](images/description-resized-390.png)では末尾の第60段落を目視した。送信やファイル選択は行っていない。この追加確認で上記のドラッグ・長文内キーボード移動の残件を補うが、物理タッチ・実IME・読み上げの証拠にはしない。

## 角と高さの対応付け（2026-12-05）

参照: [角の形状](https://design.digital.go.jp/dads/foundations/corner-shapes/)の全3節、[エレベーション](https://design.digital.go.jp/dads/foundations/elevation/)の表現・高低差・固有の高さ・オーバーレイ・基準・シェード、および[アクセシビリティ](https://design.digital.go.jp/dads/foundations/elevation/accessibility/)の全3節を確認した。角は全要素を同じ値にする条件ではなく、部品ごとの定義と一貫性を照合する。影は境界のコントラストを代替しない。

| 使用箇所 | 現在のコードと残件 |
| --- | --- |
| BrowseCard | 外形と主リンクrounded-8、画像は上2角rounded-t-8。影を付けずborder-solid-gray-600で境界を示す。hoverでも高さを変えない |
| ページ内フォーム | BrowseFormSurfaceは通常のsectionで、独自の影・シェードなし。各入力はInput/Textareaのrounded-8と境界線。ラジオと色見本の円形は役割を分ける |
| 言語メニュー | LanguageSelectorMenuのrounded-8・border-solid-gray-420・shadow-1を保持。親ヘッダーとの重なりは最終画面確認も必要 |
| 閲覧シェルの開閉メニュー | 閲覧シェルに限定して不透明白の背景・全周1px境界を指定し、強制カラー時はCanvasTextで示す。非モーダルのため、閲覧シェルの外側クリック用領域は透明にした。全準拠とは判定しない |
| ダークモード | この変更に新しいダーク配色を導入していない。既存ライトの見た目をダーク対応済みとは扱わない |

CSSのz-indexの数値を、そのままDADSの高さレベル番号と見なさない。公開ページとチャットで共有するヘッダーCSSの変更は、閲覧シェルに限定できるかを先に確認する。

境界追加後のAppNav関連Storybook21件・型チェック・対象Lintが成功。追加のBrowseMenuBoundaryではスマホ幅で全4辺の1px境界とEscape後の起点フォーカスを確認した。forced-colorsのCSS指定は追加したが、この時点では実際の強制カラー画面の証拠は未取得である。直前のc4b1ffec時点の全単体2371件・Storybook910件、SPA/RSC build・10経路描画・11経路JS上限・Node HTTP24件の成功と、この追加分の個別検証を区別する。

追加確認: 7f02bb69のego-browser実Chromiumでforced-colors: activeを有効にし、390×844で開閉メニューを表示した。4辺の幅1px・色rgb(0,0,0)、画面幅とscrollWidthがともに390px、Esc後に起点へ戻ることを確認。`/tmp/videoq-menu-forced-colors-390.png`を直接目視し、白いページ上に黒の境界が残ることを確認した。OSの実ハイコントラスト設定や実端末の代替証拠ではない。

非モーダルの補正: 背景へフォーカスを移せるメニューに視線遮断の暗いシェードを使わないよう、閲覧シェル内だけ外側クリック領域を透明にした。既存の外側クリック・Esc・起点復帰と、チャット等のheaderモードは維持する。関連Storybook21件は透明背景と境界を含め成功した。

### SPAで残る影の独自指定（a707fe5bでソース再確認）

上の対応表だけでエレベーションの照合完了とはしない。`styles/digital-site.css`の共通`.site-header-dropdown`には `0 .25rem .25rem #00000029` の独自shadowが残る。閲覧用の後続規則はborder・背景・backdrop-filterを変更するが、shadowは上書きしていない。言語メニューの `components/ui/language-selector.tsx` は `shadow-1` を使うため、両方が同じトークンを使うという説明は誤りになる。

次の実画面確認では、閲覧メニューの開閉・ヘッダーとの重なり・影と境界、言語メニューとの同時表示可否を確認し、閲覧に限定したトークン適用の要否を判断する。公開ページとチャットで使う共通規則全体へ変更を広げない。現時点では製品CSSを変更せず、この独自指定を未解決として保持する。

`BrowseFormSurface.tsx`のinline経路はsectionで、非inline経路は既存Dialog。`TagManagementModal.tsx`もinlineだけ `shadow-none` を渡す。sectionに影がないという事実を、Dialogを含めた全呼び出しへ広げない。`app-focus`の黄色いbox-shadowはフォーカス表示であり、浮き上がりのshadowとは区別する。ソースの指定を再確認した記録で、今回新しい描画・強制カラー検査を実施したものではない。

## 色の計算と背景の補正（2026-12-05）

参照: [カラー概要](https://design.digital.go.jp/dads/foundations/color/)のキー・共通・機能・アクセント・セマンティック各節と、[アクセシビリティ](https://design.digital.go.jp/dads/foundations/color/accessibility/)のコントラスト・ブランド色・前景と背景の指定・色覚多様性を確認。以下はdigital-agency.tokens.jsonのsRGB値から相対輝度を計算した結果であり、画面全ピクセルや全状態の自動監査ではない。

| 使用箇所／前景・背景 | 比率 |
| --- | --- |
| 本文 gray-800／白 | 12.635:1 |
| 補足 gray-700／白 | 8.453:1 |
| 入力・カード外周、補足 gray-600／白 | 5.742:1 |
| タグ候補補足 gray-600／gray-50 | 5.129:1 |
| カードリンク blue-1000／白、visited magenta-900／白 | 14.220:1、8.500:1 |
| ナビ現在地 key-1000／key-100、hover key-900／key-50 | 11.317:1、9.746:1 |
| ラジオ選択 key-900／白 | 11.096:1 |
| フォーカス黒／yellow-300 | 14.737:1 |
| 主ボタン白／key-900、hover白／key-1000 | 11.096:1、14.220:1 |
| エラー文字error-1／白 | 4.599:1 |
| メニュー境界gray-420／白 | 3.033:1（文字には使用不可） |
| 通知の非テキストsuccess-1、warning-yellow-1、warning-orange-1／白 | 3.453:1、3.025:1、3.182:1（文字4.5:1の証拠ではない） |

メニューの背景は元の白88%では下地が黒の場合に約#e0e0e0となり、gray-420境界との比が2.298:1に下がる。不透明白へ限定して3.033:1を確保し、下の内容の透過とぼかしも取り除いた。AppNav Storybook21件・対象Lintが成功し、追加Storyは背景色の不透明白も検査する。公開ページ・チャットの背景には変更を波及させない。

選択はチェック／ラジオ、現在地はaria-currentと文字の強調、エラーは記号と説明を併用する。無効色を通常の本文へ使わず、使えない理由は通常コントラストの説明として別に表示する。残件は全ボタンのactive等の色組、設定の利用量、画像に隣接する領域、全使用箇所と状態の対応付けである。

### ボタンの追加状態と利用量

button-styles.tsのactiveも同じ相対輝度式で照合した。主ボタン白／key-1200は17.966:1、アウトラインhoverのkey-1000／key-200は9.810:1・activeのkey-1200／key-300は9.047:1、テキストボタンhoverのkey-1000／key-50は12.489:1・activeのkey-1200／key-100は14.298:1・focusのkey-900／yellow-300は7.786:1。すべて文字4.5:1を満たす計算であり、全上書き箇所まで証明した結果ではない。

設定のDashboardUsage／DashboardStatsは白い設定本文にgray-800の値、gray-700のラベルと単位、gray-600の区切りを置く。各比率は上表の12.635／8.453／5.742:1。使用量は数値と上限・単位を直接表示し、薄いグラフの色だけから値を読む構成にしない。gray-200の行区切りを、操作可能な部品の外周として扱わない。

設定の再取得成功時には操作ボタンが消えるため、ボタンまたはbodyにフォーカスが残っていた場合だけ利用状況regionへ移す。待機中に外側の操作へ移った場合は維持する。実際のquery clientを使う単体5件、型チェック・対象Lintが成功。統計APIまたは講座APIの失敗から再取得する2経路で、失敗を0件として表示しないこと、処理中表示、成功後のフォーカスを確認し、外側のフォーカス維持も別ケースで確認した。実読み上げの確認とは区別する。

## リンク名と余白の追加照合（2026-12-05）

[リンクのアクセシビリティ](https://design.digital.go.jp/dads/foundations/link-text/accessibility/)の目的・曖昧なテキスト・ターゲットの全節と、[余白のアクセシビリティ](https://design.digital.go.jp/dads/foundations/spacing/accessibility/)の全節を確認した。本文の両端揃えと、flexのjustify-betweenによる部品配置は区別する。対象の新規閲覧部品は全角空白やnbspで文字位置を合わせない。

| 使用箇所 | コード上の対応 |
| --- | --- |
| BrowseCard | 主リンク名は可視の動画／講座タイトルと一致し、画像と題名を一つのリンクにする。管理操作はリンク外。常時下線・訪問済み色・フォーカスを持つ |
| BrowseNavigation | ホーム・講座・料金・設定・管理の画面名とhrefを対応付け、権限で管理入口を制御。現在地はaria-current。画面遷移をボタンへ置き換えない |
| 講座0件の補助入口 | UtilityLinkの「ライブラリへ」の文言で/videosへ遷移。講座作成は別のButtonとして区別する |
| 初回ガイド | 文字起こし・講座追加・質問の各段階の文言と、動画または対象講座のリンクを対応付ける。登録はonUpload操作。新規タブは追加していない |
| 閲覧グリッド | 共通BrowseGridの2.125rem（通常34px）間隔。カード内本文padding16px、本文要素間8px、補助操作gap16px。8の倍数へ機械的に変えず、カードの既存仕様を優先する |
| 閲覧シェル・見出し | BrowseWorkspaceの左右24px・上32px・列間32px。BrowsePageHeaderは下24px・折返しの操作間16px。PC左ナビと本文を同じ共通部品で配置する |
| 設定利用量 | 定義リストの各行上下16px、スマホはラベルと値を縦並びにして4px間隔、PCは24px間隔で横に配置。数字の位置合わせに空白文字を足さない |

これは名前・コードと間隔の照合であり、全幅のポインター領域非重複や実読み上げを済ませた証拠ではない。初回ガイド取得エラーの通知アイコンには他の通知と同じcommon.notificationTypes.errorを渡し、英語画面に日本語の既定名が残らないよう補正した。

## レイアウトと本文への移動（2026-12-05）

[レイアウト概要](https://design.digital.go.jp/dads/foundations/layout/)のグリッド・ブレークポイント・列構成の全節と、[アクセシビリティ](https://design.digital.go.jp/dads/foundations/layout/accessibility/)の可変レイアウト・論理順序を確認。768pxは公式の設定例であり、すべてのコンテナを一律768pxで切り替える義務とは解釈しない。

BrowseWorkspaceは本文をminmax(0,1fr)とmin-w-0で可変にし、左ナビはlg以上で表示する。狭幅でも共通ヘッダーのメニューから同じ画面へ移動できる。カードはauto-fillで列数を減らし、データの並び順をDOM順として保つ。コースの並び替えは配列の順序を更新し、CSSのorderだけで見た目を交換しない。overflow-hiddenは画像のクロップに限定し、本文の横スクロールを隠して解決したとはしない。

固定領域はAppNavのResizeObserverで実ヘッダー高をCSS変数へ反映し、htmlのscroll-paddingと左ナビのtop／max-heightに用いる。ページ内フォームはscroll-marginとscrollIntoViewを使う。このコード確認を、ソフトウェアキーボード・実セーフエリア・ネイティブ200%の成功へ拡張しない。

繰り返されるヘッダーと左ナビをキーボードで通過せず本文へ進めるよう、閲覧シェルに限って「本文へ移動」／「Skip to content」を追加。Tab時に表示し、Enterでfocus可能なmainへ移動する。共通AppHeaderViewを使うSPA/RSC両方に渡し、通常のheaderモードには追加しない。client境界はBrowseSkipLinkのみとし、本文への移動で検索・hash・履歴を変更しない。修飾クリックは標準リンク動作へ渡す。

関連単体23件・Storybook23件・型チェック・対象Lintが成功。日英の追加Storyでは最初のTabでリンクが可視となり、Enterでmainへフォーカスし、URLが変わらないことを検査した。実読み上げ・ビルド済みRSCでの操作確認は別途残る。

09309407の追加確認: `/api`をローカルfixtureへ向けたビルド済みRSCをego-browserで操作し、日本語1440×900と英語390×844の動画一覧でリンクからmainへフォーカスできることを確認した。日本語はmain上端116.891px／ヘッダー下端100.891px、英語は88px／72pxで、本文が固定ヘッダーの下へ16px空いて見える。両方ともscrollWidthとclientWidthが一致し、元のURLを維持。英語は`?status=completed#retained`も保持した。

ego-browserの通常focus／Tab操作がbodyへ戻るケースがあったため、同じブラウザーでDOMのfocus状態を調べ、リンクへフォーカス後に対象指定のEnterで実動作を検証した。これを実RSCの「最初のTab」の成功とは扱わない。最初のTabはStorybook Chromiumの証拠と区別する。`/tmp/videoq-rsc-skip-main-en-390.png`を目視し、本文のフォーカス枠と見出しがヘッダーに隠れないことを確認。fixtureのみにアクセスし、実データ操作は行っていない。所有するfixtureサーバーとTaskSpaceは終了した。実読み上げ・実端末・ネイティブズームは引き続き未確認である。

### 全体検証で見つかったタイミング問題の補正

利用状況の再取得後フォーカスは、最初の個別検証では成功したが、全体のカバレッジ実行で失敗した。requestAnimationFrameがReactのDOM更新より先に実行される場合があるため、成功とフォーカスの条件をrefへ保持し、更新後のuseLayoutEffectで移動する方式へ変更した。待ち時間を延ばして回避せず、外側のフォーカスを保持する条件も維持する。

本文スキップは6件の単体検証を追加し、通常操作での本文フォーカス・スクロール要求、Ctrl／Meta／Shift／Altの標準動作、移動先未マウント時のhrefフォールバックを確認した。jsdomにはscrollIntoViewがないため当該テストの要素だけをstubし、実スクロールは前述のChromium証拠と区別する。

修正後の全単体2378件（226ファイル）が成功し、行カバレッジ96.32%。同じ実装の全Storybook913件（67ファイル）も成功した。ローカルの行カバレッジは、1900e315の正式CodeCov変更行98.03%（基準96.02%、成功）とは別指標・別headである。全体テストと並行した型チェック／ビルドがテスト用一時TSXを拾ったため、以後は単体→型チェック→Lint→ビルドの順に実行する。一時ファイルを削除したり、型検査の対象を除外したりして回避していない。

## チャットへ適用しない境界の再確認

e18b65fdの差分を、実際のmerge-base `c1240b1ca481782c324c989c6f59aa6fa3b6b4bc` と比較した。`components/chat`、`components/video/qa`、`components/video/detail`、`components/video/course-detail`、`useCourseViewerLayout.ts`、`rsc/CourseViewer.tsx`、`rsc/ServerCourseDetail.tsx`、`rsc/ServerSharedCourseView.tsx`、`index.css`、`digital-agency.css`に差分はなかった。

| 適用境界 | 確認したコード |
| --- | --- |
| SPA | App.tsxの/videos・/videos/coursesだけvariant=browse。/videos/:id・/videos/courses/:idはvariant=viewerを維持し、AppPageShellはviewerでは子をそのまま返す |
| RSC | ServerAppShellはpathが/videosまたは/videos/coursesに完全一致した場合だけbrowse。講座詳細・共有講座のrouteはそれぞれ既存のServerCourseDetail・ServerSharedCourseViewを返す |
| 共通ヘッダー | AppHeaderViewのskipはbrowseとskipLabelがある場合だけ表示。言語フォーカス退出の動作もAppNavではsidebarモードに限定する |
| CSS | digital-site.cssの追加はsite-header-browse、browse-search-shell、新規の検索フォーム用クラスが対象。既存のチャット・viewer用の共通規則を置換していない |
| 共通フォーム | TagCreateDialog・TagSelector・説明Textareaの閲覧画面向け変更はinline／browse opt-in。既存呼び出しの既定値は維持する |

この差分検査は、実端末のチャット操作や最終headの全幅画像比較に代わる証拠ではない。以前のe2dc42b3との390px／1440pxのfixture比較も、merge-baseとの直接比較とは区別したまま記録する。

## 初期表示と28条件の確認

cd829638後のビルド済みRSCを、動画ホーム／講座一覧×日英×320・360・390・430・768・1280・1440pxで確認した。最初の計測では320×844の動画ホームで題名下端が864.594pxとなり、初期表示から外れた。並び順を状態・タグと同じnative details内へまとめ、開閉の名前を「並び順・状態・タグ」／「Sort, status and tags」に変更した。PC／スマホで同じDOMと同じ選択値を使い、重複selectは追加しない。

修正後の28条件では、scrollWidthとclientWidthが一致し、本文・24カード・動画検索へ到達できた。先頭カード題名下端も全条件で画面内。320pxの動画ホームは753.406pxへ改善した。並び順は閉じている間は不可視で、開けば操作できる。可視判定はnative checkVisibilityを使い、閉じたdetails内でもgetBoundingClientRectに寸法が返ることと区別した。観測値は[幅別記録](browse-width-matrix.json)、代表4画像は共通設計の画像を更新した。すべてローカルの50件fixtureであり、216件・長文・実端末の確認と混同しない。

英語320pxで詳細を開いてタイトル順へ変更し、status・tags・sourceのURL条件、未送信の検索文が保持されることを確認。戻るではuploaded_at_desc、進むではtitle_ascが復元された。URLだけの変更直後ではなく、selectの値が更新されるまで待って観測した。関連単体29件が成功。fixtureサーバーとTaskSpaceは終了した。

## ビルド済み画面のaxe確認

Storybookのpreview全体はa11y test: todoだが、Pages/Course ordering等にはerrorへの個別上書きがある。個別の厳格な検査も、全914件すべてに同じアクセシビリティ合否条件が適用されている証拠とは扱わない。設定は変更せず、ego-browserの実Chromiumでビルド済みRSCにインストール済みaxe-core 4.13.0を直接適用した。対象タグはwcag2a・wcag2aa・wcag21aa・wcag22aa・best-practice。規則の除外は追加していない。

最初の2画面×日英×320／1440pxの8条件でviolationsは0件、動画ホームのvideo-captionが要確認となった。対象は本文への題名リンクに付随し、controlsなし・mutedでホバー再生するサムネイルであり、独立した視聴プレーヤーではない。既存のCoursePreviewと同様にaria-hiddenとtabIndex=-1を指定し、YouTube画像も空altとする。SPAはbrowseバリアントに限定し、既定rowの画像名・プレーヤーは維持する。RSCのLibraryThumbnailはServerVideoCardの閲覧カードだけが呼ぶことを確認した。

修正後の8条件はviolations・incompleteとも0件。実際にマウントされた動画にもaria-hidden=true・tabIndex=-1・muted=true・controls=falseを確認した。単体14件・VideoCardのStorybook15件が成功し、追加Storyではホバー再生・停止・題名リンクを維持することも検証した。

英語の追加6状態（メニュー、詳細条件、PC言語メニュー、アップロード、必須エラー、タグ作成）でもviolationsは0件。必須エラーはファイルとタイトルの2件を表示し、ファイル入力へフォーカスした。メニュー背面とタグ作成時のヘッダーという重なりのある領域にcolor-contrastのincompleteがあったため別記した。タグ作成を安定後に色規則だけで再確認するとincompleteは0件だったが、初回の全規則結果を無条件に成功へ置換していない。結果は[自動検査記録](browse-accessibility-audit.json)に保存。axeが判定できない実読み上げ・実端末・ネイティブズーム等のゲートは未達のままである。

フォームをキャンセルして起点へ戻し、fixtureサーバーとTaskSpaceは終了した。本番の動画・タグは作成／削除していない。

## e13703c7のSPA／RSC同条件確認

StorybookのMemoryRouter内の確認とは別に、`VITE_API_URL=/api`でSPAを実ビルドし、distをローカルの匿名API fixtureとともに配信した。同じ製品ソースのRSCも別ポートで実ビルド・配信した。前回のSPA記録では、日本語URLから保存言語の英語へ転送された14条件を日本語確認として数えていた。これは記録の誤りであり、保存言語の製品動作は変更していない。今回、実際のpathnameとhtml langの一致を必須にして、両方で動画ホーム／講座一覧×日英×7幅の56条件を再検証した。各計測はscrollY=0へ戻して記録した。

- [RSC観測値](browse-width-matrix.json)と[SPA観測値](browse-spa-width-matrix.json)はともにsource=e13703c776f86b3971da19c56a94c80797de0aaf。各rendererで28条件、いずれもscrollWidth=clientWidth、先頭カード題名が初期表示内、動画検索へ到達できた。可視ヘッダー操作の矩形同士に1px超の重なりはなく、ビューポート外へのはみ出しもなかった。
- 各条件のhtml langを確認し、/videos・/videos/coursesはja、/en配下はenとなった。PC左ナビ・ヘッダー検索と、狭幅での本文検索の切り替えも記録。50件の同じ匿名fixtureを使用し、別の216件・長文の証拠とは混同しない。
- SPAの320pxと1440px、2画面×日英の8条件でもaxeのviolations・incompleteは0件。[SPA自動検査と操作記録](browse-spa-accessibility-audit.json)に保存した。
- SPAの英語320pxで並び順を変更し、status・tags・sourceと未送信検索文を保持した。戻るでuploaded_at_desc、進むでtitle_ascが復元し、本文スキップでもURLが変わらずmainへフォーカスした。RSCでの同等の操作証拠は前節の記録と区別する。

SPAの動画390pxと講座1440pxの画像も目視し、共通シェル・カードの構成を確認した。固定UAのviewport確認であり、物理端末・タッチ・IME・セーフエリア・ソフトウェアキーボード・ネイティブズームの代替とはしない。所有する2つのfixtureサーバーとTaskSpaceは終了し、通常のSPA／RSCビルドへ戻した。

## 同じ製品ソースでの長文・空状態の追加確認

ローカルfixtureに216件の動画、30タグ、長い動画題名・タグ名、30件の長い講座名、動画0件・講座0件・動画0件の講座1件を追加した。既存のmultiモードは50件のまま維持する。`videoq.fixture.library`はempty・single・216・216-long、`videoq.fixture.tags`は0・14・30、`videoq.fixture.courses`はempty・single・30-longを選べる。いずれも匿名の合成データである。

[追加48条件の観測値](browse-data-scenarios.json)はSPA／RSC・日英・320／1440pxを組み合わせ、実URL・言語・初期スクロール位置を照合した。全条件で横はみ出しと可視ヘッダー操作の重なりはない。空ライブラリでもタグが14／30件残る8条件ではタグ管理へ到達できた。216件の動画には完了・処理中・エラー・待機中を含む。320pxでは長い動画題名の冒頭は画面内だが、全文を読むには縦スクロールが必要であり、短い題名の全体表示と区別する。

`node --test scripts/test-rsc-node-server.mjs`は26テスト成功。追加2テストで旧50件の互換性、216件のページング・状態集計・絞り込み、空状態のタグカタログ、講座0／1／30件と所有・参加状態を検証した。この追加確認はaxe・実端末・読み上げの代替ではない。

## タグ絞り込みの複数選択

絞り込みのタグ候補に残っていた14pxのチップラベル風ボタンを、既存Checkboxのlgサイズと16N170のラベルに変更した。[公式チェックボックス](https://design.digital.go.jp/dads/components/checkbox/)はフィルターのオン・オフと複数選択を用途に挙げ、[チップラベル](https://design.digital.go.jp/dads/components/chip-label/)は分類の表示と定義する。色は装飾のドットとし、選択状態はチェックとaria-checkedで伝える。ラベル全体から選択でき、長文は折り返す。

SPAは既存の選択コールバック、RSCは既存の委譲クリックによるURL更新を使う。ライブラリ以外のタグ部品とチャットは変更しない。既存のURL・履歴・検索文保持の検査をcheckboxへ更新し、ラベルクリックとSpaceで1回ずつ切り替わる検査を追加した。関連27テスト・型検査・Lint・SPA／RSCビルドと既存JS予算を通過した。

c7302c64の製品ソースを実ビルドし、SPA／RSC×日英×320／1440pxの8条件で確認した。[観測値](browse-tag-checkbox-audit.json)では実URL・langが一致し、ラベルクリックで選択、Spaceで解除、ordering・source・未送信検索文を保持した。選択領域44×44px、ラベル16px、横はみ出しなし。216件・30タグの合成データを使用し、[320pxの長いラベルと選択状態](images/tag-checkbox-320.png)を目視した。先のe13703c7の全56幅条件をこの変更後にも繰り返したとは扱わない。

## 講座一覧の再試行とフォーカス

RSCのCourseResultsでは再試行ボタンが成功時に消え、キーボード操作の位置がbodyへ落ちる経路があった。結果枠をローカライズされた名前のregion・tabIndex=-1・既存app-focus付きとし、再試行の待機が終わって成功した場合にフォーカスする。再び失敗した場合は再試行ボタンへ復帰する。待機中に別の操作へ移った場合や、明示的な再試行以外の更新では移動させない。待機を観測した1回の試行に限定し、結果の成否にかかわらず復帰予約を解除する。

CourseResultsの17テスト成功。追加3ケースで初回取得の復旧、追加ページの復旧、再失敗、別要素へ移動した場合の維持を検証した。型検査・対象Lint・RSCビルド・10経路の描画が成功。SPAの処理・チャットは変更しない。この経路の実ブラウザーと読み上げの確認は残る。

3c8dcf6dの実RSC確認: ローカルfixtureの講座取得だけを失敗／待機／成功へ切り替え、日本語1440px・英語390pxで初回取得の再試行3状態を検証した。[6条件の観測値](course-retry-focus-audit.json)では成功時に名前付き結果region、再失敗時に再試行ボタンへフォーカスした。待機中にShift+Tabで作成ボタンへ移った場合は、その同じ要素を維持した。各条件で実URL・langが一致し、横はみ出しなし。[英語390pxの復旧後](images/course-retry-success-390.png)を目視し、結果上端151.375pxとヘッダー下端72pxを観測した。

背景タブを操作した直後にはSessionBoundaryが認証を再確認して内容を一時的に隠すため、それを再試行操作の失敗と数えない。初期読み込み・セッション確認のidleと実ウィンドウのfocusを待ってから、実際の再試行クリックを行った。SessionBoundaryの安全機構は変更していない。実ブラウザーのこの記録は初回取得のポインター再試行とShift+Tabを対象とし、追加ページの復旧は上記単体テストの証拠、実読み上げは未確認として分ける。所有するfixtureサーバーとTaskSpaceは終了した。

## 開いたメニューと主要ナビゲーションの名前

3ed78bf0の実SPA／RSCでaxe-core 4.13.0の5タグを使い、日英・320／1440pxの通常16・フィルター8・メニュー16条件を検査した。PCメニュー8条件では、開いたメニューと左ナビが同じ名前のためlandmark-unique違反となった。通常・フィルターでは違反はなかった。

aa61fad7で閲覧の左ナビだけを「主要ナビゲーション／Primary navigation」に変更し、開くメニューの「すべてのメニュー／All menus」と区別した。共通ヘッダー・チャットの既定ラベルは変更していない。同じ40条件を再検査して違反0件。通常とフィルターの24条件ではincompleteも0件、メニュー16条件にはcolor-contrastのincompleteがあり、重なりの自動判定不能箇所を削除せず保持した。[修正前後の記録](browse-final-accessibility-audit.json)を参照する。実URL・langを照合し、同じ匿名50件fixtureを使用した。型検査・対象Lint・SPA／RSC実ビルドが成功。実読み上げと全状態の準拠判定を代用しない。

### コントラスト保留の切り分け

同じaa61fad7のSPA／RSCで16条件・290件を追跡した。すべての理由は「別要素との重なりによって背景色を判断できない」であり、メニュー内の文字を指すものではなかった。各対象とhtmlまでの祖先について、開閉前後のcolor・background-color・opacity・filter・backdrop-filter・mix-blend-modeを比較し、290件すべて変化なし。表示範囲内の矩形の中央をelementFromPointで確認すると、126件は不透明なメニュー、164件は透明な外側クリック領域の下だった。これは中央点の確認であり、126件の要素全体が完全に隠れると判定したものではない。

全16条件で外側クリック領域はrgba(0,0,0,0)・opacity=1・filter/backdrop-filter=none・mix-blend-mode=normal、メニューは白・opacity=1・filter/backdrop-filter=none・normalだった。透明領域は下の配色を変えず、メニューで覆われた部分は不透明な白で隠れる。閉じた状態の自動検査と、開いたメニュー自体の自動検査の結果と合わせ、この290件を新しいコントラスト不足とは判定しない。axeのincompleteを削除したり、0件へ書き換えたりはしない。

[対象別記録](browse-menu-overlap-review.json)、[320px](images/menu-overlap-320.png)、[1440px](images/menu-overlap-1440.png)を保存し、画像も目視した。静止状態のこの16条件に限る確認であり、全ホバー・強制カラー・ズーム・実端末の結果へ拡張しない。通常ビルドへの復元と、所有するfixtureサーバー・TaskSpaceの終了を行った。

## 最新差分でのチャット維持

aa61fad7までの製品ソースをorigin/main（c3b57e4f）と照合した。components/chat、useChat系hooks、CourseChat／SharedCourseChat本体に差分はない。VideoDetailPage・VideoCourseDetailPageの差分はparseResourceIdのimport先整理のみ。SPAのviewerはAppPageShellでBrowseSearchProviderより前にreturnし、RSCのapplication-routeは `/`・`/videos`・`/videos/courses` 以外を対象外とする。追加した共通サイトCSSはbrowse用セレクター内で、ヘッダー検索用の追加クラスもviewerへ渡さない。

関連20ファイル・322単体テストが成功。詳細画面、送信・ストリーム制御・履歴・会話・フィードバック・所有者境界・RSCのチャット遅延読込を含む。これは2,382件の全体成功へ足す件数ではなく、今回の差分照合に対応する部分集合の再実行である。

共有講座の同一Storybook fixtureを、既存のDescriptionブランチe2dc42b3とaa61fad7で390×844／1440×844pxにして比較した。前者のworktreeがe2dc42b3・未変更であることも確認した。入力→動画一覧→AIに質問と移動しても文面を保持し、入力欄とタブの矩形は両幅で一致。両版にbrowseナビ・browseヘッダーがないこと、横はみ出しなしを確認した。[観測値](browse-chat-boundary-audit.json)と、[390px前](images/chat-before-390.png)・[390px後](images/chat-after-390.png)・[1440px前](images/chat-before-1440.png)・[1440px後](images/chat-after-1440.png)を保存し目視した。

純粋なmainビルド比較や、全所有者経路の実送信・引用・実端末の確認へは拡張しない。送信ボタンの有効状態は観測したが送信はしていない。既存のStorybookサーバーは維持し、今回のTaskSpaceのみ終了した。

## 通知と進捗の仕様対応

参照: [通知バナーの使い方](https://design.digital.go.jp/dads/components/notification-banner/usage/)（2026-11-27）と[進捗表示](https://design.digital.go.jp/dads/components/progress-indicator/)（2026-09-09）。通知はアイコンと題名が必須、本文は任意。特定内容に関係する通知は該当セクションに置ける。部分処理は動かない砂時計を使い、スケルトンで待機状態を代用しない。存在を確認できなかったprogress-indicator/usageページを根拠にはしない。

| 照合項目 | 実装の対応と残件 |
| --- | --- |
| 必須パーツ・種別 | ErrorMessage／MessageAlertはNotificationBannerのstandardを使用。アイコン・題名があり、本文なしの通知でも必須パーツは欠けない。対象の英語通知へiconLabelを明示する |
| 配置・操作 | アップロード、タグ、利用状況など該当セクション内へ配置。バナー全体を偽のリンクにせず、再試行は独立ボタン。対象バナーは固定表示や独立した閉じる操作を追加していない |
| 通知の意味 | アップロードの失敗はalert、警告・成功・利用者の中止はstatusとして区別。中止をAPI失敗として表示しない |
| 部分進捗 | BrowseProgressは装飾として隠した静止砂時計、処理名、必要時の数値を持つ。数値なしで完了率を偽らない。追加Storyでは実Chromiumの46%・accessible name・非アニメーションを確認 |
| 文字サイズ | ページ内VideoUploadFormFieldsの言語説明・圧縮不可理由・中止・圧縮結果・進捗数値を16N170へ統一。既存ダイアログの14N130の既定値へ変更を波及させない |
| RSCの待機表示 | LibraryResults／CourseResultsの追加読込、LibraryActions／CourseCreateと各島の初期待機をBrowseLoadingStatusへ共通化。従来のstatusの中に、処理名付きの静止進捗を置き、ライブ通知を維持する |

上記の文字サイズ変更は単体18件・VideoUploadFormFields Storybook23件、型検査・対象Lint・SPA／RSCビルド・11経路の既存JS予算・10経路の描画が成功した。通知・進捗の全状態や実読み上げを完了とする記録ではない。

RSCの待機表示変更は関連4ファイル・44単体テストが成功。実際に追加ページの応答を保留する既存テストへ、名前付きの進捗、status内の配置、砂時計の装飾扱い、架空のaria-valuenowがないこと、離脱時に残らないことの検査を加えた。ルート全体の背景再取得と、一覧末尾の追加読込は別の状態であり、追加読込のテストで進捗を検証する。型検査・対象Lint・SPA／RSCビルド・既存JS予算・10経路の描画・Node HTTP／fixture26件も成功した。実ブラウザーでの追加読込と島の準備状態、実読み上げの確認は残る。

0b4e9531の実RSC追加読込確認: 動画／講座×日英×390／1440px（高さ900px）の8条件で、匿名50件fixtureの追加ページ応答を保留した。24カードを保持して、処理名・静止砂時計・status内のprogressbarが表示され、aria-valuenowは未指定だった。応答を再開すると48件へ増え、最初のカードのDOMを保持し、待機表示が消えた。実pathname・langが一致し、横はみ出しなし。[観測値](browse-rsc-loading-audit.json)、[動画390px](images/rsc-loading-videos-390.png)、[講座1440px](images/rsc-loading-courses-1440.png)を記録し目視した。準備完了の判定はルーターと一覧の状態に限定し、独立した動画メディアの先読み完了とは混同しない。所有するfixtureサーバーとTaskSpaceは終了した。フォーム島の準備状態と実読み上げは別途残る。

### SPA browse menu shadow correction

The browse-only dropdown rule now uses `var(--shadow-1)`. The shared default for public pages and chat is unchanged. AppNav Storybook: 23 tests passed under Node 26.14.0 (`/tmp/videoq-menu-elevation-story.log`).

The actual Chromium Storybook component was reopened at 390 and 1440 CSS px. Both observations show the two-layer token shadow, white background, 1px border, menu top aligned to header bottom (72/80px), no horizontal overflow, and focus returned to the trigger after Escape. See [measurements](browse-menu-elevation-audit.json) and the [390px image](browse-menu-elevation-390.png), which was inspected directly. Task210 was finished. The first URL used an incorrect story ID; the registered ID was retrieved before navigating again. The story itself closes its menu, so measurement followed a fresh open after play completed.

This is Japanese, normal-color Storybook evidence at two widths. Final SPA, English, forced colors, simultaneous language-menu display, and physical-device coverage remain separate requirements.

Normal SPA follow-up at source 5e31c363: Node26.14 build succeeded. [Four actual SPA observations](browse-menu-elevation-spa-audit.json) cover English/Japanese at 390/1440px using 216-long synthetic videos, 30-long courses, and 30 tags. All show shadow-1, the border, transparent dismiss area, menu/header edge alignment, no horizontal overflow, and Escape focus return. Initial preferred locale was English; Japanese was selected through the product language menu. An initial script tried the desktop-only Language control after leaving the viewport mobile; after observing the current page, the script restored desktop width before switching locale and reran all four cases. No product workaround was added. Task211 and the temporary fixture were stopped. Physical devices, native zoom, forced colors, and all-menu simultaneous-state coverage are still outstanding.
