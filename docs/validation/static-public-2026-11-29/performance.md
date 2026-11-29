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
| LP | 396,018 → 2,200 | 632,973 → 231,787 | 393.8 → 155.8 | 3,588 → 1,564 |
| ガイド一覧 | 396,535 → 2,200 | 558,446 → 157,427 | 283.8 → 169.2 | 3,196 → 1,184 |
| 規約 | 396,964 → 2,200 | 560,661 → 159,105 | 241.4 → 174.6 | 3,168 → 1,196 |
| 料金 | 397,803 → 2,200 | 561,544 → 153,445 | 257.0 → 183.4 | 3,156 → 1,184 |

初回JSは約99.4%、観測総転送は約63〜73%減った。JS削減率をCPU改善率とは
扱わない。ScriptDurationにはWappalyzerなどの拡張・計測コードも含まれる
（記録にも `Wappalyzer: getDom` がある）。アプリだけのCPU、最終LCP、field INP
を分離した値ではない。cross-originの転送量には公開範囲の制約もある。

warmのJS転送は両方式とも0だったが、旧方式にはReactの実行が残る。
ScriptDurationの中央値はLP 349.4→153.1、ガイド210.7→151.0、規約216.6→154.3、
料金234.2→173.5ms。3回の中央値から統計的な有意差を主張しない。
移行後のReact root commit記録はなく、ブラウザAPI取得も全4画面で
0になった。料金APIはサーバーへ移っており、API処理自体が消えたわけではない。

## 待ち時間と継続操作

料金のResource Timing上のTTFB（responseStart − requestStart）はcoldで
1.4→11.4ms。ローカルの固定APIによる値であり、実Stripeの遅延を推定できない。
通信latencyの設定値150msと、このlocalhostで観測されたTTFBは区別する。

初期実装はintervalリンクごとにdocumentを読み直した。その記録は
[reload-baseline/](reload-baseline/) に保存した。今回の実装は、最初に取得した
両intervalをHTMLに描画し、native radioとCSSで選択する。Reactは配信しない。
URLと言語リンクの同期だけを小さなJSで補助するため、共有entryは2,018→2,200 Bに
増えた。JS無効時も表示・選択・購入フォームは動き、URL同期だけが省かれる。

| 料金の一連の操作（初期表示→年額→月額） | 移行前SPA | document再取得版 | 現在のradio版 |
| --- | ---: | ---: | ---: |
| cold 観測総転送 | 561,544 B | 467,012 B | 158,119 B |
| warm 観測総転送 | 12,897 B | 11,381 B | 8,648 B |
| API取得回数（サーバー内部も含む） | 2 | 6 | 2 |

現在の全6試行・12操作は同じdocument内で完了し、HTMLは1回、APIは初回2件のみ。
遅れて取得されるfavicon/logoも総転送に含めるため、「全resource取得がゼロ」とは
扱わない。coldの年額切替elapsed中央値は約2.03秒、warmは約0.07秒だが、Egoの
入力・待機を含む値で、INPやクリックから次paintまでの時間ではない。

LPの追加stylesheetを除去し、landing styleは共通のindex stylesheetだけから読む。
現在のcold全3試行でもCSS取得は1件だった。CSS単体の削減と、ブラウザのキャッシュ・
画像取得タイミングを含む総転送の差は区別する。

## JS無効の表示確認

[no-javascript-matrix.json](no-javascript-matrix.json) に日英22ケースを保存した。
LP、ガイド一覧、全4ガイド、料金、規約・プライバシー・返金・法定表示で、
JavaScript実行を無効にした実ブラウザのh1・HTML言語・390pxでの横はみ出しを確認。
全22ケースで正しい言語の本文が表示され、document全体の横はみ出しはなかった。
[radio-interval-browser.json](radio-interval-browser.json) には追加の料金検証を保存した。
JS無効・390pxでもArrowRightで年額を選択でき、年額価格と正しいcheckout用interval・
lookup keyを持つフォームが表示される。スクリーンショットでも選択・focus表示を確認。
基本の動画再生・フォームHTTP契約は既存の別記録と合わせる。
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

- #1818 の残るruntime/CI受け入れを完了する。動的アプリ・チャット・重い依存は
  #1820〜#1822 のままであり、この記録をもって親goal完了とはしない。
