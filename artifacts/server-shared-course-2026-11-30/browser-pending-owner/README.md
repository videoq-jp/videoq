# 送信待ちhandoffの所有者切替

2026-11-30、アプリ93baefdd build、fixture base 2a02a896。Chrome実UI、英語PC、loopback合成APIのみ。

memberで `/en/share/pending-owner-browser` を開き、入力focusから実Serverアクセス認可Flightを保留した。`Pending member question must not send` を入力してEnter。入力が同文のままdisabledになることをAXで確認し、直ちに別タブのidentity fixtureでadminへ切り替えた。HttpOnly Cookie変更と既存形式localStorage通知を使い、共有画面へ手動イベントは発行していない。

保留された実Flightは200/7,422 bytes、access.ok=true/subject=member/courseId=42。readyの後にowner-change/admin、旧要求abortをログで確認。旧質問は消え、挨拶と空入力へ戻った。45秒期限前に旧Flightを解放しphase=releasedを確認したが、旧質問のstreamは0件。adminの新しい質問 `Admin question after pending handoff` だけが1回送信され、元のMarkdown/数式/表/引用/評価を含む合成回答が表示された。

requests.jsonl、pending.ax.txt（差分AX）、admin-answer.ax.txt、admin-answer.pngを保存。旧要求は中止済みであり、未中止で配送された旧応答の拒否やabort原因のblur/storage単独分離、他言語/端末、実認証/バックエンドの証明ではない。

再現control: `{"revokedSlugs":[],"holdFlight":{"id":"pending-owner","path":"/en/share/pending-owner-browser/_access.rsc"}}`。既存browser-chat/harnessへVIDEOQ_SHARED_CONTROL/VIDEOQ_BROWSER_LOG/VIDEOQ_ORIGINAL_DISTを指定し、identityと共有画面を2タブで操作。GET/POST `/__fixture/held-flight?case=pending-owner` で状態確認/解放。本番コード変更なし。gateには合成access識別子のreceiptだけを追加しnode --check成功。全体受入は未完了。
