# デザインシステムの版・変更履歴・判断者（apps/web）

## 構成と上流

| 層 | 場所 | 出どころ |
|---|---|---|
| 上流トークン | `apps/web/src/styles/digital-agency.css`、`digital-agency.tokens.json` | デジタル庁デザインシステム（`videoq-jp/shadcn-digital-agency-jp` 経由） |
| 上流部品 | `apps/web/src/components/ui/`（`tabs.tsx` 以外は同期対象） | 同上。対象一覧は `apps/web/scripts/sync-digital-agency-ui.mjs` |
| VideoQ 独自 | `apps/web/src/styles/digital-site.css`、`landing.css`、`pricing.css`、`components/layout/layoutTokens.ts`、`components/ui/tabs.tsx` | VideoQ |
| 原則 | [ui-layout-principles.md](ui-layout-principles.md) | VideoQ |

## 版と変更の記録先

- **同期した上流の版**: [design-system-changelog.md](design-system-changelog.md) の「上流の同期」に、日付・上流の版・PR を1行で書く。`sync-digital-agency-ui.mjs` 冒頭のコメント（`last synced: vX.Y.Z`）も同じ版に更新する。
- **VideoQ 側の変更**: 同じ changelog の「VideoQ の変更」に、日付・内容・PR を書く。対象は `components/ui/`、`styles/`、`layoutTokens.ts`、原則文書の変更。
- **互換性を壊す変更**（部品の削除、variant や props の削除・改名、トークン名の変更、画面の型の変更）: changelog の該当行の先頭に `BREAKING` と書き、移行方法を1文添える。PR タイトルにも `BREAKING` を入れる。
- 版の番号は付けない。日付と PR 番号で追う（アプリと同時にデプロイされ、外部へ配布しないため）。

## 判断者と受付

- **判断者**: 原則で決められないとき、例外を認めるかどうか、互換性を壊す変更を入れるかどうかは、`videoq-jp` の apps/web メンテナー（現在は @yukiharada1228）が Issue 上で決める。決定は Issue のコメントに残し、口頭や PR の中だけで決めない。
- **要望・例外の受付**: GitHub Issue にラベル `design-system` を付けて起票する。テンプレートは「画面／守れない原則／理由／代わりの案」。
- **見直し**: 判断が1人に集中しているため、2人目のレビュアーを決めた時点でこの節を更新する（未定）。
