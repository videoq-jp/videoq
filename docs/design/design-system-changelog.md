# デザインシステム変更履歴（apps/web）

書き方は [design-system-governance.md](design-system-governance.md) を参照。新しいものを上に書く。

## 上流の同期

- 同期済みの版: デジタル庁デザインシステム v0.8.6（`videoq-jp/shadcn-digital-agency-jp`）。この版を同期した日付と PR は記録がない（この記録を始める前の同期）。

## VideoQ の変更

- 2026-12-13: `components/ui/tabs.tsx` を追加し、viewer パネル・動画詳細のモバイル切替・チャットの切替を置き換え（#2040）。
- 2026-12-13: viewer のグリッドとプレイヤー高さを `layoutTokens.ts` の `VIEWER_GRID_CLASS`／`VIEWER_PLAYER_FRAME_CLASS` に集約（#2042）。
- 2026-12-13: BREAKING `Button` の `variant="solid-fill"` を削除（`solid` と同じ見た目だった）。移行: `solid` に置き換える（#2041）。
- 2026-12-13: BREAKING `AppPageShell` の `variant="workspace"` を削除（未使用）。移行: `standard` か `viewer` を使う（#2041）。
- 2026-12-13: 画面レイアウトと部品選択の原則 `ui-layout-principles.md` を追加（#2039）。

## 例外

- 404 ページの独自 `<main>` と幅（[ui-layout-principles.md](ui-layout-principles.md#現在の例外)）。
