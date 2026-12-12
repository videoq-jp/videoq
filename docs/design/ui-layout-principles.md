# 画面レイアウトと部品選択の原則（apps/web）

人と AI エージェントが、同じ文書から「どの画面の型で組み、どの部品を使うか」を決めるための原則。
対象は `apps/web`。部品の見た目と状態は Storybook の `UI/*` と `Design system/VideoQ theme` で確認する。
版と変更の記録、判断者は [design-system-governance.md](design-system-governance.md) を参照。

## 1. 画面の型

新しい画面は、まず下の5つの型のどれかに当てはめる。当てはまらないときは「5. 例外」の手順を取る。

| 型 | 例 | 外枠 | 領域構成（上から） | 本文幅 |
|---|---|---|---|---|
| 一覧 | 動画ライブラリ、講座一覧、管理画面 | `AppPageShell`（standard） | `AppPageHeader`（h1・説明・主操作1つ）→ ツールバー（検索・絞り込み）→ 一覧/表 → ページ送り | `APP_CONTAINER_CLASS`（最大 77.375rem）。説明文は `max-w-4xl`（`AppPageHeader` 内蔵） |
| 詳細（viewer） | 動画詳細、講座詳細、共有ページ | `AppPageShell variant="viewer"`（ヘッダーのみ・フッターなし・全高） | `ViewerHeader` → `<main className={VIEWER_GRID_CLASS}>` に「プレイヤー列 7fr ／ サイドパネル 3fr（最小 22rem）」。lg 未満は縦積みで、モバイルは `Tabs variant="stretch"` で切替 | 画面幅いっぱい。プレイヤーの高さは `VIEWER_PLAYER_FRAME_CLASS` |
| 設定 | 設定、連携設定 | `AppPageShell`（standard） | `AppPageHeader` → セクション（`Heading size="20"` + フォーム）を縦に並べる。各セクションに保存ボタンは1つ | 本文 `max-w-3xl`。フォーム欄は `max-w-xl` |
| 作成フロー | 動画の追加、講座の作成、Moodle 接続 | 1〜2画面で終わるなら `Dialog`、3段以上なら専用ページ + `StepNavigation` | 見出し → 入力 → 主操作（`solid`）と戻る（`outline`/`text`）を最後に横並び | Dialog は部品の既定幅。ページは `max-w-2xl` |
| 公開ページ | ランディング、料金、ガイド、規約、404 | 公開用の外枠（ヘッダー + フッター） | h1 → 本文（`site-article-section`）→ 次の行動へのリンク | 読み物は `max-w-3xl`。比較表（料金・特商法）は `APP_CONTAINER_CLASS` 全幅 |

幅・グリッドの値は `apps/web/src/components/layout/layoutTokens.ts` にまとめ、画面ごとに `max-w-[...]` や `grid-cols-[...]` を直書きしない。

## 2. 部品の選び方

### Dialog とページ遷移

- **Dialog**: 今の画面の文脈を保ったまま、短い入力（項目が1画面に収まる）や確認を済ませる。閉じたら元の場所に戻る。例: タグ作成、動画の編集、削除の確認、ライブラリから選ぶ。
- **ページ遷移**: URL を共有・ブックマークしたい、戻るボタンで戻れるべき、3段以上の手順、入力に長い時間がかかる。例: 講座詳細、Moodle 接続。
- Dialog の中から別の Dialog を開かない。必要になったらページにする。

### toast とインライン表示

- **toast**（`useFeedback().toast`）: 操作の直後に結果を短く伝え、見落としても困らないもの。例: 「保存しました」「コピーしました」。4秒で消える。
- **`MessageAlert`（インライン、`NotificationBanner` の1行版）**: 読むまで残すべき結果・エラー。フォームの送信エラー、読み込み失敗と再試行。エラーは `role="alert"`。
- **`NotificationBanner` 直接**: 見出しと本文が要る告知や、ページ全体に関わる状態（`color-chip`）。
- **`ErrorText`**: 特定の入力欄の検証エラー。入力欄と `aria-describedby` でつなぐ。
- **確認ダイアログ**（`useFeedback().requestConfirmation`）: 取り消せない操作の前。

### Button の variant

- `solid`: その領域の主操作。1領域に1つ。
- `outline`: 副操作（キャンセル、戻る、もう1つの選択肢）。
- `text`: 行内の軽い操作。
- 移動だけなら `Link`。ボタンの見た目でリンクにしたいときは `Button asChild` で `<a>` を包む。
- 表示の切替は `Tabs`（`components/ui/tabs.tsx`）、状態の ON/OFF は `aria-pressed` のボタンか `Checkbox`。

## 3. 禁止する組み合わせ

- 1つの領域に `solid` を2つ以上置く。
- Dialog の中で別の Dialog を開く。
- 送信エラーや読み込み失敗を toast だけで伝える（消えると原因が分からない）。
- 完了通知のために `MessageAlert` を画面に残し続ける（toast を使う）。
- `role="tab"` を自前で書く、`aria-pressed` のボタンでタブを作る（`Tabs` を使う）。
- 画面ごとに viewer のグリッドやプレイヤー高さ、本文幅を直書きする（`layoutTokens.ts` を使う）。
- 入力欄に placeholder だけを付けてラベルを省く。
- 色だけで状態を示す（エラー・選択中には文字かアイコンを添える）。

## 4. AI エージェントへの指示

- 画面を作る・直すときは、この文書の「画面の型」を最初に決め、PR 本文に型の名前を書く。
- `components/ui/` にある部品で足りるときは新しい部品を作らない。足りないときは「5. 例外」に従う。
- 幅・色・余白は `layoutTokens.ts` と上流トークン（`key-*`、`solid-gray-*`、`text-std-*`）だけを使う。

## 5. 例外の申請と記録

原則に合わない画面や組み合わせが必要なときは、次の順で進める。

1. GitHub Issue にラベル `design-system` を付けて起票する。画面、守れない原則、理由、代わりの案を書く。
2. [design-system-governance.md](design-system-governance.md) の判断者が Issue 上で可否を決める。
3. 認めた例外は [design-system-changelog.md](design-system-changelog.md) の「例外」に Issue 番号とともに記録し、コードの該当箇所にも Issue 番号のコメントを残す。

### 現在の例外

- 404 ページ（`NotFoundPage.tsx`）は独自の `<main>` と `max-w-2xl` を持つ。公開ページの外枠に移すまでの暫定（#2042 の調査で確認）。
- 特商法表記（`LegalPage` の `scta`）は表のため全幅。

## 6. 文書だけで画面を組む確認

「講座の設定ページを1つ追加する」を例に、この文書だけから選んだ構成:

- 型: 設定 → `AppPageShell` + `AppPageHeader`、本文 `max-w-3xl`、セクションは `Heading size="20"`。
- 各セクションの保存は `Button variant="solid"` 1つ、取り消しは `outline`。
- 保存成功は toast、保存失敗は `MessageAlert`（`role="alert"`）、欄ごとの検証は `ErrorText`。
- 公開範囲の変更（取り消せない）は確認ダイアログ。

この選択が人の選択と一致するかの照合は、判断者による確認が残っている（#2039）。
