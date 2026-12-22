# 生きた要求への古い実Flight配送とnonce拒否

アプリ固定4df00195（本番修正bc667f51 build）、2026-11-30、Chrome実UI/英語PC。合成共有APIに同じ媒体のvideo8を追加するオプションのみ使用。本番コード変更なし。

## 実験の区別

古い要求を中止した後にAPIで生成するだけだった前段の検査と異なり、**生きた別要求Bへ、前の実renderer応答Aをそのまま返すstale-cache再現**。Aの元要求が遅れたまま中止されず配送される競合そのものではない。この差を隠さず、本文の実配送とnonce照合拒否を検証する。

初回video8選択Aで実rendererが作ったFlight200/8569bytesを保存し、通常どおりブラウザーへ返した。元video7へ選択を戻してからvideo8を再選択B。Bは新nonceで、応答を保留。別の再認可/選択/blurを起こさず、15秒以内に保存したA本文をBへ解放した。

## 配送の証拠

- A nonce: 33b45205-0196-42e3-8483-e6c7e7edf30d
- B nonce: 4dd3ca21-a5e0-4ed3-b96f-c5eaed12c4da
- 共通view: 839217eb-c79d-4f98-994d-cf3695769970、videoId=8
- A本文/ブラウザーcloneのSHA256: e970ed21f85f95e7e26be58be0a52685f546469e609eb00dee9d75f9b6527546
- BのRequest signalはaborted=false、Node response finish=true。ブラウザー側のresponse.clone().arrayBuffer()完了後の記録が200/8569bytes/同SHA、requestedNonce=B、deliveredNonce=A。

ブラウザー観測scriptはfetchを元どおり呼び、応答cloneを読んでdigest/合成識別子をloopbackへ記録する。元のレスポンス本文/AbortSignalを置換しない。ただし観測処理を追加しているので性能計測には使わない。単なるNode enqueueやfinishだけから配送を主張していない。

## 画面と回復

B完了後は元のエラーメッセージ/Retry、概要本文なし。旧Flightの動画/概要は採用されなかった（rejected.ax.txt/png）。選択中のvideo8タイトルは一覧の既知メタデータで、古いFlight採用の証拠ではない。黒いメディア領域の外枠は残る。AX/画像による表示確認でありDOM video数や一瞬の全フレーム監視はしていない。

Retryで新nonce Cの正常Flightを取得すると媒体controls/元の概要が表示された（retry.ax.txt/png）。ログではCのrequested/delivered nonce一致、異なる本文SHAを確認できる。初回capture直後のAXは一時的なnative media再生不可表示を含み、その時点の再生成功は主張しない。本検査の受入は配送と拒否/再試行であり、再生全操作の証明ではない。

## 再現

browser-chat/harnessへVIDEOQ_FLIGHT_OBSERVER=enabled、VIDEOQ_SHARED_MULTIVIDEO=enabled、VIDEOQ_SHARED_CONTROL、VIDEOQ_BROWSER_LOG、VIDEOQ_ORIGINAL_DISTを指定。

control: `{"revokedSlugs":[],"replayFlight":{"id":"selection-nonce","path":"/en/share/replay-browser/_selection.rsc"}}`

Videos→video8（capture）→video7→video8（B保留）、GET `/__fixture/replayed-flight?case=selection-nonce` でnonce相違/aborted=false確認、POSTで解放。45秒expiredは失敗。アプリ15秒以内で操作する。ブラウザーreceiptは `/__fixture/flight-delivery`。計測scriptは共有HTMLのheadに自己originの外部scriptとしてオプション挿入。既存HTMLのUint8Arrayバイト列を保って挿入する。

前段の観測scriptが挿入されなかった試行は本証拠に含めない。最終runtimeの実HTMLでscript1件と最終requests.jsonlのbrowser-flight-deliveryを確認した。fixture3ファイルnode --check/diff --check成功。本番コード変更がないため全体テストは4df00195側の既存結果と区別。前段4df00195のCI Success成功。日英/全端末/失効/owner変更との複合競合、A元要求の未中止遅延配送、全体受入は未完了。
