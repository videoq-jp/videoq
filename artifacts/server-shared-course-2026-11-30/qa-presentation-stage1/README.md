# 第一段階：QA controllerと表示の接点

base6dd2973a、2026-11-30。管理方針msg_d6d218ea58da/msg_429992fb2138に従う段階分割。設計契約は../browser-resize-qa/implementation-boundary.md。

CourseQaPanelにpure presentation adapter（present）を追加。未指定の既存SPAは同じviewを直接返す。loading/admitted/pausedを表示側へ渡すが、これはUI gateでありServer認可の代替ではない。状態・query/mutation・waiter・late completionの寿命はCourseQaControllerに残し、表示subtreeの交換と分離する。markup/業務処理/既存のowner keyと認可処理は変更していない。

追加3件は、表示subtreeを別keyで作り直しても未送信title/body/openを保持しCancelできること、write1を送信中に表示交換しpause中の成功をreadmission後1回だけ反映すること、pending identityでは旧formをLoadingへ置換しQA read/writeを増やさないこと。これはJSDOM統合で、実viewportやRSC bridgeへの接続試験ではない。

検査：全208files/2288tests成功（追加3件込み）、lines96.10/branches86.98%、typecheckと変更2ファイルLint成功、RSC production buildと全JS回帰上限成功。共有静的gzip JA149852/EN149480で150000以内。個別gzip合計であり実転送/CPUではない。JS報告のvideo-detail/adminは既存target未達を維持し、回帰上限の成功を全ページ目標達成にはしない。今回はSPA distを作り直しておらず、共有RSCは今回のbuildから捕捉したHTML/Flight/closureの値。

第一段階だけではresponsive不具合は未修正。第二段階はRSC shared scopeのpersistent controller/認可付きpresentation bridge、未送信/送信中/遅い応答/Cancel、owner A-B-A/失効/scope、二重mountなし/初期JS予算を確認する。新global cache/DOM reparent/共通SPA仕様/Try/性能再測定/CSVは対象外。Draft/全体未完了、merge/deploy/支出なし。
