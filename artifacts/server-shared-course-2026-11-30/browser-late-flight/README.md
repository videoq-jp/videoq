# 共有失効が古いFlightより先に確定する競合

実装93baefddのbuild、Ego Browser、ローカル合成API。同じPageでEN `/en/share/late-browser`、JA `/share/late-browser-ja` を順に検証した。

## 順序と結果

1. 認可された講座・動画・入力を表示。
2. control JSONへ `holdFlight: {id, path}` を設定し、アプリの `videoq:session-check` 通知で再確認を開始。
3. gateが実built rendererのFlight本文を最後まで消費して保留。ENは200／46,851 bytes、JAは200／46,206 bytesで、両方とも実際の講義表示を含んだ。この時点のrequest signalは未中止。
4. 同じslugへの共有APIを404へ変え、もう一度session-checkを通知。新しいFlightが共有エラーを反映し、video/inputのDOM数が0になった。新しい確認により古いrequest signalは中止された。
5. HTTP controlへPOSTして古い200本文の保留を解除。gateのphaseはreleasedとなったが、ページは共有エラーのままでvideo/inputは0、非公開診断も出なかった。MutationObserverの記録でも失効確定後にvideo/inputは復活していない。

`requests.jsonl` にrendering→ready、未中止→中止、認可→失効、releasedの順を保存。各言語の結果JSONと解放後のスクリーンショットも保存した。

## 検証の限界

実ブラウザー／実React Router／実Flightで、次の認可確認が古い通信を中止する経路を確認した。中止後の古い本文をReactが受け取ったという証明ではない。中止されずに配送された旧結果のnonce拒否、別所有者、QA書込み、実BFCache、実バックエンド、通常の別タブ認証通知の網羅は未完了。再確認の起動は明示したアプリ通知であり、Egoのclickがvisibilityを変える問題を回避した制御された検証である。

## 再現

既存のbrowser-chat/harness.mjsに `VIDEOQ_SHARED_CONTROL=/absolute/control.json` と元SPAの `VIDEOQ_ORIGINAL_DIST`、ログの `VIDEOQ_BROWSER_LOG` を渡す。control初期値は `{"revokedSlugs":[]}`。

初期ページ表示後、`holdFlight` に一意な小文字IDと対象 `.rsc` pathnameを設定。gateは各IDの最初の一致リクエストだけを保留する。`GET /__fixture/held-flight?case=ID` でready／bytes／status／abortedを確認し、revokedSlugs更新後にもう一度アプリの通知を送る。新しいエラーが確定してから `POST /__fixture/held-flight?case=ID` で解除する。

gateは45秒で期限切れ503になる。期限切れを解放成功として扱わない。これはloopbackの検証用fixtureのみで、本番adapterや認可処理には変更しない。今回の変更の検査は2つのfixtureの `node --check` と上記の実行結果で、アプリ全体のテストを新たに再実行してはいない。
