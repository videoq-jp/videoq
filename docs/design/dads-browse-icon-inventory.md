# 閲覧画面のアイコン使用箇所

対象ソース: 9b9ef923。2026-12-05に確認した。SPAの動画ホーム・講座一覧・変更した設定利用状況・ページ内フォームと、それらの共有シェルを対象とする。RSCや未使用のexportは現配信の使用箇所に数えない。これはアイコンの対応表であり、DADS全体や実読み上げの完了判定ではない。

## 公式仕様との対応

参照: DADS v2.18.3の[アイコン概要](https://design.digital.go.jp/dads/foundations/icon/)と[アクセシビリティ](https://design.digital.go.jp/dads/foundations/icon/accessibility/)。両ページの全節を再確認した。

- 位置はブロック先頭／末尾と、文字列先頭／末尾を区別する。flexで並ぶことだけで位置の分類を決めない。
- 文字ラベルを併記し、同じ操作・リンクの範囲に含める。ラベルの意味を重複する装飾へ別名を付けない。
- 単体使用は理由・代替名・操作領域を確認する。空間制約がない操作は可視ラベルを優先する。
- 配色は原則4.5:1、保証された非テキスト用途の条件だけ3:1を認める。通常色の成功を全状態へ引き継がない。

## 使用箇所

位置欄の「先頭／末尾」は、その部品のラベルとの関係を示す。通知のように独立した意味を持つアイコンと、ラベルの補助装飾を区別する。

| 箇所・実装入口 | 位置・寸法・ラベル・操作範囲 | 確認した扱い・残件 |
| --- | --- | --- |
| ヘッダーのメニュー: `AppNav` / `SiteHeaderIcons` | 24px、メニューの文字の先頭。開閉で図形は変わるがボタンは共通 | spanのaria-hidden、可視ラベル・開閉状態・対象ID。既存のEsc・起点復帰の証拠を参照。強制カラーの全状態照合は残る |
| 言語選択: `language-selector` / `SiteLanguageArrowIcon` | 地球24pxが先頭、矢印24pxが末尾。選択肢のチェックも同じ候補内 | 装飾はaria-hidden、言語名は可視。候補とチェックを別リンクにしない。通常／選択／hoverの寸法とトークンは従来の部品照合を参照 |
| 検索: `LibrarySearchForm` / `VideoLibrarySearchIcon` | 20px、検索ボタン内の文字の先頭 | svgはaria-hidden、可視の検索名、同じsubmitボタン。blue-1000と背景白の計算値は下表。PC／本文の二重表示防止は検索回帰の対象 |
| 開閉: `BrowseDisclosure` | 24px、summaryの先頭。開閉で回転 | aria-hidden、同じsummary内のタイトル。SVGを別の操作にしない。タイトルは開閉で変えない |
| 登録・作成・タグ管理の入口: `VideoLibraryPage` / `VideoCoursesPage` | Plus／Tagは16〜20px、同じボタン内の文字の先頭 | LucideまたはCourseIconsの装飾扱いと、可視ラベル。ボタンの通常／hover／操作不可の色はボタン仕様も含めて照合する |
| 講座順のドラッグ: `SortableCourseRow` | Grip20px＋可視の日英ラベル。同じbutton内。高さ44px以上 | 9b9ef923で単体アイコンから変更。active時のaria-describedbyにDndKitの説明IDを保持し、roleの補足・説明・通知を日英化。下記の新しい実測を参照 |
| 講座順の前後移動: `SortableCourseRow` | 矢印16px、文字ラベルの先頭 | aria-hidden、対象講座を含む名前、同じボタン。先頭／末尾／保存中の不可理由を関連付ける。保存中・hover・強制カラーの色を通常値から推定しない |
| 動画状態: `StatusBadgeWithIcon` / `StatusIcon` | 図形14px＋16pxの状態名。完了／処理中／失敗等で形と文字を併用 | svgはaria-hiddenで独立した操作なし。色はChipLabelと同じ意味。既存の色組監査は全使用状態の最終確認とは別の履歴 |
| 動画の空画像: `VideoPlaceholder` / `MissingVideoPlaceholder` | カメラ32px。同じ主リンク内の題名が情報の入口 | browseではgray-700へ限定指定。missingはaria-hidden、通常placeholderは独立名を持たず、主リンク名は題名。実AX／読み上げの扱いは未確認であり、それだけで装飾の全確認済みとはしない |
| 講座の空画像: `BrowseCourseCard` | 80×64px、積層された動画の図形。主リンク内 | aria-hidden、gray-600／gray-100。独立操作なし。本数ラベルは別の非操作文字で、図形に本数の意味を担わせない |
| 読込・圧縮・保存: `BrowseProgressIcon` / `InlineLoadingView` | 静止した砂時計24px、ボタン等では指定された16px等。状態文字に併置 | 砂時計はaria-hidden。progressbarやstatusと可視文字で状態を示す。設定利用状況のアイコンもこの経路で、4利用量の値をアイコンへ置換していない |
| 通知: `MessageAlert` / `NotificationBanner` | 状態図形28px／desktop44px。タイトルと同じバナー内の先頭 | これは状態種別を伝える名前付きimgで、日英iconLabelを渡す。ラベルの補助装飾とは区別する。公式通知の必須パーツとの対応は部品照合を参照 |
| タグ・色・品質等の選択: `TagSelector` / `TagCreateDialog` / `VideoUploadFormFields` | checkboxのチェック、radioの点、選択色の表示 | 名前は選択肢ラベルとcontrolに関連付ける。マーカーを別の操作にせず、色だけで選択状態を示さない。ネイティブradioのマーカーは独自SVGアイコンの一覧とは分ける |
| 導入ガイド: `GettingStartedGuideView` / `step-navigation` | ステップ番号と完了記号24px | 完了SVGはaria-hidden、sr-onlyの完了名とステップ名で意味を伝える。未使用のediting/errorのexportを使用済みと数えない |

チャット専用のアイコン、変更していない設定項目、従来の行表示やモーダル既定値へ、この対応表の判定を広げない。

## 配色の根拠

`styles/digital-agency.css`の色値をsRGB相対輝度で計算した通常状態の比率。丸め前の値で閾値と比較する。すべてのアイコンに同じ背景があるという主張ではない。

| 使用 | 前景／背景 | 比率 |
| --- | --- | --- |
| ドラッグの通常色 | #666666／#ffffff | 5.742:1 |
| 閲覧の動画空画像 | #4d4d4d／#cccccc | 5.264:1 |
| 閲覧の欠損画像 | #4d4d4d／#e6e6e6 | 6.773:1 |
| 講座の空画像 | #666666／#e6e6e6 | 4.601:1 |
| key-900の開閉等 | #0017c1／#ffffff | 11.096:1 |
| blue-1000の検索等 | #00118f／#ffffff | 14.220:1 |

不可状態のgray-420や、ボタンの不可状態をこの表の成功へ混ぜない。操作不可の意味・理由と、その部品に適用する公式仕様を合わせて照合する。画像・hover・active・強制カラー等の全組合せ、全タグ色や通知種別の最終実測は継続対象である。

## 講座ドラッグの追加検証

指定Node26.14で関連単体18件、Storybook10件、Web型・対象Lint・SPAビルドと11経路の既存JS予算が成功。日英のキーボード操作説明、役割の補足、開始・Escape中止・ドロップのlive-region文字、同じボタンへのフォーカス維持、矢印移動を確認した。開始直後の「自分自身の上にいる」という通知が開始メッセージを上書きしたため、移動先が自身なら通知しないよう修正した。初回の3件失敗を成功扱いにせず、同じ設定で10件を再実行した。

通常SPAの[日英×320／390／768／1440pxの8条件](browse-spa-course-drag-label-audit.json)で、ラベル・16px文字・20px装飾・44px以上の高さ・操作説明の参照・役割の補足・4pxフォーカス枠・横はみ出しなしを確認した。通常の前景rgb(102,102,102)と背景白も8条件で一致。[英語390px](spa-course-drag-label-en-390.png)を目視した。APIは合成データで、本番の並び順を変更していない。

DOMの説明とlive-region文字が正しいことと、実スクリーンリーダーで適切に読まれることは別の証拠である。実タッチ・読み上げ・ネイティブ200%・全状態の色照合は未達のまま維持する。
