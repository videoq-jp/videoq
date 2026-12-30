# vLLM 0.35.0 の GPU での受け入れの手順（#1806）

upstream vLLM を v0.33.0 から v0.35.0（`vllm/vllm-openai@sha256:2bc6605febd23ee04e059289f098f85346c403fb43c674df16279ed1aeb7d9ff`、linux/amd64）に上げるときの、RTX 4090 1枚での確認の手順です。CI では GPU を使えないため、この確認は運営者が手元の機械で行います。**結果を `vllm-0.35-gpu-acceptance-<日付>.json` に記録するまで、更新の PR はマージしません。**

## v0.35.0 で気をつける変更

公式のリリースノート（https://github.com/vllm-project/vllm/releases/tag/v0.34.0 、https://github.com/vllm-project/vllm/releases/tag/v0.35.0 ）から、この構成に関係するものだけを挙げます。

| 変更 | 影響 | 確かめること |
| --- | --- | --- |
| 公式イメージの Python が 3.12 から 3.14 に変わった（v0.35.0、#68457） | 音声の重ねるパッケージ（`/opt/videoq-audio`）と、隠すネイティブのディレクトリのパスが `python3.14` になる。scipy は cp314 のホイールに替えた。PyAV、soxr、soundfile、dnspython は Python 3.12 以降で共通に使える形式なので、そのまま使う | Whisper のエンジンが起動し、音声をデコードできる |
| KV キャッシュの大きさを、ウォームアップの後に空いているメモリで決めるのが既定になった（v0.34.0） | 3つのエンジンが同じ GPU を時分割で使うので、`--gpu-memory-utilization` の割合が今までと同じに効くとは限らない。後から起動するエンジンがメモリ不足になるおそれがある | 3つの Pod がそろって Ready になり、GPU のメモリが 24,564 MiB に収まる |
| Model Runner V1 が削除された（v0.34.0） | `VLLM_USE_V2_MODEL_RUNNER=0` は使っていないので、設定の変更は要らない | 起動のログにエラーがない |
| 既定のブロックサイズが64になった（v0.34.0） | メモリの使い方が変わる | 上のメモリの確認に含める |
| `/v1/systemone` が `--trust-request-chat-template` を守るようになった（v0.34.0、#64503） | CVE-2026-145037 が直る | 下の 4. |

## 0. 準備

- 対象のプロファイル: `charts/videoq-inference/examples/rtx4090-gpt-oss-embeddinggemma.yaml`（chat は GPT-OSS 20B、embedding は EmbeddingGemma 2、Whisper large-v3-turbo）。
- 更新の PR のブランチを取り出し、そのブランチの chart を使います。
- 実際の利用者のデータは使いません。テスト用の文と、`apps/inference/whisper/tests/fixtures/` の音声だけを使います。

```sh
git fetch origin && git switch security/vllm-0.35-upgrade
nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv
```

## 1. 入れ替え

```sh
helm upgrade --install videoq-inference charts/videoq-inference \
  -n videoq-inference -f charts/videoq-inference/examples/rtx4090-gpt-oss-embeddinggemma.yaml \
  --set downloadModels=false --wait --timeout 2h
kubectl -n videoq-inference get pods -o wide
kubectl -n videoq-inference get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{range .spec.containers[*]}{.image}{" "}{end}{"\n"}{end}'
```

期待する結果: chat、embedding、whisper の3つの Pod が Ready で、再起動が0回。vLLM のコンテナのイメージが、上の v0.35.0 の digest である。

## 2. GPU のメモリ

```sh
nvidia-smi --query-gpu=memory.used,memory.total,utilization.gpu --format=csv
nvidia-smi --query-compute-apps=pid,used_memory --format=csv
```

期待する結果: 3つのエンジンが同時に載っている。合計が 24,564 MiB に収まる（11月の 0.33.0 では約 20.5〜20.8 GiB）。

## 3. 推論の確認

先に、別の端末で各サービスにポートを転送します。

```sh
kubectl -n videoq-inference port-forward svc/videoq-inference-chat 18000:8000
kubectl -n videoq-inference port-forward svc/videoq-inference-embedding 18001:8000
kubectl -n videoq-inference port-forward svc/videoq-inference-whisper 18080:8080
```

```sh
# chat: 日本語の応答と、ツールの呼び出し
curl -s localhost:18000/v1/chat/completions -H 'Content-Type: application/json' -d '{
  "model":"videoq-chat","messages":[{"role":"user","content":"データベースのバックアップは何日保存されますか。資料: [1] バックアップは7日間保存します。"}],"max_tokens":200}'
curl -s localhost:18000/v1/chat/completions -H 'Content-Type: application/json' -d '{
  "model":"videoq-chat","messages":[{"role":"user","content":"東京の天気を調べて"}],
  "tools":[{"type":"function","function":{"name":"get_weather","parameters":{"type":"object","properties":{"city":{"type":"string"}},"required":["city"]}}}],
  "tool_choice":"required"}'

# embedding: 768次元、関係のある文が上位
curl -s localhost:18001/v1/embeddings -H 'Content-Type: application/json' -d '{
  "model":"embeddinggemma-2-f9972ac","input":["バックアップの保存期間","バックアップは7日間保存します","今日は晴れです"]}'

# Whisper: ゲートウェイ経由の文字起こし
curl -s localhost:18080/v1/audio/transcriptions -F model=whisper-local -F language=ja \
  -F file=@apps/inference/whisper/tests/fixtures/fleurs-ja-00.mp3
```

期待する結果（Whisper の正しい文字は `fleurs-ja-00.json` にあります）:
- chat: 資料に沿った答えが返る。ツールの呼び出しでは `get_weather` が `city` 付きで返る。
- embedding: 3つとも768次元で、ノルムが約1。1つ目と2つ目の類似度が、1つ目と3つ目より高い。
- Whisper: 日本語の文字と、タイムスタンプ付きのセグメントが返る。

## 4. CVE-2026-145037 が直っていること

GPT-OSS は `/v1/systemone` の対象のモデル（Qwen3 系など）ではないため、501 が返るのが正しい動きです。Qwen3 系のプロファイル（`examples/rtx4090.yaml` など）を使う場合は、リクエストに `chat_template_kwargs` でテンプレートを渡し、400 で拒否されることを確かめます。

```sh
curl -s -o /dev/null -w '%{http_code}\n' localhost:18000/v1/systemone -H 'Content-Type: application/json' -d '{}'
```

## 4b. orjson の差し替え（#2230）

vLLM の Pod は、ネイティブの orjson 3.13.0 の代わりに、overlay の純 Python 版（`/opt/videoq-audio/orjson`、`apps/inference/whisper/orjson_overlay.py`）を読み込みます。CPU の CI では、実際のイメージで出力がネイティブ版と1バイトも違わないことを確かめています。GPU で実際に動かしたときの次の点は、まだ確かめていません。

```sh
# 差し替えが効いていること（3つの Pod すべて）
kubectl exec -n videoq-inference deploy/<Pod の名前> -- python3 -c 'import orjson; print(orjson.__version__, orjson.__file__)'
# 期待: videoq-overlay-1 /opt/videoq-audio/orjson/__init__.py

# embedding の応答の速さ（32件 × 768次元を10回）
time (for i in $(seq 10); do curl -s -o /dev/null localhost:18001/v1/embeddings -H 'Content-Type: application/json' \
  -d "{\"model\":\"embeddinggemma-2-f9972ac\",\"input\":[$(printf '"バックアップの保存期間",%.0s' $(seq 31))\"今日は晴れです\"]}"; done)
```

期待する結果:
- 3つの Pod すべてで `videoq-overlay-1` と overlay のパスが表示される。
- 3 の embedding の結果（次元、ノルム、類似度）が変わらない。
- 1回あたりの応答時間を記録する。VideoQ の取り込みや検索で問題になる遅さなら、#2230 に書く。

## 5. 記録

`docs/verification/vllm-0.35-gpu-acceptance-<日付>.json` に、次を残します。値は実際の結果だけを書きます。
- 日付、GPU の名前とドライバーの版、プロファイル、image の digest
- 3つの Pod の Ready と再起動の回数
- GPU のメモリ（合計と、エンジンごと）
- chat、ツールの呼び出し、embedding（次元、ノルム、類似度）、Whisper（文字とセグメント）の結果
- `/v1/systemone` の応答のコード
- orjson の差し替えの確認（3つの Pod の版とパス、embedding の応答時間）
- 確かめなかったこと（最大の文脈長での負荷、VideoQ の画面での取り込みなど）

どれか1つでも期待と違えば、更新をマージせず、ログと一緒に #1806 に書きます。元に戻すときは、main の chart で `helm upgrade` をやり直します。
