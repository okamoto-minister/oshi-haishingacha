# 子兎白にぃと配信ガチャ

VTuber「子兎白にぃと」（YouTube [@KotoshiroNiito](https://www.youtube.com/@KotoshiroNiito)）の配信アーカイブ・動画をカード化して引けるガチャです。非公式のファン制作物です。

- サイト: https://okamoto-minister.github.io/oshi-haishingacha/
- ビルド不要の静的サイト（素の HTML/CSS/JS）。GitHub Pages で main ブランチのルートから公開。
- 実行時に API キーは使いません。画面は `data/videos.json` を読むだけです。
- 引いたカード・所持状況はブラウザの localStorage にのみ保存します（サーバー送信なし）。

## 構成

| パス | 内容 |
| --- | --- |
| `index.html` / `style.css` / `app.js` | ガチャ画面（1回引く・10連・図鑑） |
| `data/videos.json` | カードデータ（事前生成した静的JSON） |
| `tools/fetch_videos.py` | データ生成スクリプト（YouTube Data API v3、標準ライブラリのみ） |
| `.github/workflows/fetch-data.yml` | データ更新ワークフロー（手動実行） |

## データ更新の手順

1. リポの Settings → Secrets and variables → Actions に `YOUTUBE_API_KEY` を登録する（キーはファイルに書かない）。
2. Actions タブで `fetch-data` を手動実行（Run workflow）する。
3. `data/videos.json` に差分があれば自動でコミットされ、Pages に反映される。

ローカルで試す場合: `YOUTUBE_API_KEY=... python3 tools/fetch_videos.py --out data/videos.json`

初回構築時点の `data/videos.json` はスキーマ確認用のサンプル（3件）です。Actions の初回実行で実データに置き換わります。

## データ仕様（`data/videos.json`）

- `generatedAt`: 生成日時（ISO 8601）
- `channel`: `{ id, handle, title }`
- `videos[]`: `{ id, title, url, thumbnail, publishedAt, viewCount, durationSec, isLive, rarity }`

### 対象と Shorts の扱い（v1 の割り切り）

- 対象は配信アーカイブ＋通常動画。配信中・配信予定のものは除外します。
- **Shorts は「長さ60秒以下の動画を Shorts とみなして除外」という簡易判定です。** API で Shorts を厳密に判別できないための割り切りで、60秒以下の通常動画も除外され、60秒超の Shorts は含まれ得ます。

### レア度

再生数の順位（パーセンタイル）で付けます。再生数上位から:

| LR | UR | SSR | SR | R | N |
| --- | --- | --- | --- | --- | --- |
| 0.5% | 1.5% | 6% | 12% | 30% | 残り |

計算は生成スクリプト側（`tools/fetch_videos.py` の `RARITY_TIERS`）にあります。実データを見て調整する場合はそこを変えます。

### 抽選

出現率（上表と同じ値）でレア度を決め、そのレア度のカードから均等に1枚選びます。データ中に1枚も無いレア度は抽選対象から外し、残りの出現率で按分します（サンプルデータのように枚数が少ない場合のため）。
