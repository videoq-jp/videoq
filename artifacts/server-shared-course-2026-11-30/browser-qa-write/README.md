# 共有Q&A書込み・遅い応答と所有者

2026-11-30、アプリ93baefdd build、fixture base909d760d、Chrome実UI/英語PC、loopback合成API。オプション `VIDEOQ_QA_WRITE=enabled` の時だけqa-fixture.mjsが有効。永続DB/実アカウントは使用しない。

## 結果

1. memberで共有Q&Aを開き質問 `Member published question` / `Synthetic question details` を投稿。質問詳細へ遷移し、回答 `Member published answer` を投稿。各書込みは1回、入力は完了後に空。元のフォーム/詳細/投稿者/回答表示を使用した。
2. memberで回答 `Member committed reply before owner switch` を投稿し、APIでは保存後の応答だけを保留（qa-owner）。disabled入力を確認して別タブの合成HttpOnly Cookie/既存形式storage通知でadminへ変更。新ownerは一覧へ戻り旧入力/選択状態を破棄。保留応答を期限内に解放しても一覧のまま。adminが明示して質問を開き直すと公開済み回答2件は読めるが、memberの編集/削除ボタンはなく、新回答入力は空だった。公開された回答自体は所有者切替時に消える対象ではない。
3. adminの回答 `Admin committed reply across same owner pause` を保留（qa-pause）し、別タブの見出しクリック後に解放。回答は1回反映され入力は空。ただしこの操作では認可再読込をログで観測していないため、**一時停止/再認可の証明とはしない**。名称は操作時の文言として残す。
4. adminの回答 `Admin reply while readmission waits` を保存後保留（qa-readmit）。別タブで同じadminを再選択して実storage通知を発生させ、access Flightも保留（qa-readmit-access）。Q&AがLoadingになることをAXで確認。ログで実Flight200/access.subject=adminがready、次に書込み応答released、最後に認可Flight releasedの順を確認した。再認可後は元の詳細/回答4件、入力空。書込みは1回で再送なし。qa.getは2回であり、読み取り回数削減の証明ではない。

ログの書込み合計はask1/reply4で各固有本文1回。courseId=42/shareSlug=qa-write-browserが全要求に含まれる。AXは一部差分のため前後記録と合わせる。completed.pngは最終状態。

## 再現

既存browser-chat/harness.mjsをVIDEOQ_QA_WRITE=enabled、VIDEOQ_SHARED_CONTROL、VIDEOQ_BROWSER_LOG、VIDEOQ_ORIGINAL_DIST付きで起動。identityと `/en/share/qa-write-browser` を同一originの2タブで開く。初期controlは `{"revokedSlugs":[]}`。holdQaへ `{"id":"qa-owner","procedure":"qa.reply"}` を追加すると最初の一致書込みを保存後120秒保留。GET/POST `/__fixture/held-qa?case=qa-owner` で確認/解放する。期限切れは成功としない。

再認可ケースではholdQaのidをqa-readmitに変更し、holdFlightへ `{"id":"qa-readmit-access","path":"/en/share/qa-write-browser/_access.rsc"}` を追加。書込み応答を先に、アクセスFlightを後に解放する。既存のFlight15秒タイムアウト内で操作する。

本番コード変更なし。fixture2ファイルnode --check、diff --checkと実ブラウザー操作で確認。実認証/永続化/バックエンド認可、エラー再試行、編集/削除/投票、日英全端末、実BFCache、全体受入は未完了。fixtureのcanEdit等は合成ownerに基づく表示用データで実APIの認可検査を代替しない。
