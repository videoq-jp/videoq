# 共有画面の実ブラウザー比較

実装: 1abe6f67。元SPA: f6b9bb3e の比較用build。Ego Browser、同じPageを再利用。ローカルの合成API／動画／回答を使用し、実バックエンドの永続化や権限変更の受け入れ試験ではない。

## 確認結果

- EN PC 1841×940: 見出し、概要・Q&A・動画・AIタブ、動画行、入力・送信の位置と寸法が一致。ready画像の差分は動画内のnative buffering表示 (624,377)–(668,442) のみ。
- EN PCの質問送信: 元SPAとRSCで各1回の合成stream要求。回答領域の画素差0。Markdown、数式、表、引用、ツール表示、評価ボタンを保持。入力枠のフォーカス状態と動画内には画像差がある。
- RSC引用: timestamp 0.1秒への移動と再生開始を観測。
- EN PC Q&A: 両方で元の質問フォームを開き、タイトル・詳細の下書きが概要→Q&A切替後も残る。書込みは実行していない。
- JA mobile 390×844: 元SPAは /ja/share/mobile-performance、RSCは /share/mobile-performance。初期画像差は動画領域内 (15,82)–(231,206)。公開バッジ、挨拶、タブ、入力、送信を保持。
- JA mobileの両方で、入力を実クリックするとvideoの高さ0、動画を表示ボタンが現れる。動画一覧→AIに質問後も「モバイル下書き」を保持。動画を表示でプレイヤーを再表示。selected tabはAIに質問、header高さ72pxを確認。

## 証拠と限界

各 original-*.png / rsc-*.png とリクエストJSONLを保存した。mobile-collapsed画像は入力フォーカス、タブ色のtransition、撮影時の表示位置が揃っておらず、全画素一致の証明には使わない。初期・回答の上記限定領域以外も完全一致と断定しない。

Egoのdevice metricsは各scriptで再設定。最初のRSC動画未読込はfixtureがquery付きmedia URLを認識しなかった問題で、pathname照合へ修正して比較をやり直した。準備済み入力から遅延入力への置換時にfillがdetachedを報告する場合も、再送信せず現在の値を確認した。

streamログはbodyのみで、share_slugのURL queryを直接記録していない。共有キーの契約のbrowser証拠とはしない。保存会話の読込みも固定fixtureであり、実際の会話永続化・操作なし復元の完全な証明ではない。比較用旧buildは性能用の固定lockfileベースラインではない。

共有失効、Cookie所有者切替、遅いFlight、実BFCache、QA書込み、実転送/CPU、英語モバイル／日本語PCを含む全操作の網羅は未完了。共有の静的JS 150KB目標もJA950 B／EN547 B超過が残る。
