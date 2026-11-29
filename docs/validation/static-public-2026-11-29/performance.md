# 公開ページの比較計測

#1819 / #1816。生データは同じディレクトリの `browser-*-control.json.gz` と
`browser-*-native.json.gz`、集計は [comparison-summary.json](comparison-summary.json)。
**4画面 × 2方式 × cold/warm × 3回 = 48サンプル、60操作**を検証した。

比較元は公開ページ移行前の `dd9982fdcb7be1173eaa23b783dd111f2ac55e0c`
（#1818）を別worktreeでビルドしたもの。React/Router更新の効果を混ぜないよう、
依存lockを一致させ、ページのhydration/data完了を待つ計測用Effectだけ追加した。
過去の #1817 の記録を今回の実測値として再利用した比較ではない。
各記録にcommit、lock・HTML・fixture・追加計測コードのSHAを保存している。
再現スクリプトを別worktreeでも実行し、4ページのHTMLのSHAがすべて一致した
（[control-reproduction.json](control-reproduction.json)）。

条件は既存のEgoプロファイル、Chrome 156、390×844、CPU 4倍、通信設定150ms・
200,000 B/s down・93,750 B/s up。coldは試行中ずっとHTTP cache無効、warmは
cache有効の予備訪問後。プロファイル全体のcookie/cacheは削除していない。
匿名の固定APIデータと同じgzip level 9配信を使う。料金の移行後だけは実際の
Node HTTP rendererへ中継し、そのrendererも同じローカルAPIを読む。
実Stripe、DB、AI、Cloudflare本番edgeの待ち時間はこの実験に含まれない。

## 初回表示の結果

coldの中央値。JSはgzip後のブラウザ観測body bytes。総転送はResource Timingで
観測できたHTML・各resourceと、そのAPIが報告するheader相当の転送計上を含む。
単位はB、時間はms。

| 画面 | JS 移行前 → 後 | 観測総転送 移行前 → 後 | ScriptDuration 移行前 → 後 | FCP 移行前 → 後 |
| --- | ---: | ---: | ---: | ---: |
| LP | 396,018 → 2,018 | 632,973 → 235,672 | 393.8 → 198.7 | 3,588 → 1,648 |
| ガイド一覧 | 396,535 → 2,018 | 558,446 → 157,253 | 283.8 → 189.6 | 3,196 → 1,192 |
| 規約 | 396,964 → 2,018 | 560,661 → 158,930 | 241.4 → 181.5 | 3,168 → 1,192 |
| 料金 | 397,803 → 2,018 | 561,544 → 157,229 | 257.0 → 182.6 | 3,156 → 1,196 |

初回JSは約99.5%、観測総転送は約63〜72%減った。JS削減率をCPU改善率とは
扱わない。ScriptDurationにはWappalyzerなどの拡張・計測コードも含まれる
（記録にも `Wappalyzer: getDom` がある）。アプリだけのCPU、最終LCP、field INP
を分離した値ではない。cross-originの転送量には公開範囲の制約もある。

warmのJS転送は両方式とも0だったが、旧方式にはReactの実行が残る。
ScriptDurationの中央値はLP 349.4→170.6、ガイド210.7→202.7、規約216.6→186.4、
料金234.2→172.1ms。ガイドのwarm差は小さく、3回の中央値から統計的な有意差を
主張しない。移行後のReact root commit記録はなく、ブラウザAPI取得も全4画面で
0になった。料金APIはサーバーへ移っており、API処理自体が消えたわけではない。

## 待ち時間と継続操作

料金のResource Timing上のTTFB（responseStart − requestStart）はcoldで
1.4→8.7ms。ローカルの固定APIによる値であり、実Stripeの遅延を推定できない。
通信latencyの設定値150msと、このlocalhostで観測されたTTFBは区別する。

料金を年額→月額と切り替える一連の操作では、旧方式はSPA内の変更、現方式は
通常のdocument navigationになる。**cold条件ではCSS/fontsまで毎回再取得する**
ため、初期表示だけの削減率を一連の操作に当てはめてはいけない。

| 料金の一連の操作 | 移行前 | 現方式 |
| --- | ---: | ---: |
| cold 観測総転送 | 561,544 B | 467,012 B |
| warm 観測総転送 | 12,897 B | 11,381 B |
| API取得回数（サーバー内部も含む） | 2 | 6 |
| cold 年額切替・自動操作elapsed | 約1.95秒 | 約4.89秒 |
| warm 年額切替・自動操作elapsed | 約1.13秒 | 約0.57秒 |

elapsedにはEgoの入力・待機が含まれ、クリックから次paintまでの時間でもINPでも
ない。warmの逆転からUI単体が速いとも判断しない。一方、documentごとの再取得と
API増加は実際の構造上の差として確認できた。

この結果から、料金切替は**最初に取得済みの両intervalをHTMLに描画し、nativeな
radio/CSSで選択する構成**へ改善する。元のcatalog APIはすでに両intervalを返す。
URLの同期だけを小さく補助すれば、Reactも再取得も不要で、JS無効時の購入フォーム
も維持できる。これと、下記のCSS重複解消を #1819 の残作業として扱う。

## JS無効の表示確認

[no-javascript-matrix.json](no-javascript-matrix.json) に日英22ケースを保存した。
LP、ガイド一覧、全4ガイド、料金、規約・プライバシー・返金・法定表示で、
JavaScript実行を無効にした実ブラウザのh1・HTML言語・390pxでの横はみ出しを確認。
全22ケースで正しい言語の本文が表示され、document全体の横はみ出しはなかった。
基本のnative keyboard操作・動画再生・フォームHTTP契約は既存の別記録と合わせる。
これはすべての支援技術による網羅的なアクセシビリティ監査の主張ではない。

## 再現手順

この記録のコード・lockで依存を導入し、次を実行する。control用ディレクトリは
未作成のパスにする。prepareは既存ディレクトリを上書きしない。依存を共有するが、
各worktreeのbuild/cacheは分離する。

```sh
npm run build --workspace @videoq/web
node apps/web/scripts/prepare-public-performance-control.mjs --directory /tmp/videoq-public-control
node apps/web/scripts/public-performance-server.mjs --control-dir /tmp/videoq-public-control/apps/web/dist
```

Egoのskillを読み、同じgoalのtaskspaceを使用する。出力されたorigin情報は
private cacheに保存される。別ターミナルで全組合せを実行する。

```sh
node apps/web/scripts/measure-public-performance.mjs --space ID --variant control --scenario landing
```

`--variant` は `control` / `native`、`--scenario` は `landing` / `guide` / `legal` /
`pricing`。8組を実行後、次で集計する。

```sh
node apps/web/scripts/summarize-public-performance.mjs
```

初期のLP試行はツールの15秒待機を超えたため破棄し、同じ通信・CPU条件のまま
上限を45秒へ延長した。長いLPのnative scrollにも待機を与えた。途中sampleを
checkpointに保存し、6サンプル完了時だけ完成ファイルとする。native遷移は
遷移先のload完了まで待ち、後続CSS/JSを落とさず集計した。失敗・途中の試行は
今回の48サンプルに混ぜていない。

## 残作業

- 料金切替をnative controlと初回snapshotの選択へ変更し、追加API/HTML取得を除く。
- LPの `index-*.css` と `public-document-*.css` に重複するlanding styleを解消する。
  現成果物では両方に `.lp-hero`・`.lp-use-documents`・`.lp-film-player` がある。
- 上記変更後の生成物・機能・差分計測を検証する。
- #1818 の残るruntime/CI受け入れを完了する。動的アプリ・チャット・重い依存は
  #1820〜#1822 のままであり、この記録をもって親goal完了とはしない。
