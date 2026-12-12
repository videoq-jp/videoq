# 証拠ツールの評価セット

MCP の証拠ツール（`search_scenes`・`inspect_clip`・`focus_clip`）を、正解付きの同じ問題で繰り返し採点するための手順。検索や画像読み取りを変更したら、変更の前後で同じ問題を回して比べる。経緯は #1979 / #1986。

## 問題ファイル（非公開）

問題・字幕・講座名は利用者の私有データなので、**リポジトリに入れない**。問題ファイルは権限 0600 の私有領域に置き、公開記録には集計だけを残す。形式は [合成の例](../../apps/api/test/fixtures/evidence-evaluation.example.json) と `apps/api/src/features/evidence/evidence-evaluation.ts` のスキーマに従う。

| kind | 内容 | 正解の決め方 |
|---|---|---|
| `search` | 字幕で答えが確認できる質問 | 答えを含む区間（`video_id`・開始秒・終了秒）。重なるシーンを正解とする |
| `absent` | 講座で扱っていない内容 | 結果が `relevance.weak_match` を返すか、0件なら正解 |
| `visual_numbers` | スライド上の数値を読む質問 | スライドに実際にある数値（字幕や元資料で確認したもの） |

- `id` は英小文字・数字・`-`・`_` の短い名前にし、講座名や質問文を含めない（レポートに残るため）。
- 20〜30問を目安に、字幕がきれいな講義・YouTube 自動字幕・言い換えた質問・講義にない内容・スライドの数値を含める。`tags` で分類する（例：`clean_subtitles`、`youtube_asr`、`paraphrase`、`slide_numbers`）。
- 正解は検索結果を見る前に決め、結果を見てから変えない。

## 実行

```bash
cd apps/api
npx tsx scripts/evaluate-evidence.ts ~/private/evidence-eval.json ~/private/evidence-eval-report.json --dry-run
read -r -s -p "VideoQ API key: " VIDEOQ_API_KEY; printf '\n'; export VIDEOQ_API_KEY
npx tsx scripts/evaluate-evidence.ts ~/private/evidence-eval.json ~/private/evidence-eval-report.json
```

- 読み取り専用の API キーで足りる。キーは環境変数で渡し、引数・ファイル・履歴に残さない。接続先は既定で `https://videoq.jp/api/mcp`、`VIDEOQ_MCP_URL` で変えられる。
- **費用**：1問につき有料のツール呼び出しが1回あり、講座所有者の AI 利用枠を1つ使う。`--dry-run` で回数を確かめてから実行する。画像の問題は根拠取得の上限（1時間240単位、画像1回8〜16単位）にも数えられる。
- 各問題は1回ずつ順に実行し、自動で再試行しない。上限に達した問題は `error` として記録する。
- 外部 MCP の `search_scenes` は最大10件で呼ぶ。

## 指標

| 指標 | 意味 |
|---|---|
| `search.hit_at_1` / `hit_at_3` / `hit_at_10` | 正解区間を含むシーンが上位 k 件に入った割合 |
| `search.mrr` | 最初の正解シーンの順位の逆数の平均 |
| `search.cue_hit_rate` | 正解シーンに `best_cue` があるとき、その cue が正解区間に入った割合 |
| `search.false_weak_match` | 正解が見つかったのに `weak_match` が付いた件数（しきい値が高すぎる兆候） |
| `absent.flagged_rate` | 講義にない質問で、関連が弱いと示せた割合（しきい値が低すぎると下がる） |
| `visual_numbers.correct_rate` | 読み取った数値が正解の集合と一致した割合 |
| `visual_numbers.unsafe` | 誤った数値を読み、しかも `transcript_crosscheck` が `mismatch` を出さなかった件数。**0 を目標**とする |
| `relevance.answered_search` / `relevance.absent` | 正解が見つかった検索と、講義にない質問（0件を除く）の最上位関連度 `best_relevance` の件数・最小・中央値・最大 |
| `relevance.thresholds` | しきい値候補（0.4〜0.8）ごとに、正解が見つかった検索に `weak_match` が付く件数と、講義にない質問を示せる割合 |
| `visual_numbers.unsafe_by_crosscheck` | `unsafe` の内訳。`not_comparable`（近くの字幕に数値がない）、`consistent`（誤った値も字幕に出る）、`none`（照合なし） |

各ケースにも `best_relevance`（検索）と `crosscheck`（数値）が残る。`relevance.thresholds` で `false_weak_match` を 0 に保ちつつ `absent_flagged_rate` が最も高い値を選び、`WEAK_MATCH_RELEVANCE`（現在 0.73）を調整する。埋め込みモデルを変えたら測り直す。

## 結果の記録

レポートの `summary` だけを `docs/operations/evidence/evidence-evaluation-YYYY-MM-DD.json` として保存し、変更内容とコミットを添える。`cases` は ID とスコアだけだが、ID が講座を推測させる場合は公開しない。

| 日付 | コミット | 問題数 | hit@3 | MRR | absent | 数値 correct / unsafe |
|---|---|---:|---:|---:|---:|---|
| 2026-12-11（基準値） | 424f4b1c | 34 | 0.76 | 0.683 | 0 / 4 | 0.2 / 2 |
| 2026-12-11（関連度の記録） | dd8d1e1f | 34 | 0.76 | 0.683 | 0 / 4（0.73 なら 4 / 4） | 0.2 / 1 |

基準値（[記録](evidence/evidence-evaluation-2026-12-11.json)）から分かったこと：

- `search` は hit@1 0.60、hit@10 0.88。`best_cue` が正解区間に入った割合は 0.75。
- `absent` は4問とも `weak_match` が付かなかった。`false_weak_match` も0なので、しきい値 0.5 は低すぎる。レポートに関連度の値が残らないため、次は関連度を記録してからしきい値を決める。
- `visual_numbers` は5問中1問だけ正解。誤読4件のうち2件は `transcript_crosscheck: mismatch` で検出できたが、2件は検出できなかった（`unsafe`）。

関連度を記録した2回目（[記録](evidence/evidence-evaluation-2026-12-11-relevance.json)）と、しきい値の決定（#1995）：

- 正解が見つかった検索22問の最上位関連度は 0.748〜0.892（中央値 0.815）、講義にない質問4問は 0.693〜0.716。
- `WEAK_MATCH_RELEVANCE` を 0.73 にした。この問題では、講義にない4問すべてに `weak_match` が付き、正解ありの検索には付かない。差は 0.03 と小さく、問題数も少ないので、`weak_match` は参考の印として扱う。
- 数値の `unsafe` 1件は `consistent`（誤って読んだ値が近くの字幕にも出る）で、字幕との照合では検出できない種類だった。
