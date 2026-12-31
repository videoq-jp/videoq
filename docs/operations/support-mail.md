# サポート窓口メールの受信と AI 下書き

Status: アプリと CI は実装済み。本番リソースの作成と Email Routing の切り替えは未実施。

サポート窓口のアドレス（`SUPPORT_ADDRESS`）に届いたメールを Email Worker `videoq-support-mail`
（`apps/support-mail`）が受ける。元のメールは今までどおり運営者の Gmail へ転送する。
AI による分類・要約・返信の下書きは、別のメールとして同じスレッドに届ける。
**顧客への返信は人が Gmail から送る。この Worker は顧客へ一切送信しない。**

## 流れ

```
送信者 → サポート窓口 → Email Routing → videoq-support-mail email()
  1. message.forward(FORWARD_TO)       失敗したら例外を返す（送信元の再送）
  2. ループ・一括配信なら終了          Auto-Submitted / Precedence / List-* / 自ドメイン / MAILER-DAEMON
  3. MIME を解析して Workflow を作成    ID はメールの Message-ID から決める
  （2〜3 の失敗は記録だけして飲み込む。例外にすると再送で転送が二重になるため）

SupportTriageWorkflow
  draft  : Workers AI（SUPPORT_LLM_MODEL）で分類・要約・下書き。失敗し続けたら「AI 失敗」の通知に切り替える
  notify : Mailgun API で「[AI下書き:分類] Re: 件名」を FORWARD_TO へ。In-Reply-To で元のメールと同じスレッドに並ぶ
```

### 設計上の判断

- **AI の処理は Workflow に分ける。** `email()` の処理や `ctx.waitUntil()` の処理が長いと、
  送信元への SMTP の応答が遅れる。送信元がタイムアウトすると同じメールを再送し、転送が二重になる
  （[Email handler: SMTP replies and retries](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/)）。
- **同じメールを2回処理しない。** SMTP の再送では Workflow の作成が `(instance.already_exists)` で失敗するので、それを正常として扱う。
  各ステップの結果は保存され、成功済みのステップは再試行で繰り返されない。
- **キューではなく Workflow を使う。** キューのコンシューマーと DLQ は REST provider で別途管理が要る。Workflow ならインスタンス ID で重複を防げて、
  リリーススクリプトも `workflows` バインディングに対応済み。
- **送信は Mailgun。** リリースが `send_email` バインディングを運ぶようになったのは #2307 からで、本番での動作はまだ確認されていない（招待メールも #2306 で Mailgun に戻したまま）。確認できたら Email Sending への切り替えを検討する。
- **営業・迷惑メールには下書きを作らない。** モデルが書いても `parseTriage` で捨てる。
- **AI の根拠は `src/knowledge.ts` だけ。** プランの数値は `@videoq/domain/billing-catalog` から作る。書かれていないことは【要確認】と書かせる。
- **プロンプトインジェクション対策。** 本文は `<email>` ブロックのデータとして渡し、ブロックの閉じタグは無害化する。
  AI には道具を持たせず、出力の行き先は運営者だけ。
- **ログに本文や宛先を出さない。** Mailgun の応答本文も捨てる（`apps/api/src/lib/mail.ts` と同じ方針）。

## 設定

| 名前 | 種類 | 値 |
|---|---|---|
| `SUPPORT_ADDRESS` | var | サポート窓口のアドレス。これ以外の宛先は拒否する |
| `SUPPORT_LLM_MODEL` | var | `@cf/google/gemma-4-26b-a4b-it`（API と同じモデル） |
| `MAILGUN_SENDER_DOMAIN` | var | `mg.videoq.jp` |
| `FORWARD_TO` | secret | Email Routing で確認済みの転送先。公開リポジトリに書かない |
| `MAILGUN_API_KEY` | secret | mg.videoq.jp の送信用キー |

secret は Terraform に持たせない（[terraform-secrets.md](terraform-secrets.md)）。

## 本番への導入手順（未実施）

各段階で plan を確認してから apply する。

1. **Worker 本体**：`infra/cloudflare/foundation.tf` に `cloudflare_worker.videoq_support_mail` を追加する。
   observability は `videoq_docs` を参考にする。
2. **secret**：`FORWARD_TO` と `MAILGUN_API_KEY` を Terraform の外で登録する。
3. **リリース**：
   - `infra/cloudflare-releases/support-mail/main.tf` を docs と同じ形で作る（worker_id は手順 1 の結果）。
   - `.github/scripts/terraform-cloudflare-release.cjs` の `WORKERS` に `support:'videoq-support-mail'` を足す。
   - `cd.yml` に変更検知・ビルド・デプロイのジョブを足す。
4. **Workflow**：`videoq-support-mail-triage` を作る。
   - Terraform の Worker バージョンからのデプロイで Workflow が自動作成されるかは未確認。
   - されない場合は `cloudflare_workflow`（`search_index` と同じ形）を追加する。
5. **テスト用アドレスで確認**：本番ドメインのテスト用アドレスを1つ作り、そのルールを Worker に向ける。
   - このとき `SUPPORT_ADDRESS` もテスト用アドレスにしておく。
   - 確認すること：通常のメール、ISO-2022-JP のメール、HTML だけのメール、添付付き、自動返信、営業メール。
     それぞれで転送と下書きが期待どおりに動くか。
   - `message.raw` を読む前に `forward()` を呼んでいる。この順でも本文を読めるかを、ここで確かめる。
     読めない場合は件名だけで分類する作りになっている。
6. **切り替え**：`infra/cloudflare/email-cron.tf` のサポート窓口のルールの action を
   `{ type = "worker", value = ["videoq-support-mail"] }` に変える。

## 戻し方

サポート窓口のルールの action を `forward` に戻す（Terraform の1か所）。Worker は残しておいても、どのメールも届かない。

## 運用

- 下書きメールは Mailgun の送信ドメイン（`MAILGUN_SENDER_DOMAIN`）の noreply から届く。Gmail で `[AI下書き` を件名に含むメールにラベルを付けると、見分けやすい。
- 返信は必ず元のメールに対して行う。差出人は、Gmail の「メールを受信したアドレスから返信する」設定でサポート窓口のアドレスになる。
- 料金や規約を変えたら `src/knowledge.ts` を更新する。プランの数値は billing の catalog から自動で反映される。
