#!/usr/bin/env python3
"""動画タイトルからレア度ボーナス・シリーズ・メーカー／企画を付ける（SPEC-003 A1〜A3）。

fetch_videos.py から呼ばれる。API は使わないので、既存の data/videos.json に対して
単独で再計算することもできる:

    python3 tools/classify.py --in data/videos.json --out data/videos.json

標準ライブラリのみで動く。辞書（別名・メーカー・企画）はこのファイルの先頭で増やせる。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter

# ---- レア度 -----------------------------------------------------------------

# 再生数上位からの出現枠（割合）。上から順に適用し、残りは N。
RARITY_TIERS = [
    ("LR", 0.005),
    ("UR", 0.015),
    ("SSR", 0.06),
    ("SR", 0.12),
    ("R", 0.30),
]
RARITY_REST = "N"
# 低い順。ボーナスはこの並びで +1 ずつ上げ、LR で頭打ち。
RARITY_ASC = ["N", "R", "SR", "SSR", "UR", "LR"]

SELF_NAMES = ("子兎白にぃと", "蒼ヰにと")
ZENSEI_NAME = "蒼ヰにと"
GUEST_WORDS = ("ゲスト", "コラボ", "凸")
UTA_WORD = "歌ってみた"

# ---- シリーズ ---------------------------------------------------------------

# タグ先頭の企画接頭辞（NFKC 後で比較）。シリーズ判定の前に取り除き、project に回す。
PROJECT_PREFIXES = {
    "1.4万人目指して!": "1.4万人目指して!",
    "1.4万人めざして!": "1.4万人目指して!",  # 表記ゆれ（実データに両方ある）
}

# 作品シリーズの別名寄せ。正規化後のキーに対し、上から順に最初に当たったものを使う。
# まぜクラは Minecraft に寄せず独立させるため、Minecraft より先に判定する。
SERIES_ALIASES = [
    (lambda k: "まぜクラ" in k, "まぜクラ"),
    (lambda k: "eldenring" in k or "エルデンリング" in k, "ELDEN RING"),
    (lambda k: "minecraft" in k or "マイクラ" in k, "Minecraft"),
    (lambda k: "apex" in k, "Apex Legends"),
    (lambda k: "歌枠" in k, "歌枠"),
    (lambda k: "雑談" in k, "雑談"),
]

# 親シリーズの別名寄せ（末尾の数字を外した後に適用）。
PARENT_ALIASES = [
    (lambda k: k == "深夜廻", "夜廻"),
    (lambda k: "biohazard" in k or "バイオハザード" in k, "バイオハザード"),
    (lambda k: "龍が如く" in k, "龍が如く"),
]

# 末尾の数字・漢数字（親シリーズの幹を取るため）
TRAILING_NUM = re.compile(r"[0-9０-９一二三四五六七八九十百千〇零]+$")

# ---- メーカー／企画 -----------------------------------------------------------

MAKER_BY_PARENT = {
    "夜廻": "日本一ソフトウェア",
    "怪異症候群": "墓場文庫",
}
PROJECT_BY_SERIES = {
    "まぜクラ": "まぜクラ",
    "tgsgta": "TGS",
    "tgsrust": "TGS",
}


def nfkc(s: str) -> str:
    return unicodedata.normalize("NFKC", s or "")


def brackets(title: str) -> list[str]:
    return re.findall(r"【([^】]*)】", nfkc(title))


def first_tag(title: str) -> str | None:
    """タイトル先頭の【】の中身（NFKC 済み）。先頭が【でなければ None。"""
    t = nfkc(title).lstrip()
    m = re.match(r"【([^】]*)】", t)
    return m.group(1) if m else None


def split_prefix(tag: str) -> tuple[str, str | None]:
    """タグ先頭の企画接頭辞を外す。(残り, 企画名 or None)"""
    stripped = tag.lstrip()
    for prefix, project in PROJECT_PREFIXES.items():
        if stripped.startswith(prefix):
            return stripped[len(prefix):], project
    return tag, None


def series_key(tag: str) -> str:
    """NFKC・#／＃除去・空白除去・英字小文字化。"""
    k = nfkc(tag).replace("#", "")
    k = re.sub(r"\s+", "", k)
    return k.lower()


def alias(key: str, table) -> str:
    for match, name in table:
        if match(key):
            return name
    return key


def parent_of(series: str) -> str:
    stem = TRAILING_NUM.sub("", series) or series
    return alias(stem, PARENT_ALIASES)


def label_of(tag: str) -> str:
    """表示用ラベル（NFKC・#除去・空白詰め）。"""
    s = nfkc(tag).replace("#", "")
    s = re.sub(r"\s+", " ", s).strip()
    return s.strip("/ ").strip()


def bonus_of(title: str) -> list[str]:
    t = nfkc(title)
    keys = []
    if UTA_WORD in t:
        keys.append("uta")
    guest = any(w in t for w in GUEST_WORDS)
    if not guest:
        for b in brackets(t):
            names = [n.replace("#", "").strip() for n in b.split("/")[0].split("・")]
            names = [n for n in names if n]
            if len(names) < 2:
                continue
            has_self = any(s in n for n in names for s in SELF_NAMES)
            has_other = any(not any(s in n for s in SELF_NAMES) for n in names)
            if has_self and has_other:
                guest = True
                break
    if guest:
        keys.append("guest")
    if ZENSEI_NAME in t:
        keys.append("zensei")
    return keys


def assign_rarity(videos: list[dict]) -> None:
    """再生数の多い順に並べ、順位の上位パーセンタイルから基本レア度を付け、ボーナスで上げる。"""
    ordered = sorted(videos, key=lambda v: v.get("viewCount", 0), reverse=True)
    n = len(ordered)
    for i, v in enumerate(ordered):
        pct = i / n  # 0 が最上位
        cum = 0.0
        base = RARITY_REST
        for name, share in RARITY_TIERS:
            cum += share
            if pct < cum:
                base = name
                break
        bonus = bonus_of(v.get("title", ""))
        idx = min(RARITY_ASC.index(base) + len(bonus), len(RARITY_ASC) - 1)
        v["baseRarity"] = base
        v["bonus"] = bonus
        v["rarity"] = RARITY_ASC[idx]


def assign_series(videos: list[dict]) -> dict:
    """series / seriesParent / maker / project を付け、表示用ラベル辞書を返す。"""
    label_votes: dict[str, Counter] = {}
    for v in videos:
        tag = first_tag(v.get("title", ""))
        project = None
        series = None
        if tag is not None:
            rest, project = split_prefix(tag)
            key = series_key(rest)
            if key:
                series = alias(key, SERIES_ALIASES)
                if series == key:
                    label_votes.setdefault(series, Counter())[label_of(rest)] += 1
        parent = parent_of(series) if series else None
        project = PROJECT_BY_SERIES.get(series) or project
        v["series"] = series
        v["seriesParent"] = parent
        v["maker"] = MAKER_BY_PARENT.get(parent) if parent else None
        v["project"] = project

    labels = {k: c.most_common(1)[0][0] for k, c in label_votes.items()}
    # 別名で寄せた名前・親シリーズは名前そのものをラベルにする
    for v in videos:
        for k in (v["series"], v["seriesParent"]):
            if k and k not in labels:
                labels[k] = k
    # 親が作品から数字を外しただけのものは、作品ラベルの末尾数字を外して使う
    for v in videos:
        s, p = v["series"], v["seriesParent"]
        if s and p and p != s and labels.get(p) == p and s in label_votes:
            stem = TRAILING_NUM.sub("", labels[s]).rstrip(" /")
            if stem and series_key(stem) == p:
                labels[p] = stem
    return dict(sorted(labels.items()))


def classify(data: dict) -> dict:
    videos = data.get("videos", [])
    if videos:
        assign_rarity(videos)
        data["seriesLabels"] = assign_series(videos)
    return data


def summary(data: dict) -> str:
    videos = data.get("videos", [])
    lines = [f"件数: {len(videos)}"]
    rc = Counter(v["rarity"] for v in videos)
    bc = Counter(v["baseRarity"] for v in videos)
    lines.append("レア度（最終）: " + " / ".join(f"{r} {rc[r]}" for r in reversed(RARITY_ASC)))
    lines.append("レア度（基本）: " + " / ".join(f"{r} {bc[r]}" for r in reversed(RARITY_ASC)))
    bon = Counter(b for v in videos for b in v["bonus"])
    lines.append("ボーナス: " + " / ".join(f"{k} {bon[k]}" for k in ("uta", "guest", "zensei")))
    lines.append(f"ボーナス付きカード: {sum(1 for v in videos if v['bonus'])}")
    labels = data.get("seriesLabels", {})
    sc = Counter(v["series"] for v in videos if v["series"])
    pc = Counter(v["seriesParent"] for v in videos if v["seriesParent"])
    lines.append(f"作品シリーズ数: {len(sc)} / 親シリーズ数: {len(pc)} / タグなし: {sum(1 for v in videos if not v['series'])}")
    lines.append("作品シリーズ上位: " + "、".join(f"{labels.get(k, k)} {n}" for k, n in sc.most_common(10)))
    lines.append("親シリーズ上位: " + "、".join(f"{labels.get(k, k)} {n}" for k, n in pc.most_common(10)))
    mc = Counter(v["maker"] for v in videos if v["maker"])
    pj = Counter(v["project"] for v in videos if v["project"])
    lines.append("maker: " + "、".join(f"{k} {n}" for k, n in mc.most_common()))
    lines.append("project: " + "、".join(f"{k} {n}" for k, n in pj.most_common()))
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--in", dest="src", default="data/videos.json")
    ap.add_argument("--out", default=None, help="省略時は集計のみ表示")
    args = ap.parse_args()
    with open(args.src, encoding="utf-8") as f:
        data = classify(json.load(f))
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
    print(summary(data))
    return 0


if __name__ == "__main__":
    sys.exit(main())
