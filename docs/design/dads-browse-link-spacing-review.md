# 閲覧画面のリンクと余白

対象: 8296dd04。2026-12-05にDADS v2.18.3の該当ページを再確認した。SPAの動画ホーム・講座一覧、変更した設定画面と共有シェルを対象とする。この記録は全DADS・実機・読み上げの完了を宣言しない。

## 公式節との対応

| 参照 | 照合の項目 |
| --- | --- |
| [リンクテキスト概要](https://design.digital.go.jp/dads/foundations/link-text/) | 基本構造・色・Default／Visited／Hover／Active／Focus・新規タブと非HTML文書 |
| [リンクのアクセシビリティ](https://design.digital.go.jp/dads/foundations/link-text/accessibility/) | 目的が分かる名前、曖昧な「こちら」等を避けること、24pxを目安とする領域と隣接余白 |
| [余白概要](https://design.digital.go.jp/dads/foundations/spacing/) | 機能、padding／margin／行間等、同種要素の一貫性、関係・階層・レスポンシブ、基準単位を使う例 |
| [余白のアクセシビリティ](https://design.digital.go.jp/dads/foundations/spacing/accessibility/) | 全角空白やnbsp、両端揃えで配置を作らないこと |

8pxは例示の基準であり、全寸法を8の倍数に変える条件ではない。リンクの色だけを根拠に操作性を判定せず、名前・装飾・領域・状態を別に照合する。

## リンクの使用箇所と状態

| 使用箇所 | 現在の実装 | 証拠・範囲 |
| --- | --- | --- |
| 動画・講座の主リンク | `BrowseCard`に画像・題名・補足をまとめ、名前は題名。管理用buttonはリンク外 | 既存単体で入れ子の操作要素なしを確認。タイトルの常時下線、青、visitedのmagenta、hoverの太い下線。8296dd04でpointer押下中のorangeを追加 |
| カードのフォーカス | 主リンク全体に黒4px＋黄色の枠と背景。題名は青 | 押下のorangeはfocus-visibleでない場合に限定。orange-800／白は4.850:1だが、同じorange／yellow-300は3.404:1なので、黄色背景のfocus-visibleへ重ねない |
| 主要ナビ | `AppNav`＋`MenuListItemLink`。ページ名を表示し、現在地はaria-currentと太字・背景 | 本文のリンクとナビ部品を区別する。visitedを現在地と解釈しない。既存の通常・修飾クリック・言語・URL保持の回帰を参照し、今回の色実測には合算しない |
| 本文の誘導・設定アンカー | 導入ガイドは目的別の文字付きLink、設定は利用状況・アカウント等へのDaLink | 文字で行先を示す。設定アンカーの領域は下記で確認。別タブ化しない内部遷移を、外部アイコン付きに変えていない |
| 設定の外部案内 | TranscriptAPIとMoodle導入ガイドは通常のa、target=_blank、リンク内の末尾に名前付きimg | 8296dd04でアイコン名を日英化。リンクの名前にも行先と新規タブの案内を明示する。SVG名だけを結合した際の語の連結を避ける。href・relは既存の値を保持し、外部サイトへの送信・接続を行っていない |
| フッター | `UtilityLink`＋`AppFooter`。ホーム・法的文書等のショートカット、灰色＋下線、hoverとfocus | [ユーティリティリンクの使い方](https://design.digital.go.jp/dads/components/utility-link/usage/)の配置・用途と対応。本文カードと同じ色状態へ一括置換せず、共通部品の表示を保持。visitedの運用を含む最終全体照合は継続 |
| ファイルへのリンク | 今回追加した閲覧UIのリンクはページ／アンカーであり、PDF・ダウンロードを追加していない | 新たな形式・容量表示の対象なし。既存のチャット等にあるファイルリンク全体の判定へ広げない |

### 新しいブラウザー確認

[カードの状態と寸法](browse-card-link-states-audit.json)は、実ブラウザーのpointerとkeyboardを使った320／1440pxの記録。hoverは下線3px、pointer押下中は#c74700・下線1px、focus-visibleは青＋黄色背景＋黒4px。題名とリンクの幅・高さは各状態で同一、横はみ出しなし。[320pxの押下中](card-link-active-320.png)を目視した。

最初の計測はhoverの操作からmouse.downへ位置を引き継げず、pointer押下がリンク外になってactive=falseだった。観測したリンクの矩形へmouse.moveしてから押下し、同じ2幅を再実行した。DOMにactiveクラスを付けるなどの擬似状態は作っていない。キーボードのEnter保持では:active=falseの観測だったため、これを「keyboardのactive状態も確認した」とは扱わない。focus-visible時の色と寸法は確認した。

訪問済み色はcomputedStyleでは判定しない。`LinkHistory`の検証先に識別用queryを付け、[訪問前](card-visited-before-current.png)の青、通常クリックで別文書へ遷移して履歴で戻った[訪問後](card-visited-after-current.png)のmagentaを直接目視した。[訪問済みリンクへのキーボードfocus](card-visited-focus-current.png)では青＋黄色を確認。履歴を消去したり、CSSでvisitedを模擬したりしていない。この局所確認を全URLや全端末へ広げない。

## 余白の対応

| 領域 | CSS上の規則と関係 | 新しい実測・残件 |
| --- | --- | --- |
| ページ外枠と左ナビ | `BrowseWorkspace`のpx-6、gap-8、14remのナビ列。本文はmin-width:0 | 広い領域の区切りを部品内の間隔より大きくする。最新全幅・ネイティブズームは別の最終ゲート |
| 見出しと操作 | `BrowsePageHeader`の補足mt-2、全体mb-6、見出しと入口はgap-4のwrap | 名前・補足を近く、本文との区切りを大きくする。長文や幅別の既存記録は履歴として区別 |
| カードとグリッド | 内部padding16pxとspace-y-2、カード間2.125rem | 下記の320／1440pxで内部四辺16px、row／column-gap34px、6枚・横はみ出しなしを実測。同種カードの規則を共通化 |
| カード内の管理操作 | 主リンク外、境界線＋p-4、操作同士gap-4。ドラッグは文字付き | リンクと操作の範囲が重ならない。ドラッグの8条件と今回のグリッド測定は異なる確認範囲 |
| フォームのグループ | `BrowseFormSurface`のmy-6、欄のgroupはspace-y-4／space-y-1.5等、ラベル・説明・エラーを同じ欄に関連付ける | 共通Input等の定義を優先する。4／6／8px等の部品内の値を無根拠に8の倍数へ変えない。今回、全フォームの全状態を実測したという判定ではない |
| フォーム操作群 | `BrowseFormActions`のgap-3。狭幅は送信→中止、sm以上は行の逆順 | 12pxは同じ操作群内の区切り。既存の実変換・保持・Tab順の記録を参照し、物理タッチや全幅の結果へ読み替えない |
| 一覧失敗と結果 | 一覧の後にmt-6＋space-y-4。待機理由と再試行をまとめる | 講座の24条件で、初回／続きの位置、固定ヘッダーと復帰位置を確認済み。全ページの固定領域を一括して検証済みにはしない |
| フッターと設定アンカー | footerのliはmargin-bottom16px、設定navはgap-x-6／gap-y-2。区切りを空白文字に依存しない | 下記の対象14リンクに24pxへ広げた領域の重なりなし。インライン例外のすべてや他領域のtargetを判定した結果ではない |

[余白とリンク領域の実測](browse-spacing-link-target-audit.json)は、英語指定のStorybookを320／1440pxで計4条件表示した記録。gridとsettingsを分け、設定内アンカー＋フッターの各14リンクを測定した。24pxに足りない方向だけ中心から広げた矩形が重ならないことを確認した。これはWCAGの細かな例外判定を置き換える自動合格判定ではない。

対象の閲覧部品・設定利用状況・フォーム・共有シェルの配置をsourceで追跡した範囲では、全角空白・nbspやtext-align:justifyで位置を揃える指定を追加していない。CSSのgap／padding／marginと、内容の行高を使う。翻訳や利用者入力に含まれる空白は、配置のために挿入した空白と混同しない。

## 検査と残件

関連単体49件・Storybook23件、指定Node26.14の型検査・対象Lint・通常SPAビルド・既存11経路JS予算が成功。dashboard／video-library407,782bytes、admin423,178bytes。150,000bytes目標は未達。ログは `/tmp/videoq-link-states-{unit-final,story-final,types-final,lint-final,build,budget}.log`。

最初の設定Storyは、SVGの名前が可視文字へ空白なしで結合されるため、期待するリンク名と一致しなかった。リンク名を明示し、行先と新規タブ案内を区切った。共通のDADS Link／UtilityLinkの既定値を全画面へ一括変更せず、対象の呼出し箇所で対応した。

398780c2の全体2,392件・921件はこの後続変更前の結果であり、現在の部分検査へ合算しない。Task208は終了済み、常設Storybookは維持した。全使用箇所の最終統合照合、リンクの実読み上げ、物理タッチ、利用者の文字変更・ネイティブ200%、最新CI・承認・配信後確認は未達のまま維持する。
