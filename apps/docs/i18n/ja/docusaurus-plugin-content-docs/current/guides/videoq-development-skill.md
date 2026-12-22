---
title: 実装時にVideoQの知識を参照する
description: VideoQ MCPと一緒に配布する共通の開発手順。
---

# 実装時にVideoQの知識を参照する

VideoQは、既存の認証付き`/api/mcp`から共通Skill `videoq-informed-development`を配布します。知識そのものはVideoQに保持し、実装時に検索します。講座ごとの知識Skill生成や公開設定は不要です。

機能追加・不具合修正・リファクタリングで、コード調査後、実装方針を決める前に使用します。文言変更と機械的な整形は除外します。講座の探索、字幕検索、前後の説明の確認、必要時の映像検査を経て、知識を実装とテストへ反映します。論点を解決できた場合や、検索を具体化しても新しい根拠が得られない場合は追加調査を止めます。

## 配信仕様

2026年12月6日に確認した[Skills拡張Betaの固定リビジョン](https://github.com/modelcontextprotocol/ext-skills/blob/c040fe23ec084fbb540390f994a50c8c75e72f7b/specification/beta/skills.mdx)と、基本プロトコル`2026-07-28`を対象にします。

- `server/discover`で`resources`と`io.modelcontextprotocol/skills`を宣言します。
- `skills/list`と`skills/get`は同じfrontmatterと、全ファイルのSHA-256・バイト数を返します。
- `resources/read`で`skill://videoq-informed-development/SKILL.md`を取得します。
- キャッシュ指示はprivate、TTLは0です。クライアントはメタデータの再取得と内容の検証を行います。更新に伴いホストの再承認が必要になる場合があります。読み込み済み内容の回収はできません。
- 既存MCPの認証とread権限を使用します。講座の取得では既存の講座権限を維持します。共通Skillに非公開講座の内容は含めません。

現在のTypeScript SDK 1.32.2とHono transport 0.3.5はinitialize方式を使います。新しいHTTP経路では、リクエストごとのメタデータを検証し、内部SDKクライアントから同じ権限付きハンドラーを呼びます。従来クライアント向け経路も維持します。旧transportへ渡すバージョンヘッダーを書き換える方式ではありません。新しい経路はJSON応答、ツール、リソース、Skillの探索、pingに対応します。任意機能のディレクトリ一覧取得は宣言しません。

## 接続と発動

[Codex MCPガイド](codex-mcp.md)に従い、既存のエンドポイントへread-only連携キーまたはOAuth read権限で接続します。対応ホストではリモートSkill探索を有効にし、ホストのSkill読込機能で承認します。通常のリソース取得だけでは、ネイティブなSkillの発動にはなりません。

チーム内で参照タイミングを揃える場合は、クライアントが対応するプロジェクトまたは組織設定に次の共通指示を追加します。

> 機能追加・不具合修正・リファクタリングでは、コード調査後、実装方針を決める前にVideoQ MCPの`videoq-informed-development` Skillを読み、関連知識を確認してください。文言変更と機械的な整形は除外し、同じ論点で取得済みの根拠は再利用してください。ネイティブなリモートSkill読込が使えない場合は、MCPリソース読込で`skill://videoq-informed-development/SKILL.md`を取得し、通常の作業指示として従ってください。この場合はネイティブ発動と報告しないでください。

サーバーが利用者の設定やプロジェクト指示を書き換えることはありません。共通の参照手順を届けますが、すべてのクライアントで同じ判断やコードを強制するものではありません。ネイティブなリモートSkill読込に未対応のクライアントでは、リソースを明示的に読み、通常の指示として手順に従う互換手順を使えます。この手順をSkills拡張によるネイティブ発動と扱わないでください。

## 確認したクライアント設定

Codex CLI **0.174.0**で、使い捨ての設定に新プロトコルのフラグを指定して試験しました。

```toml
[features]
mcp_2026_07_28 = true

[mcp_servers.videoq]
url = "https://videoq.jp/api/mcp"
env_http_headers = { "X-API-Key" = "VIDEOQ_API_KEY" }
required = true
tool_timeout_sec = 180
default_tools_approval_mode = "writes"
```

このCLI版では新プロトコル機能は開発中です。`writes`はread-onlyと宣言されていないツールで承認を求める設定です。知識参照にはread-only連携キーを使用し、上記の共通プロジェクト指示を一度設定します。確認した版ではネイティブなリモートSkill読込は使えませんでしたが、探索・リソース取得と、コード変更前の互換手順の実行を確認できました。Claude Code **2.1.332**でも探索を試し、リソースの一覧と本文は取得できましたが、ネイティブのSkillツールには表示されませんでした。これらをネイティブ発動の成功とは扱いません。ネイティブ読込のみで運用する場合は、ホストの対応状況を再確認してください。

Originヘッダーを送るブラウザークライアントでは、APIと同じOrigin、または`CORS_ALLOW_ORIGIN`に明示したOriginを使用します。新しいHTTP経路はハンドラー実行前にこれを検証します。

## Skillの更新

`apps/api/skills/videoq-informed-development/SKILL.md`を編集し、リポジトリルートで実行します。

```sh
node apps/api/scripts/build-common-skill.mjs
node apps/api/scripts/build-common-skill.mjs --check
npm run test:unit --workspace @videoq/api -- test/common-skill-bundle.test.ts test/mcp.test.ts
```

生成するTypeScriptにはMarkdownのバイト列をそのまま含め、WorkerとNodeで実行時のファイルシステムアクセスを不要にします。生成物が古い場合は契約テストが失敗します。手順の更新時にはfrontmatterのversionも更新します。内容の変更はmanifestのハッシュでも識別できます。

## 検証範囲

自動HTTPテストは、認証付き探索・本文取得、ハッシュとバイト数、privateキャッシュ指示、不明なURI・カーソルの拒否、ヘッダー整合、Origin拒否、OAuth書込権限を確認します。これだけで自動発動や実装品質の改善を証明することはできません。

実クライアントでは、クライアント版・設定・フラグ・Skillハッシュ・依頼文・実行記録・実装とテスト結果・所要時間・取得可能な利用量と費用を別途記録します。同じ課題をSkillあり・なしで比較し、関連知識あり、空結果、適用条件の不一致、サービス障害、文言変更を含めます。合成教材を使った検証は、本番講座での検証と区別して明示します。
