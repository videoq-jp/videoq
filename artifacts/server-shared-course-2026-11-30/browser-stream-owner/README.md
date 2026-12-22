# 回答生成中の別タブ所有者切替

アプリ実装93baefddのbuild、fixture base 3779e242、Chrome CUA、英語PC。loopbackの合成APIのみ。前段でEgoの入力クリック前にvisibility反復が起きることを観測済みのため、Chromeの実UIを使用した。

## 操作と観測

1. identity fixtureでmemberを選び、別タブで `/en/share/stream-owner-browser` を表示。`Stream ownership question` を送った。
2. SSE fixtureは `OLD OWNER PARTIAL ANSWER` のtext_deltaだけを返して保留。質問と途中回答、入力/送信無効をAXと画像で確認した。Request signalは未中止。
3. identityタブでadminをクリック。HttpOnly Cookie変更と既存形式のlocalStorage通知が実行され、別タブはCookie/Server認可を再確認。旧Request signalのabortをAPI側で観測した。元の質問/途中回答は消え、挨拶と空入力になった。
4. `POST /__fixture/held-stream?case=owner-stream` で旧回答の続きとdoneをAPI側のReadableStreamへenqueueした。元HTTP要求はすでに中止済み。解放後のAXにも旧質問/部分回答/続きの追加はなく、復活しなかった。
5. adminで `Admin question after interrupted stream` をEnter送信。元のMarkdown/数式/表/引用/評価を含む合成回答を表示した。

stream要求は合計2回（各質問1回）。conversation_idは別で、新しい要求のmessagesはadminの新しい質問だけ。両方のURLにshare_slug、bodyにcourse_id=42を確認した。旧質問の再送はない。生ログ、部分回答/最終回答の画像、AX記録、verification.jsonを保存した。後半AXは前の表示からの差分である。

## 証拠の限界

API側のRequest signalはabortされたが、ReadableStream.cancel callbackは今回呼ばれていない。生ログの `tailDelivered:true` はローカルcontroller.enqueueの成功だけを意味し、ブラウザー到達の証明ではない。誤読を避けてfixtureソースのこのフィールド名をtailEnqueuedへ修正し、構文を再確認した。観測時の生ログは改変せず残す。この計測名以外の挙動変更はない。

別タブへのフォーカス移動を伴う所有者変更の操作全体を検証したもので、abortの原因をblurとstorage通知に単独分離してはいない。中止された元HTTP通信へ遅いAPIデータを生成しても、新所有者の画面へ持ち越されないことを確認した。未中止で配送された旧chunkの拒否、送信待ちのhandoff、実ログイン/バックエンド、実BFCache、全言語/端末の網羅ではない。

## 再現

build後のbrowser-chat/harness.mjsへVIDEOQ_SHARED_CONTROL、VIDEOQ_BROWSER_LOG、VIDEOQ_ORIGINAL_DISTを指定。controlは以下のJSONを使う。

`{"revokedSlugs":[],"holdStream":{"id":"owner-stream","question":"Stream ownership question"}}`

同じRSC originのidentityと共有画面を2タブで開き、上の順で操作する。GET `/__fixture/held-stream?case=owner-stream` はphase/aborted/cancelled/released/tailEnqueuedを返す。各idは最初の一致質問だけを保留し、120秒でexpiredになる。期限切れは解放成功と扱わない。

本番コード変更なし。2つのfixtureのnode --checkと実ブラウザー実行を検証範囲とし、アプリ全体テストの新しい再実行とはしない。前段3779e242のCI成功はci-3779e242.jsonへ別に記録している。
