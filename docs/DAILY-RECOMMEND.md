# 今日のおすすめ 日次手順（スケジュール起動用）

このファイルは、ルーティンがスケジュール起動（ペイロードなし）された時に、その日の「今日のおすすめ」を1件生成するための手順の正本である。

1. 対象日は実行日の日付（JST、YYYY-MM-DD）とする。
2. 冪等性: data/recommendations.json に当日分の date が既に存在する場合は、何も変更せず、その旨を board に status で報告して終了する。
3. 候補の収集: Google Drive フォルダ「動画文字起こし」（https://drive.google.com/drive/u/0/folders/1oKIMbsexlEVq4LLq8UMcHq4xihUWFN0U ）の一覧を Drive コネクタで取得し、ファイル名が `<videoId>.ja.json3` の動画を候補とする。data/videos.json と突き合わせ、実在する videoId のみ残す。
4. 除外: data/recommendations.json を読み、直近7日以内（対象日から遡って7日以内）に紹介された videoId を候補から除く。それより前の重複は可とする。
5. 選定: 残った候補から完全ランダムに1本選ぶ。再生数・レア度・シリーズ・投稿順などで寄せない。
6. 字幕の読み取り: 選んだ動画の `<videoId>.ja.json3` を Drive から取得し、json3 の events（tStartMs と segs の utf8）を連結してテキスト化する。通常動画は全文を読む。配信（長時間）は全体を5区間に分け、真ん中の区間から読んで左右へ広げ、タイトルと内容が照合できたら止める。YouTube 自動文字起こしは誤りが多い前提で、原文を引用せず、内容の要約として扱う。
7. transcripts への反映: 内容の要約（summary）と、ティザー用の紹介ライン3行（各行31文字以内、開始秒 t つき）を作り、data/transcripts.json の v2 形式 {"<videoId>": {"summary": ..., "lines": [{"t": 秒, "text": ...}]}} にマージする。既存エントリは壊さない。
8. 紹介文: reason は字幕の内容から2〜3行で書く。断定形で書く（「〜のようで」「〜みたい」等の伝聞・推量で弱めない）。その動画単体で完結させ、前日・前回・昨日など過去の紹介への言及は書かない。highlight は短い一言。
9. フォールバック: Drive の字幕が取得・読み取りできない場合は、タイトル等のメタデータから reason を書き（ルールは同じ）、その旨を board の status に明記する。その日は data/transcripts.json を変更しない。
10. 反映: data/recommendations.json に {date, videoId, title, reason, highlight} を追記し、手順7の transcripts.json のマージとあわせて main へ直接コミット＆push する（この2ファイルの main 直接 push は本人の 2026-12-06 の指示で許可済み）。
11. 報告: board（プロジェクト oshi-haishingacha）に status を投稿する（選んだ動画のタイトルと videoId、字幕から書いたかフォールバックかを明記）。
