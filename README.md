# 子兎白にぃと配信ガチャ

VTuber「子兎白にぃと」（YouTube [@KotoshiroNiito](https://www.youtube.com/@KotoshiroNiito)）の配信アーカイブ・動画をカード化した図鑑と、過去のおすすめ一覧のサイトです。非公式のファン制作物です。

SPEC-017（2026-12-06）でガチャ機能（抽選・ティザー／神引き演出・所持記録）は撤去しました。サイト名は変更していません。

- サイト: https://oshi-haishingacha.web.app/
- ビルド不要の静的サイト（素の HTML/CSS/JS）。Firebase Hosting でリポのルートを公開（main への push で GitHub Actions が自動デプロイ）。
- 実行時に API キーは使いません。画面は `data/videos.json` を読むだけです。
- 所持記録などのブラウザ保存はしません（SPEC-017 で所持の概念を撤去）。

## 構成

| パス | 内容 |
| --- | --- |
| `index.html` / `style.css` / `app.js` | 画面（図鑑・過去のおすすめ の2タブ） |
| `data/videos.json` | カードデータ（事前生成した静的JSON） |
| `data/recommendations.json` | 今日のおすすめ（運用ジョブが追記する静的JSON） |
| `data/transcripts.json` | 文字起こし（SPEC-017 以降サイトは読まない。データと日次生成は当面維持） |
| `tools/fetch_videos.py` | データ生成スクリプト（YouTube Data API v3、標準ライブラリのみ） |
| `tools/classify.py` | レア度ボーナス・シリーズ・メーカー／企画の判定（API 不要。単独でも再計算可） |
| `.github/workflows/fetch-data.yml` | データ更新ワークフロー（手動実行） |
| `.github/workflows/deploy-hosting.yml` | Firebase Hosting へのデプロイ（main への push・fetch-data 完了時。認証は Workload Identity Federation、値は GitHub Variables `GCP_WORKLOAD_IDENTITY_PROVIDER` / `GCP_SERVICE_ACCOUNT` / `FIREBASE_PROJECT_ID`） |
| `firebase.json` | Hosting 設定（公開ディレクトリはリポのルート） |

## データ更新の手順

1. リポの Settings → Secrets and variables → Actions に `YOUTUBE_API_KEY` を登録する（キーはファイルに書かない）。
2. Actions タブで `fetch-data` を手動実行（Run workflow）する。
3. `data/videos.json` に差分があれば自動でコミットされ、続けて deploy-hosting が走ってサイトに反映される。

ローカルで試す場合: `YOUTUBE_API_KEY=... python3 tools/fetch_videos.py --out data/videos.json`

API を使わずに分類だけやり直す場合: `python3 tools/classify.py --in data/videos.json --out data/videos.json`（集計も表示されます）

## データ仕様（`data/videos.json`）

- `generatedAt`: 生成日時（ISO 8601）
- `channel`: `{ id, handle, title }`
- `seriesLabels`: `{ シリーズキー: 表示名 }`（作品・親シリーズの表示用）
- `videos[]`: `{ id, title, url, thumbnail, publishedAt, viewCount, durationSec, isLive, rarity, baseRarity, bonus, series, seriesParent, maker, project }`
  - `rarity`: 最終レア度（基本レア度＋ボーナス）。`baseRarity`: 再生数だけで決めた基本レア度
  - `bonus`: 該当したボーナスのキー配列（`uta` / `guest` / `zensei`）
  - `series`: 作品シリーズ（タイトル先頭の【】を正規化したもの。タグなしは `null`）
  - `seriesParent`: 親シリーズ（作品シリーズの末尾の数字・漢数字を外した幹＋別名寄せ）
  - `maker` / `project`: メーカー／企画（辞書に該当なしは `null`）

### 対象と Shorts の扱い（v1 の割り切り）

- 対象は配信アーカイブ＋通常動画。配信中・配信予定のものは除外します。
- **Shorts は「長さ60秒以下の動画を Shorts とみなして除外」という簡易判定です。** API で Shorts を厳密に判別できないための割り切りで、60秒以下の通常動画も除外され、60秒超の Shorts は含まれ得ます。

### レア度

基本レア度は再生数の順位（パーセンタイル）で付けます。再生数上位から:

| LR | UR | SSR | SR | R | N |
| --- | --- | --- | --- | --- | --- |
| 0.5% | 1.5% | 6% | 12% | 30% | 残り |

次の条件に当てはまると1つにつき +1 ランク（上限 LR）:

- `uta`: タイトルに「歌ってみた」を含む
- `guest`: タイトルに「ゲスト」「コラボ」「凸」を含む、またはタイトル内の【】に「・」区切りで子兎白にぃと（蒼ヰにと）と他の名前が並ぶ
- `zensei`: タイトルに「蒼ヰにと」（前世名義）を含む

計算は `tools/classify.py`（`RARITY_TIERS` ほか）にあります。

### シリーズ・メーカー・企画

- 作品シリーズ: タイトル先頭の【】の中身を NFKC・#／＃除去・空白除去・英字小文字化で正規化。先頭の企画接頭辞（「1.4万人目指して!」「1.4万人めざして!」）は外してから判定。
- 別名寄せ: まぜクラ（Minecraft とは別扱い）、ELDEN RING、Minecraft、Apex Legends、歌枠、雑談。
- 親シリーズ: 作品シリーズの末尾の数字・漢数字を外した幹。別名寄せ: 深夜廻→夜廻、biohazard／バイオハザード系→バイオハザード、龍が如く系→龍が如く。
- メーカー: 夜廻→日本一ソフトウェア、怪異症候群→墓場文庫。企画: まぜクラ、TGS（tgsgta／tgsrust）、1.4万人目指して!（シリーズがまぜクラの場合は「まぜクラ」を優先）。
- 辞書は `tools/classify.py` の先頭にあり、増やせます。

### 図鑑（SPEC-017）

全カードを最初から表示するカタログです（所持・未所持の区別や伏せ表示はありません）。親シリーズ→作品シリーズの順にまとめ、レア度順・再生数順に並べます。メーカー／企画で絞り込めます。サムネイル・「YouTube」リンクから動画へ飛べます。

過去のおすすめに選ばれた動画のカードには「おすすめ」印と紹介日を表示します。レア度は表示上の分類としてのみ使います（抽選はありません）。

## 今日のおすすめ（`data/recommendations.json`）

配列。各要素は次の形です。サイトは読むだけで、追記は運用ジョブが行います。

```json
[
  {
    "date": "2026-12-01",
    "videoId": "XXXXXXXXXXX",
    "title": "動画タイトル",
    "reason": "紹介文",
    "highlight": "見どころ（例: 1:23:45〜 ボス戦）。無ければ空文字"
  }
]
```

- `date` は日本時間の `YYYY-MM-DD`。`videoId` は `data/videos.json` の `id`。
- 「過去のおすすめ」タブに、今日（JST）以前の全件を新しい順（当日分が先頭、「今日のおすすめ」印付き）で並べます。各エントリにサムネイル（`data/videos.json` から。無ければ YouTube の既定サムネイル）・タイトル・日付・reason・highlight と YouTube へのリンクを出します。ファイルが空・壊れている場合は空表示になります。
- 未来の日付の要素は表示しません。

## 文字起こし（`data/transcripts.json`、SPEC-014／SPEC-015）

**SPEC-017 でティザー演出を撤去したため、サイトはこのファイルを読みません。** 以下はデータ形式の記録として残しています（データ自体と日次手順での生成は当面そのまま）。

v2 形式（SPEC-015、推奨）：内容を読んで作った要約と紹介ラインを置きます（初期状態は `{}`）。

```json
{ "<videoId>": { "summary": "要約", "lines": [ { "t": 秒, "text": "紹介ライン" }, ... ] } }
```

- `lines` をティザーのセリフ候補として使います（選び方は下記のとおり）。`summary` は現時点では表示せず、データとして保持するだけです。
- 旧形式 `{ "<videoId>": [ { "t": 開始秒, "text": "行テキスト" }, ... ] }` もそのまま読めます（互換）。
- 値がオブジェクトでも配列でもない、`lines` が配列でない等の場合は、その動画はタイトル3分割にフォールバックします（エラーで止まりません）。

- （SPEC-017 以前）「今日のおすすめ」の神引き演出のティザーのセリフ×3に使っていました。
- 候補は 5〜30 文字の行。動画の長さ（`durationSec`、無ければ最後の行の時刻）を前半・中盤・後半に分け、各区間から1行ずつランダムに選びます。空の区間は残りの候補から、それでも3行に満たない分はタイトル3分割から補います。
- ファイルが無い・読めない・対象動画のキーが無い・候補が0行の場合は、従来どおりタイトル3分割のセリフになります。
