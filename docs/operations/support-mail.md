# サポート窓口メールの受信と AI 下書き

Status: Worker 本体は作成済み（2026-12-31、ID `e788dfb3454341e496310093847ff180`）。リリース用の root を追加。Workflow の有効化と Email Routing の切り替えは未実施。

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
| `FORWARD_TO` | Secrets Store `VIDEOQ_SUPPORT_MAIL_FORWARD_TO` | Email Routing で確認済みの転送先。公開リポジトリに書かない |
| `MAILGUN_API_KEY` | Secrets Store `VIDEOQ_SUPPORT_MAIL_MAILGUN_API_KEY` | mg.videoq.jp の送信用キー |

secret の値は Terraform に持たせない（[terraform-secrets.md](terraform-secrets.md)）。
アカウントの Secrets Store（`videoq`）に作り、リリーススクリプトが名前で参照する（`SECRETS_STORE['support-mail']`）。
最初のバージョンには引き継ぐ secret がないため、Worker の secret ではなく Secrets Store を使う。
ローカル開発では `.dev.vars` に文字列で置く（コードは両方に対応している）。

## 本番への導入手順

各段階で plan を確認してから apply する。

**段階 1（完了。foundation の apply は 2026-12-31）**
- `infra/cloudflare/support-mail.tf`：`cloudflare_worker.videoq_support_mail` をコードなしで作る。
  Workflow は `support_mail_workflow_enabled = false` で止めてある。
- CD：`support-mail-deploy` ジョブを追加した。
  `infra/cloudflare-releases/support-mail/main.tf` がない間はスキップする。
- リリーススクリプト：`FIRST_RELEASE_WORKERS` に入れた Worker だけ、空の state から最初のバージョンを作れる。
  条件は、Cloudflare 側にデプロイがまだ1つもないこと。
  既存の Worker で state が空なら、state を失ったとみなして止める。
  最初のリリースの plan は、作成以外の変更を含んでいたら止める。

手順：
1. Secrets Store に `VIDEOQ_SUPPORT_MAIL_FORWARD_TO` と `VIDEOQ_SUPPORT_MAIL_MAILGUN_API_KEY` を作る。
2. foundation を apply して Worker を作り、出力 `support_mail_worker_id` を控える。

**段階 2（リリース用の root を追加）**
- `infra/cloudflare-releases/support-mail/main.tf` を docs と同じ形で作る。backend key は `videoq/prod/workers/support-mail.tfstate`、`worker_id` は段階 1 の値。
- `.github/workflows/terraform-plan.yml` の root の一覧に足す。
- merge すると、CD が最初のバージョンとデプロイを作る。

**段階 3（その次の変更）**
1. `support_mail_workflow_enabled = true` にして foundation を apply し、Workflow を作る。
2. テスト用のアドレスを1つ作り、そのルールを Worker に向ける。このとき `SUPPORT_ADDRESS` もテスト用アドレスにしておく。
   - 確認すること：通常のメール、ISO-2022-JP のメール、HTML だけのメール、添付付き、自動返信、営業メール。
     それぞれで転送と下書きが期待どおりに動くか。
   - `message.raw` を読む前に `forward()` を呼んでいる。この順でも本文を読めるかを、ここで確かめる。
     読めない場合は件名だけで分類する作りになっている。
3. `SUPPORT_ADDRESS` をサポート窓口に戻す。`infra/cloudflare/email-cron.tf` のサポート窓口のルールの action を
   `{ type = "worker", value = ["videoq-support-mail"] }` に変える。

## 戻し方

サポート窓口のルールの action を `forward` に戻す（Terraform の1か所）。Worker は残しておいても、どのメールも届かない。

## 運用

- 下書きメールは Mailgun の送信ドメイン（`MAILGUN_SENDER_DOMAIN`）の noreply から届く。Gmail で `[AI下書き` を件名に含むメールにラベルを付けると、見分けやすい。
- 返信は必ず元のメールに対して行う。差出人は、Gmail の「メールを受信したアドレスから返信する」設定でサポート窓口のアドレスになる。
- 料金や規約を変えたら `src/knowledge.ts` を更新する。プランの数値は billing の catalog から自動で反映される。
