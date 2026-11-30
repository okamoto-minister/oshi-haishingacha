#!/usr/bin/env python3
"""子兎白にぃと（@KotoshiroNiito）の配信アーカイブ＋通常動画を取得し data/videos.json を生成する。

- YouTube Data API v3 を使うのはこのスクリプト（データ生成時）だけ。
- API キーは環境変数 YOUTUBE_API_KEY からのみ読む。ファイルには書かない。
- Shorts は「長さ60秒以下」を Shorts とみなして除外する（v1 の割り切り）。
- レア度は再生数の順位（パーセンタイル）で付ける。

標準ライブラリのみで動く。
使い方: YOUTUBE_API_KEY=... python3 tools/fetch_videos.py [--out data/videos.json]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API_BASE = "https://www.googleapis.com/youtube/v3"
CHANNEL_HANDLE = "@KotoshiroNiito"
SHORTS_MAX_SEC = 60

# 再生数上位からの出現枠（割合）。上から順に適用し、残りは N。
# 実データを見て調整する場合はここだけ変えればよい。
RARITY_TIERS = [
    ("LR", 0.005),
    ("UR", 0.015),
    ("SSR", 0.06),
    ("SR", 0.12),
    ("R", 0.30),
]
RARITY_REST = "N"


def api_get(path: str, params: dict, api_key: str) -> dict:
    query = urllib.parse.urlencode({**params, "key": api_key})
    req = urllib.request.Request(f"{API_BASE}/{path}?{query}")
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)


def parse_duration(iso: str) -> int:
    """ISO 8601 の PT#H#M#S（P#D を含む場合も）を秒に変換する。"""
    m = re.fullmatch(
        r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", iso or ""
    )
    if not m:
        return 0
    d, h, mi, s = (int(x) if x else 0 for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


def best_thumbnail(thumbs: dict) -> str:
    for key in ("maxres", "standard", "high", "medium", "default"):
        if key in thumbs and thumbs[key].get("url"):
            return thumbs[key]["url"]
    return ""


def assign_rarity(videos: list[dict]) -> None:
    """再生数の多い順に並べ、順位の上位パーセンタイルからレア度を付ける。"""
    ordered = sorted(videos, key=lambda v: v["viewCount"], reverse=True)
    n = len(ordered)
    for i, v in enumerate(ordered):
        pct = i / n  # 0 が最上位
        cum = 0.0
        v["rarity"] = RARITY_REST
        for name, share in RARITY_TIERS:
            cum += share
            if pct < cum:
                v["rarity"] = name
                break


def fetch(api_key: str) -> dict:
    ch = api_get(
        "channels",
        {"part": "snippet,contentDetails", "forHandle": CHANNEL_HANDLE},
        api_key,
    )
    if not ch.get("items"):
        raise SystemExit(f"channel not found: {CHANNEL_HANDLE}")
    channel = ch["items"][0]
    uploads = channel["contentDetails"]["relatedPlaylists"]["uploads"]

    video_ids: list[str] = []
    page_token = None
    while True:
        params = {"part": "contentDetails", "playlistId": uploads, "maxResults": 50}
        if page_token:
            params["pageToken"] = page_token
        pl = api_get("playlistItems", params, api_key)
        video_ids += [it["contentDetails"]["videoId"] for it in pl.get("items", [])]
        page_token = pl.get("nextPageToken")
        if not page_token:
            break

    videos: list[dict] = []
    for start in range(0, len(video_ids), 50):
        batch = video_ids[start : start + 50]
        res = api_get(
            "videos",
            {
                "part": "snippet,contentDetails,statistics,liveStreamingDetails",
                "id": ",".join(batch),
                "maxResults": 50,
            },
            api_key,
        )
        for it in res.get("items", []):
            snip = it["snippet"]
            # 配信中・配信予定はアーカイブではないので除外
            if snip.get("liveBroadcastContent", "none") != "none":
                continue
            duration = parse_duration(it["contentDetails"].get("duration", ""))
            if duration <= SHORTS_MAX_SEC:
                continue  # Shorts とみなして除外（v1 の割り切り）
            videos.append(
                {
                    "id": it["id"],
                    "title": snip.get("title", ""),
                    "url": f"https://www.youtube.com/watch?v={it['id']}",
                    "thumbnail": best_thumbnail(snip.get("thumbnails", {})),
                    "publishedAt": snip.get("publishedAt", ""),
                    "viewCount": int(it.get("statistics", {}).get("viewCount", 0)),
                    "durationSec": duration,
                    "isLive": "liveStreamingDetails" in it,
                    "rarity": RARITY_REST,
                }
            )

    if videos:
        assign_rarity(videos)
    videos.sort(key=lambda v: v["publishedAt"], reverse=True)

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "channel": {
            "id": channel["id"],
            "handle": CHANNEL_HANDLE,
            "title": channel["snippet"].get("title", ""),
        },
        "videos": videos,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="data/videos.json")
    args = ap.parse_args()

    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        print("YOUTUBE_API_KEY が未設定です（GitHub Secrets / 環境変数で渡してください）", file=sys.stderr)
        return 1

    data = fetch(api_key)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"wrote {len(data['videos'])} videos to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
