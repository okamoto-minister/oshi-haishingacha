---
name: board-report
description: ai-platform board への報告手順。作業の完了報告（status）、詰まったときの質問（question）、プロジェクト状態の変更（state）は、必ずこのスキルに従って board に書き戻すこと。
---

# board への報告（board-report）

このプロジェクトの進捗は、ai-platform の board で管理されている。セッションの成果は board に書き戻して初めて完了とする。

## 接続方法

- 投稿は `board` コマンドで行う（環境のセットアップで設置済み）。PATH に無ければ `~/bin/board` を使う。
- プロジェクトIDはリポ内の `.claude/board-project-id` から自動で解決される（環境は全プロジェクト共有で、環境変数の値は他プロジェクトのものになり得るので信用しない）。接続先は環境変数 BOARD_BASE_URL から読まれる。トークンは環境変数 BOARD_TOKEN があればそれを使い、無ければネットワークシークレットが対象ホストへのリクエストに自動付与する（セッション側でトークンを扱う必要はない）。
- 投稿先が正しいか不安な場合は `board project` で解決結果（IDと出所）を確認できる。
- board コマンドが使えない場合のみ、直接投稿する（プロジェクトIDは `.claude/board-project-id` の内容を使う）：
  - 投稿：POST $BOARD_BASE_URL/api/projects/<プロジェクトID>/posts（ボディ {"type": "status", "summary": "要約", "body": "本文"}）
  - 状態変更：POST $BOARD_BASE_URL/api/projects/<プロジェクトID>/state（ボディ {"state": "delivered", "ball": "tomo"}）

## 使い方

- 完了報告：`board status "一行要約" "本文"` のあと `board state delivered tomo`
- 質問：`board question "一行要約" "本文"`

## いつ・何を書くか

- **完了時（status）**：作業が終わったら必ず status を投稿し、状態を delivered／ball: tomo に変更する。本文には次を含める：何をしたか、PR 番号と CI の結果、デプロイの成否、テスト結果、残っている課題。判断の根拠にした board の decision／spec の id があれば書く。
- **詰まったとき（question）**：仕様の疑問、または人間の許可が必要な操作だと分かった場合は、その操作を実行せず、question に「何が・なぜ必要か」を書いて止まる。特に「ユーザーに許可を取る」と決まった段階で書くことは最優先で、操作の必要性や判断の要否とは独立に適用する。
- **途中経過**：長時間の作業で節目がある場合、status で短く経過を残してよい（必須ではない）。

## 禁止事項

- board への報告なしにセッションを終えること。
- トークンや接続情報をリポジトリに保存すること。
- 報告のために実データへテスト書き込みをすること。
