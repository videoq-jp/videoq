import { PLAN_CATALOG, type PlanCode } from "@videoq/domain/billing-catalog";

const PLAN_LABEL: Record<PlanCode, string> = { free: "Free", basic: "Basic", pro: "Pro" };

function yen(amount: number): string {
  return `${amount.toLocaleString("ja-JP")}円`;
}

function usd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Plan facts come from the billing catalog so the drafts never drift from the product. */
export function planFacts(): string {
  return (Object.keys(PLAN_CATALOG) as PlanCode[]).map(code => {
    const plan = PLAN_CATALOG[code];
    const e = plan.entitlements;
    const price = code === "free"
      ? "無料"
      : `月額 ${yen(plan.displayAmountYen.monthly)}／年額 ${yen(plan.displayAmountYen.yearly)}（税込。英語サイトでは月額 ${usd(plan.displayAmountUsdCents.monthly)}／年額 ${usd(plan.displayAmountUsdCents.yearly)}）`;
    return `- ${PLAN_LABEL[code]}: ${price}。保存容量 ${e.storageLimitGb}GB、月間アップロード ${e.monthlyUploadLimitGb}GB、文字起こし処理 ${e.processingLimitMinutes}分、AI 回答 ${e.aiAnswersLimit}回`;
  }).join("\n");
}

/**
 * Facts the drafts may rely on. Keep each line traceable to the published
 * terms (apps/web/src/i18n/locales/ja/translation.json) or the product.
 * Anything not listed here must be marked 【要確認】 in a draft.
 */
export const SUPPORT_FACTS = `
# VideoQ について
- VideoQ は講義動画を「質問できる講座ページ」に変えるサービス。受講者の質問に、動画の該当箇所へのリンク付きで回答する。
- 問い合わせ窓口は support@videoq.jp。

# プラン（請求の詳細は Stripe Customer Portal で確認できる）
{{PLANS}}

# 支払い・解約・返金
- 決済は Stripe が処理し、VideoQ はカード番号を保持しない。
- 日本語サイトでの新規契約は日本円、英語サイトでの新規契約は米ドル。既存契約の請求通貨は維持される。
- 月額は毎月、年額は毎年、解約手続が完了するまで自動で請求される。
- プラン変更は日割り計算。変更内容と請求額は確定前に Stripe Customer Portal で確認できる。
- 解約は設定画面の「支払い・解約を管理」から開く Stripe Customer Portal で行う。課金期間の末日に効力を生じ、その日まで有料プランの枠を使える。
- 期間途中の未使用分は、返金・解約ポリシーに定める場合と法令上必要な場合を除き返金しない。個別の返金判断は運営者が行う。

# アカウント削除
- 有料プランの解約とアカウント削除は別の手続。削除は support@videoq.jp への依頼で、本人確認のうえ行う。
- 削除すると有料契約も終了する。残りの期間を使いたい場合は、先に解約し、期間終了後に削除を依頼してもらう。
- 削除処理は非同期で、受付と完了は同時ではない。
`.trim();

export function supportKnowledge(): string {
  return SUPPORT_FACTS.replace("{{PLANS}}", planFacts());
}
