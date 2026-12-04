// 子兎白にぃと配信ガチャ（ビルド不要の素の JS）
// データは data/videos.json・data/recommendations.json・data/transcripts.json を読むだけ。
// 所持記録は localStorage に保存し、サーバー送信はしない。
(function () {
  "use strict";

  // レア度ごとの出現率（%）。レア度を決めてから、そのレア度の中から1件を均等に選ぶ。
  var RATES = [
    { rarity: "LR", rate: 0.5 },
    { rarity: "UR", rate: 1.5 },
    { rarity: "SSR", rate: 6 },
    { rarity: "SR", rate: 12 },
    { rarity: "R", rate: 30 },
    { rarity: "N", rate: 50 }
  ];
  var ORDER = RATES.map(function (r) { return r.rarity; });
  var BONUS_LABEL = { uta: "歌ってみた", guest: "ゲスト・コラボ", zensei: "前世名義" };
  var STORAGE_KEY = "oshi-haishingacha:owned:v1";

  var videos = [];
  var byId = {};
  var byRarity = {};
  var labels = {};
  // SPEC-014/015: { videoId: { summary: 要約, lines: [ { t: 秒, text: 紹介ライン } ] } }（v2）
  // または旧形式 { videoId: [ { t: 開始秒, text: 行 } ] }。無い・読めない場合は空のまま
  var transcripts = {};
  var owned = loadOwned();

  function $(id) { return document.getElementById(id); }

  function loadOwned() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === "object" ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function saveOwned() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(owned)); } catch (e) { /* 保存不可でも動作は続ける */ }
  }

  function label(key) { return key ? (labels[key] || key) : ""; }
  function fmtNum(n) { return Number(n || 0).toLocaleString("ja-JP"); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function thumbOf(v, id) {
    if (v && v.thumbnail) return v.thumbnail;
    return id ? "https://i.ytimg.com/vi/" + encodeURIComponent(id) + "/hqdefault.jpg" : "assets/sample-thumb.svg";
  }
  function watchUrl(id) { return "https://www.youtube.com/watch?v=" + encodeURIComponent(id); }

  // ---- ガチャ ----------------------------------------------------------------

  // データに存在しないレア度は抽選対象から外し、残りの出現率で按分する。
  function drawOne() {
    var pool = RATES.filter(function (r) { return (byRarity[r.rarity] || []).length > 0; });
    var total = pool.reduce(function (s, r) { return s + r.rate; }, 0);
    var x = Math.random() * total;
    var chosen = pool[pool.length - 1];
    for (var i = 0; i < pool.length; i++) {
      x -= pool[i].rate;
      if (x < 0) { chosen = pool[i]; break; }
    }
    var list = byRarity[chosen.rarity];
    return list[Math.floor(Math.random() * list.length)];
  }

  function pullOne() {
    if (!videos.length) return;
    var v = drawOne();
    var isNew = !owned[v.id];
    owned[v.id] = (owned[v.id] || 0) + 1;
    saveOwned();
    var box = $("results");
    box.innerHTML = "";
    box.appendChild(cardEl(v, { isNew: isNew, large: true }));
    renderZukan();
  }

  // ---- カード ----------------------------------------------------------------

  function badges(v) {
    var wrap = el("div", "badges");
    if (v.rarity) wrap.appendChild(el("span", "badge r-" + v.rarity, v.rarity));
    if (v.series) wrap.appendChild(el("span", "tag series", label(v.series)));
    if (v.maker) wrap.appendChild(el("span", "tag maker", v.maker));
    if (v.project) wrap.appendChild(el("span", "tag project", v.project));
    return wrap;
  }

  function bonusEl(v) {
    if (!v.bonus || !v.bonus.length) return null;
    var names = v.bonus.map(function (k) { return BONUS_LABEL[k] || k; });
    var p = el("p", "bonus", "レア度UP: " + names.join("・"));
    if (v.baseRarity && v.baseRarity !== v.rarity) p.textContent += "（" + v.baseRarity + "→" + v.rarity + "）";
    return p;
  }

  function cardEl(v, opt) {
    opt = opt || {};
    var card = el("article", "card rc-" + v.rarity + (opt.locked ? " locked" : "") + (opt.large ? " large" : ""));

    var img = el("img");
    img.src = v.thumbnail || "assets/sample-thumb.svg";
    img.alt = "";
    img.loading = "lazy";
    // 所持・未所持を問わずサムネイルから動画へ飛べる（SPEC-005）
    var link = el("a", "thumb");
    link.href = v.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    if (opt.locked) link.setAttribute("aria-label", "YouTubeで見る（未所持）");
    link.appendChild(img);
    if (opt.locked) link.appendChild(el("span", "play", "▶"));
    card.appendChild(link);

    var body = el("div", "body");
    if (opt.locked) {
      var lb = el("div", "badges");
      lb.appendChild(el("span", "badge r-" + v.rarity, v.rarity));
      body.appendChild(lb);
    } else {
      body.appendChild(badges(v));
    }
    if (opt.isNew) body.firstChild.appendChild(el("span", "new", "NEW"));

    body.appendChild(el("p", "title", opt.locked ? "？？？" : v.title));
    if (!opt.locked) {
      var bn = bonusEl(v);
      if (bn) body.appendChild(bn);
    }

    var sub = el("div", "sub");
    if (!opt.locked) {
      sub.appendChild(el("span", null, fmtNum(v.viewCount) + " 回再生"));
      var a = el("a", null, "YouTube");
      a.href = v.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      sub.appendChild(a);
    } else {
      var la = el("a", "yt-link", "▶ YouTubeで見る");
      la.href = v.url;
      la.target = "_blank";
      la.rel = "noopener noreferrer";
      sub.appendChild(la);
    }
    if (opt.count) sub.appendChild(el("span", null, "×" + opt.count));
    body.appendChild(sub);
    card.appendChild(body);
    return card;
  }

  // ---- 図鑑（親シリーズ → 作品シリーズ） ----------------------------------------

  function sortCards(list) {
    return list.slice().sort(function (a, b) {
      var d = ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity);
      return d !== 0 ? d : (b.viewCount || 0) - (a.viewCount || 0);
    });
  }

  function countText(list) {
    var have = list.filter(function (v) { return owned[v.id]; }).length;
    return "所持 " + have + " / 全 " + list.length;
  }

  function currentFilter() {
    var f = $("filter").value;
    var ownedOnly = $("ownedOnly").checked;
    return function (v) {
      if (ownedOnly && !owned[v.id]) return false;
      if (!f) return true;
      var kv = f.split(":");
      return kv[0] === "maker" ? v.maker === kv[1] : v.project === kv[1];
    };
  }

  function cardsBox(list) {
    var box = el("div", "cards");
    sortCards(list).forEach(function (v) {
      var n = owned[v.id] || 0;
      box.appendChild(cardEl(v, { locked: !n, count: n }));
    });
    return box;
  }

  var openGroups = {};

  function renderZukan() {
    var have = videos.filter(function (v) { return owned[v.id]; }).length;
    var pct = videos.length ? Math.floor((have / videos.length) * 1000) / 10 : 0;
    $("progress").textContent = "所持 " + have + " / " + videos.length + " 回分（所持率 " + pct + "%）";

    var keep = currentFilter();
    var parents = {};
    videos.forEach(function (v) {
      var p = v.seriesParent || "";
      var s = v.series || "";
      var g = parents[p] || (parents[p] = { key: p, all: [], series: {} });
      g.all.push(v);
      (g.series[s] = g.series[s] || []).push(v);
    });
    var list = Object.keys(parents).map(function (k) { return parents[k]; });
    list.sort(function (a, b) {
      if (!a.key) return 1;
      if (!b.key) return -1;
      return b.all.length - a.all.length || label(a.key).localeCompare(label(b.key), "ja");
    });

    var box = $("zukan");
    box.innerHTML = "";
    list.forEach(function (g) {
      var shown = g.all.filter(keep);
      if (!shown.length) return;
      var det = el("details", "group");
      var id = "p:" + g.key;
      det.open = !!openGroups[id];
      var sum = el("summary");
      sum.appendChild(el("span", "gname", g.key ? label(g.key) : "シリーズなし（タグなし）"));
      var mk = g.all[0] && g.all[0].maker;
      if (mk) sum.appendChild(el("span", "tag maker", mk));
      sum.appendChild(el("span", "gcount", countText(g.all)));
      det.appendChild(sum);

      var filled = false;
      function fill() {
        if (filled) return;
        filled = true;
        var keys = Object.keys(g.series);
        if (keys.length === 1) {
          det.appendChild(cardsBox(shown));
          return;
        }
        keys.sort(function (a, b) { return label(a).localeCompare(label(b), "ja", { numeric: true }); });
        keys.forEach(function (s) {
          var items = g.series[s].filter(keep);
          if (!items.length) return;
          var sub = el("div", "subgroup");
          var h = el("h4");
          h.appendChild(el("span", "gname", s ? label(s) : "（タグなし）"));
          h.appendChild(el("span", "gcount", countText(g.series[s])));
          sub.appendChild(h);
          sub.appendChild(cardsBox(items));
          det.appendChild(sub);
        });
      }
      if (det.open) fill();
      det.addEventListener("toggle", function () {
        openGroups[id] = det.open;
        if (det.open) fill();
      });
      box.appendChild(det);
    });
    if (!box.children.length) box.appendChild(el("p", "empty", "該当するカードがありません"));
  }

  function setupFilter() {
    var sel = $("filter");
    var makers = {}, projects = {};
    videos.forEach(function (v) {
      if (v.maker) makers[v.maker] = (makers[v.maker] || 0) + 1;
      if (v.project) projects[v.project] = (projects[v.project] || 0) + 1;
    });
    function addGroup(name, prefix, obj) {
      var keys = Object.keys(obj);
      if (!keys.length) return;
      var og = document.createElement("optgroup");
      og.label = name;
      keys.forEach(function (k) {
        var o = document.createElement("option");
        o.value = prefix + ":" + k;
        o.textContent = k + "（" + obj[k] + "）";
        og.appendChild(o);
      });
      sel.appendChild(og);
    }
    addGroup("メーカー", "maker", makers);
    addGroup("企画", "project", projects);
    sel.addEventListener("change", renderZukan);
    $("ownedOnly").addEventListener("change", renderZukan);
  }

  // ---- 今日のおすすめ -----------------------------------------------------------

  function todayJst() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }

  function validRecs(raw) {
    if (!Array.isArray(raw)) return [];
    var today = todayJst();
    return raw.filter(function (r) {
      return r && typeof r.date === "string" && typeof r.videoId === "string" && r.videoId && r.date <= today;
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }

  // 今日のおすすめはページを開くたびに1回引ける専用ガチャ（SPEC-006/007）。毎回その日の最新おすすめが出る。
  // 演出はレア度によらず常に最大級の「神引き」。旧版の引き済み記録（localStorage）は参照しない。
  // SPEC-009: 神引きの前に「サムネイルの一部を超拡大＋タイトルのセリフ」のティザーを3回挟む。
  // SPEC-010: セリフが読めるようティザー1回を約1秒に延ばし、全体を約5.9秒（1.0秒×3＋0.3秒＋2.6秒）にする。
  // SPEC-011: ティザー1回を約1.4秒に延ばす（セリフ・パンも連動）。全体は約7.1秒（1.4秒×3＋0.3秒＋2.6秒）。
  //           タイポは種別で「神配信」「神動画」を出し分ける。
  // SPEC-012: ティザー1回を約2.8秒に（×3で約8.4秒。セリフ・パンも連動）。全体は約11.3秒（2.8秒×3＋0.3秒＋2.6秒）。
  //           キラキラは静的グリントをやめ、光の点が曲線をゆっくりなぞり、通った跡に星が残って遅れて消える「軌跡型」にする。
  var TEASE_MS = 2800;  // ティザー1回の長さ（×3回）
  var FULL_LEAD_MS = 300; // サムネイル全体を見せてから光の演出が始まるまでの間
  var GOD_MS = 2600;    // 神引き本体（SPEC-008 の長さのまま）

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // タイトルをセリフ用に最大3つへ分ける（SPEC-009）。
  // 区切りの優先順: タグ（【】などの括弧）→ 読点・句点・感嘆符など → スペース → 文字数で3等分。
  // 区切りで3つ以上に分かれたら、文字数がなるべく均等になるよう隣同士をまとめて3つにする。
  // 中身の無い断片（記号だけ等）は捨てるので、結果は2つ以下になることもある。
  var SPLIT_LEVELS = [
    /[【】\[\]「」『』〈〉《》（）()]/,
    /[、。，,．！!？?・／\/～〜]/,
    /\s/
  ];
  function cleanLine(t) {
    return t.replace(/[【】\[\]「」『』〈〉《》]/g, " ").replace(/\s+/g, " ").trim();
  }
  function meaningful(t) { return /[\p{L}\p{N}]/u.test(t); }
  function splitTitle(title) {
    var text = String(title || "");
    var spans = [[0, text.length]];
    for (var lv = 0; lv < SPLIT_LEVELS.length && spans.length < 3; lv++) {
      var re = SPLIT_LEVELS[lv], next = [];
      spans.forEach(function (sp) {
        var s = sp[0];
        for (var i = sp[0]; i < sp[1]; i++) {
          if (re.test(text.charAt(i))) {
            // 区切り文字は直前の断片に付ける（「！」「、」などが行頭に来ないように）
            if (i + 1 > s) next.push([s, i + 1]);
            s = i + 1;
          }
        }
        if (s < sp[1]) next.push([s, sp[1]]);
      });
      spans = next.filter(function (sp) { return meaningful(cleanLine(text.slice(sp[0], sp[1]))); });
      if (!spans.length) spans = [[0, text.length]];
    }
    var parts;
    if (spans.length >= 3) {
      parts = groupSpans(text, spans);
    } else {
      // 区切りで3つに分けられない場合は文字数で概ね3等分する
      var chars = Array.from(cleanLine(text));
      var n = Math.max(1, Math.min(3, Math.floor(chars.length / 2)));
      parts = [];
      for (var k = 0; k < n; k++) {
        parts.push(chars.slice(Math.round(chars.length * k / n), Math.round(chars.length * (k + 1) / n)).join(""));
      }
    }
    return parts.map(cleanLine).filter(meaningful).slice(0, 3);
  }
  // SPEC-014: おすすめのティザーのセリフ×3 を文字起こしから選ぶ。
  // 候補は 5〜30 文字の行。動画を時間で前半・中盤・後半に分け、各区間から1行ずつ（区間内はランダム）選ぶ。
  // 空の区間があれば残りの候補から補い、それでも3行に満たない分はタイトル分割で補う。
  // 文字起こしが無い・形式が不正な動画は従来どおりタイトル3分割だけを使う。
  var LINE_MIN = 5, LINE_MAX = 30;
  function teaserLines(videoId, title, durationSec) {
    var titleLines = splitTitle(title);
    var raw = transcripts && Object.prototype.hasOwnProperty.call(transcripts, videoId) ? transcripts[videoId] : null;
    // SPEC-015: v2 形式（{ summary, lines }）なら lines を使う。summary は今は表示せず保持のみ。
    // 旧形式（配列）はそのまま使う。どちらでもなければタイトル分割にフォールバック。
    if (raw && typeof raw === "object" && !Array.isArray(raw)) raw = raw.lines;
    if (!Array.isArray(raw)) return titleLines;
    var seen = {}, cands = [];
    raw.forEach(function (row) {
      if (!row || typeof row.text !== "string") return;
      var t = Number(row.t);
      if (!isFinite(t) || t < 0) return;
      var text = row.text.replace(/\s+/g, " ").trim();
      var n = Array.from(text).length;
      if (n < LINE_MIN || n > LINE_MAX || !meaningful(text) || seen[text]) return;
      seen[text] = true;
      cands.push({ t: t, text: text });
    });
    if (!cands.length) return titleLines;
    cands.sort(function (a, b) { return a.t - b.t; });
    var end = Number(durationSec) > 0 ? Number(durationSec) : 0;
    end = Math.max(end, cands[cands.length - 1].t + 1);
    var picked = [], used = [];
    for (var k = 0; k < 3; k++) {
      var lo = end * k / 3, hi = end * (k + 1) / 3;
      var pool = [];
      cands.forEach(function (c, i) { if (c.t >= lo && (c.t < hi || k === 2)) pool.push(i); });
      if (pool.length) {
        var idx = pool[Math.floor(Math.random() * pool.length)];
        used[idx] = true;
        picked.push(cands[idx]);
      }
    }
    // 空の区間があった分は、まだ使っていない候補からランダムに補う
    var rest = [];
    cands.forEach(function (c, i) { if (!used[i]) rest.push(c); });
    while (picked.length < 3 && rest.length) {
      picked.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    }
    picked.sort(function (a, b) { return a.t - b.t; });
    var lines = picked.map(function (c) { return c.text; });
    // 候補が3行未満なら、足りない分をタイトル分割の先頭から補う（同じ文言は重ねない）
    for (var j = 0; j < titleLines.length && lines.length < 3; j++) {
      if (lines.indexOf(titleLines[j]) < 0) lines.push(titleLines[j]);
    }
    return lines;
  }

  // 断片を順番どおりに3グループへまとめる。最長グループの文字数が最小になる切れ目を選ぶ。
  function groupSpans(text, spans) {
    function len(a, b) { return cleanLine(text.slice(spans[a][0], spans[b - 1][1])).length; }
    var n = spans.length, best = null;
    for (var i = 1; i < n - 1; i++) {
      for (var j = i + 1; j < n; j++) {
        var m = Math.max(len(0, i), len(i, j), len(j, n));
        if (!best || m < best.m) best = { m: m, i: i, j: j };
      }
    }
    return [[0, best.i], [best.i, best.j], [best.j, n]].map(function (g) {
      return text.slice(spans[g[0]][0], spans[g[1] - 1][1]);
    });
  }

  // 画面全体を使う神引き演出（SPEC-008 でモダン化、SPEC-009 でティザー追加）。終わったら done を呼ぶ。
  // 構成: [ティザー×3] サムネイルの一部を超拡大してゆっくりパン＋中央にタイトルのセリフ（拡大位置は 左上→中央→右下 の固定パターン）
  //       → [全体表示] サムネイル全体を見せる
  //       → [神引き] 中心の光がタメて収束 → ブルーム（白〜金）と衝撃リング → 物理パーティクル
  //       → 細身・字間広めの「神配信」/「神動画」（SPEC-011） → フェードアウトしてカードが静かに決まる。色は白・金＋差し色（ラベンダー）のみ。
  // opts.thumb が無い場合はティザーと全体表示を省き、SPEC-008 の演出だけを行う。どの時点でもタップでスキップできる。
  function godPull(done, opts) {
    opts = opts || {};
    if (reducedMotion()) { done(); return; }
    var ov = el("div", "god-overlay");
    ov.setAttribute("aria-hidden", "true");
    ov.appendChild(el("div", "god-veil"));
    document.body.appendChild(ov);

    var finished = false, timers = [], stoppers = [];
    function stopParticles() { stoppers.forEach(function (f) { f(); }); }
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function finish() {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      ov.classList.add("out");
      setTimeout(function () { stopParticles(); if (ov.parentNode) ov.parentNode.removeChild(ov); }, 450);
      done();
    }
    ov.addEventListener("click", finish);

    var godAt = 0;
    if (opts.thumb) {
      var lines = opts.lines || splitTitle(opts.title);
      for (var i = 0; i < 3; i++) {
        (function (i) {
          later(function () {
            tease(ov, opts.thumb, i, lines[i]);
            // ティザー各回に1本、画面の上下寄りをゆっくりなぞる軌跡（中央のセリフは避ける）
            stoppers.push(sparkTrail(ov, [TEASE_PATHS[i]], 250, TEASE_MS - 700));
          }, i * TEASE_MS);
        })(i);
      }
      later(function () {
        var full = el("div", "god-full");
        var img = el("img");
        img.src = opts.thumb;
        img.alt = "";
        img.onerror = function () { full.style.display = "none"; };
        full.appendChild(img);
        ov.insertBefore(full, ov.children[1] || null);
      }, 3 * TEASE_MS);
      godAt = 3 * TEASE_MS + FULL_LEAD_MS;
    }
    later(function () {
      stoppers.push(godBurst(ov, opts.isLive));
      // 解放時はタイポの上下を囲むように2本の弧を描く
      stoppers.push(sparkTrail(ov, BURST_PATHS, 950, 1450));
    }, godAt);
    later(finish, godAt + GOD_MS);
  }

  // ティザー1回分: 拡大したサムネイル（パンする）と中央のセリフ。前の回の要素は入れ替える。
  function tease(ov, thumb, i, line) {
    var old = ov.querySelectorAll(".god-zoom, .god-line");
    for (var k = 0; k < old.length; k++) ov.removeChild(old[k]);
    var zoom = el("div", "god-zoom z" + i);
    zoom.style.animationDuration = TEASE_MS + "ms";
    var img = el("img");
    img.src = thumb;
    img.alt = "";
    img.onerror = function () { zoom.style.display = "none"; };
    img.style.animationDuration = TEASE_MS + "ms";
    zoom.appendChild(img);
    ov.appendChild(zoom);
    if (line) {
      var t = el("div", "god-line");
      t.appendChild(el("span", null, line));
      t.style.animationDuration = TEASE_MS + "ms";
      ov.appendChild(t);
    }
  }

  // SPEC-008 の神引き本体（光の収束→解放→粒子→タイポ）。粒子の停止関数を返す。
  // isLive が true ならライブ配信アーカイブとして「神配信」、それ以外（判定不能を含む）は「神動画」。
  function godWord(isLive) { return isLive === true ? "神配信" : "神動画"; }
  function godBurst(ov, isLive) {
    var old = ov.querySelectorAll(".god-zoom, .god-line");
    for (var k = 0; k < old.length; k++) ov.removeChild(old[k]);
    ov.appendChild(el("div", "god-rays"));
    var canvas = document.createElement("canvas");
    canvas.className = "god-particles";
    ov.appendChild(canvas);
    ov.appendChild(el("div", "god-converge"));
    ov.appendChild(el("div", "god-core"));
    ov.appendChild(el("div", "god-ring"));
    ov.appendChild(el("div", "god-ring r2"));
    ov.appendChild(el("div", "god-bloom"));
    var title = el("div", "god-title");
    title.appendChild(el("span", "god-kicker", isLive === true ? "GOD STREAM" : "GOD VIDEO"));
    title.appendChild(el("span", "god-text", godWord(isLive)));
    title.appendChild(el("span", "god-sub", "推しは引くもの"));
    ov.appendChild(title);
    return runParticles(canvas, 1050);
  }

  // SPEC-012 キラキラ（軌跡型）: 光の点が曲線（3次ベジェ。弧や緩やかなS字）をゆっくり移動し、
  // 通った跡に小さな4点星が残って、少し留まってからふわっと消える。「指でなぞった軌跡」のイメージ。
  // 色は白・金・ラベンダーのみ。点滅の繰り返しや虹色は使わない。
  // 座標は画面に対する割合（0〜1）。各パスは [始点, 制御点1, 制御点2, 終点]。
  var TEASE_PATHS = [
    [[0.06, 0.30], [0.30, 0.06], [0.62, 0.30], [0.94, 0.12]], // 上寄りを左→右へ緩やかなS字
    [[0.94, 0.74], [0.70, 0.96], [0.32, 0.66], [0.06, 0.88]], // 下寄りを右→左へ緩やかなS字
    [[0.10, 0.20], [0.40, 0.02], [0.70, 0.04], [0.92, 0.30]]  // 上寄りの大きな弧
  ];
  var BURST_PATHS = [
    [[0.10, 0.36], [0.28, 0.10], [0.72, 0.10], [0.90, 0.36]], // タイポの上を弧
    [[0.90, 0.66], [0.72, 0.92], [0.28, 0.92], [0.10, 0.66]]  // タイポの下を逆向きの弧
  ];
  var TRAIL_COLORS = [[255, 250, 240], [255, 214, 140], [255, 214, 140], [200, 170, 255]];
  // paths を delay ミリ秒後から duration ミリ秒かけてなぞる。停止関数を返す。
  function sparkTrail(ov, paths, delay, duration) {
    var canvas = document.createElement("canvas");
    canvas.className = "god-trail";
    ov.appendChild(canvas);
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return function () {};
    // SPEC-016: 全画面 canvas の負荷を下げるため DPR 上限を 1.5 にする
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = window.innerWidth, h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    var unit = Math.max(Math.min(w, h) / 700, 0.6);
    var HOLD = 700, FADE = 1100; // 星が残る時間と、その後ゆっくり消える時間
    var stars = [], emitted = paths.map(function () { return 0; });
    function bez(pts, t) {
      var u = 1 - t;
      return [
        (u * u * u * pts[0][0] + 3 * u * u * t * pts[1][0] + 3 * u * t * t * pts[2][0] + t * t * t * pts[3][0]) * w,
        (u * u * u * pts[0][1] + 3 * u * u * t * pts[1][1] + 3 * u * t * t * pts[2][1] + t * t * t * pts[3][1]) * h
      ];
    }
    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
    function glow(x, y, r, c, a) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba([255, 250, 240], a));
      g.addColorStop(0.3, rgba(c, a * 0.55));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // SPEC-016: 星ごとの影ぼかし（canvas の shadow）をやめ、色ごとに「にじみ＋星形」を一度だけ小さな canvas に描いておき、
    // 毎フレームは drawImage で貼るだけにする（見た目はほぼ同じで描画コストが大きく下がる）。
    var SPR_R = 24, SPR_HALF = SPR_R * 3, sprites = {};
    function sprite(c) {
      var key = c.join(",");
      if (sprites[key]) return sprites[key];
      var sc = document.createElement("canvas");
      sc.width = sc.height = SPR_HALF * 2;
      var g2 = sc.getContext("2d");
      g2.translate(SPR_HALF, SPR_HALF);
      var halo = g2.createRadialGradient(0, 0, 0, 0, 0, SPR_R * 2.6);
      halo.addColorStop(0, rgba(c, 0.55));
      halo.addColorStop(0.35, rgba(c, 0.22));
      halo.addColorStop(1, rgba(c, 0));
      g2.fillStyle = halo;
      g2.beginPath(); g2.arc(0, 0, SPR_R * 2.6, 0, Math.PI * 2); g2.fill();
      g2.fillStyle = rgba(c, 1);
      g2.beginPath();
      for (var k = 0; k < 8; k++) {
        var r = k % 2 === 0 ? SPR_R : SPR_R * 0.16, ang = k * Math.PI / 4;
        g2.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      g2.closePath(); g2.fill();
      sprites[key] = sc;
      return sc;
    }
    function star(x, y, s, rot, c, a) {
      var img = sprite(c), d = SPR_HALF * 2 * (s / SPR_R);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y); ctx.rotate(rot);
      ctx.drawImage(img, -d / 2, -d / 2, d, d);
      ctx.restore();
    }
    var start = performance.now() + delay, raf = 0, stopped = false;
    var end = duration + HOLD + FADE + 400;
    function frame(now) {
      if (stopped) return;
      var t = now - start;
      ctx.clearRect(0, 0, w, h);
      if (t >= 0) {
        var p = Math.min(1, t / duration);
        paths.forEach(function (pts, pi) {
          var e = ease(p);
          // 進んだ分だけ一定間隔で星を置いていく（フレームレートに依存しない）
          var steps = Math.floor(e * 70);
          for (; emitted[pi] < steps; emitted[pi]++) {
            var q = bez(pts, (emitted[pi] + Math.random()) / 70);
            var jitter = 7 * unit;
            stars.push({
              x: q[0] + (Math.random() - 0.5) * jitter, y: q[1] + (Math.random() - 0.5) * jitter,
              s: (2.5 + Math.random() * 4.5) * unit, rot: Math.random() * Math.PI,
              c: TRAIL_COLORS[Math.floor(Math.random() * TRAIL_COLORS.length)],
              born: t, hold: HOLD * (0.6 + Math.random() * 0.8), drift: (0.004 + Math.random() * 0.006) * unit
            });
          }
          if (p < 1) {
            var head = bez(pts, e);
            glow(head[0], head[1], 22 * unit, [255, 214, 140], 0.85);
            star(head[0], head[1], 9 * unit, t * 0.0015, [255, 250, 240], 0.95);
          }
        });
        ctx.globalCompositeOperation = "lighter";
        stars.forEach(function (st) {
          var age = t - st.born;
          var a = age < 160 ? age / 160 : age < st.hold ? 1 : Math.max(0, 1 - (age - st.hold) / FADE);
          if (a <= 0) return;
          var sz = st.s * (age < 160 ? 0.5 + 0.5 * age / 160 : 1 - 0.35 * (1 - a));
          star(st.x, st.y + age * st.drift, sz, st.rot + age * 0.0006, st.c, a * 0.9);
        });
        ctx.globalCompositeOperation = "source-over";
      }
      if (t > end) { stop(); return; }
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      stopped = true; cancelAnimationFrame(raf);
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
    raf = requestAnimationFrame(frame);
    return stop;
  }

  // 重力と空気抵抗のある光の粒。burstAt ミリ秒で中心から弾け、ゆっくり落ちながら消える。
  function runParticles(canvas, burstAt) {
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return function () {};
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = window.innerWidth, h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    var palette = [[255, 255, 255], [255, 226, 160], [255, 200, 110], [214, 180, 255]];
    var weights = [0.3, 0.35, 0.2, 0.15];
    function pick() {
      var r = Math.random(), acc = 0;
      for (var k = 0; k < weights.length; k++) { acc += weights[k]; if (r < acc) return palette[k]; }
      return palette[0];
    }
    var cx = w / 2, cy = h / 2, scale = Math.min(w, h) / 700;
    var parts = [], embers = [];
    for (var i = 0; i < 150; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = (4 + Math.pow(Math.random(), 0.6) * 16) * Math.max(scale, 0.6);
      parts.push({
        x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 3 * scale,
        r: 0.8 + Math.random() * 2.2, life: 0, max: 70 + Math.random() * 70, c: pick()
      });
    }
    // タメの間に中心へ吸い込まれる微かな光
    for (var j = 0; j < 40; j++) {
      var a2 = Math.random() * Math.PI * 2, d = (180 + Math.random() * 260) * Math.max(scale, 0.6);
      embers.push({ a: a2, d: d, d0: d, r: 0.6 + Math.random() * 1.4, delay: Math.random() * 400, c: pick() });
    }
    var start = performance.now(), raf = 0, last = start, stopped = false;
    function dot(x, y, r, c, alpha) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
      g.addColorStop(0, "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + alpha + ")");
      g.addColorStop(0.25, "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (alpha * 0.5) + ")");
      g.addColorStop(1, "rgba(" + c[0] + "," + c[1] + "," + c[2] + ",0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill();
    }
    function frame(now) {
      if (stopped) return;
      var t = now - start;
      var step = Math.min((now - last) / 16.67, 3);
      last = now;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      if (t < burstAt) {
        embers.forEach(function (e) {
          var p = Math.max(0, Math.min(1, (t - 150 - e.delay) / (burstAt - 250 - e.delay)));
          if (p <= 0) return;
          var ease = p * p * p;
          var dd = e.d0 * (1 - ease);
          var x = cx + Math.cos(e.a + ease * 0.8) * dd, y = cy + Math.sin(e.a + ease * 0.8) * dd;
          dot(x, y, e.r, e.c, Math.min(1, p * 2) * 0.8);
        });
      } else {
        var drag = Math.pow(0.955, step), grav = 0.16 * Math.max(scale, 0.6) * step;
        parts.forEach(function (p) {
          if (p.life > p.max) return;
          p.vx *= drag; p.vy = p.vy * drag + grav;
          p.x += p.vx * step; p.y += p.vy * step; p.life += step;
          var k = 1 - p.life / p.max;
          var tw = 0.75 + 0.25 * Math.sin((p.life + p.r * 10) * 0.3);
          dot(p.x, p.y, p.r, p.c, Math.max(0, k * k) * tw);
        });
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function () { stopped = true; cancelAnimationFrame(raf); };
  }

  // videos.json に無い動画でもカードが壊れないよう、おすすめ側の情報で補う。
  function recVideo(r) {
    return byId[r.videoId] || {
      id: r.videoId, title: r.title || r.videoId, url: watchUrl(r.videoId),
      thumbnail: thumbOf(null, r.videoId), rarity: "", viewCount: 0, isLive: false
    };
  }

  function recNote(r, drawn, isLive) {
    var info = el("div", "today-info");
    var d = r.date === todayJst() ? r.date + " のおすすめ" : r.date + " のおすすめ（最新の過去分）";
    info.appendChild(el("p", "date", d));
    if (drawn) {
      info.appendChild(el("p", "drawn", godWord(isLive) + "！"));
      if (r.reason) info.appendChild(el("p", "reason", r.reason));
      if (r.highlight) info.appendChild(el("p", "highlight", "見どころ: " + r.highlight));
      var go = el("a", "watch", "YouTube で見る");
      go.href = watchUrl(r.videoId);
      go.target = "_blank";
      go.rel = "noopener noreferrer";
      info.appendChild(go);
    }
    return info;
  }

  function renderToday(recs) {
    var box = $("today");
    box.innerHTML = "";
    var r = recs[0];
    var btn = el("button", "pull today-pull", "今日のおすすめを引く");
    btn.type = "button";

    var slot = el("div", "today-slot");
    var back = el("div", "card-back");
    back.appendChild(el("span", null, "？"));
    slot.appendChild(back);
    box.appendChild(slot);

    if (!r) {
      var info0 = el("div", "today-info");
      info0.appendChild(el("p", "empty", "準備中"));
      btn.disabled = true;
      info0.appendChild(btn);
      box.appendChild(info0);
      return;
    }

    var info = recNote(r, false);
    info.appendChild(btn);
    box.appendChild(info);

    btn.addEventListener("click", function () {
      btn.disabled = true;
      var isNew = !owned[r.videoId];
      if (byId[r.videoId]) {
        owned[r.videoId] = (owned[r.videoId] || 0) + 1;
        saveOwned();
      }
      renderZukan();
      slot.innerHTML = "";
      var b = el("div", "card-back charging god");
      b.appendChild(el("span", null, "？"));
      slot.appendChild(b);
      var rv = recVideo(r);
      godPull(function () {
        slot.innerHTML = "";
        var card = cardEl(rv, { isNew: isNew, large: true });
        card.classList.add("god-card");
        if (!reducedMotion()) card.classList.add("reveal");
        slot.appendChild(card);
        // 引き終わったら結果カードだけを残し、ボタンは出さない（SPEC-007）。
        // 再読み込みすればまた引ける。引き済みの記録は残さない。
        box.replaceChild(recNote(r, true, rv.isLive), box.lastChild);
      }, {
        thumb: rv.thumbnail || thumbOf(null, r.videoId),
        title: r.title || rv.title,
        lines: teaserLines(r.videoId, r.title || rv.title, rv.durationSec),
        isLive: rv.isLive
      });
    });
  }

  function renderPast(recs) {
    var box = $("past");
    box.innerHTML = "";
    var rest = recs.slice(1);
    if (!rest.length) {
      box.appendChild(el("li", "empty", "過去のおすすめはまだありません。"));
      return;
    }
    rest.forEach(function (r) {
      var v = byId[r.videoId];
      var li = el("li", "past-item");
      var a = el("a", "past-thumb");
      a.href = watchUrl(r.videoId);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      var img = el("img");
      img.src = thumbOf(v, r.videoId);
      img.alt = "";
      img.loading = "lazy";
      a.appendChild(img);
      li.appendChild(a);
      var info = el("div", "past-info");
      info.appendChild(el("p", "date", r.date));
      var t = el("p", "past-title");
      var tl = el("a", null, r.title || (v && v.title) || r.videoId);
      tl.href = watchUrl(r.videoId);
      tl.target = "_blank";
      tl.rel = "noopener noreferrer";
      t.appendChild(tl);
      info.appendChild(t);
      if (r.reason) info.appendChild(el("p", "reason", r.reason));
      li.appendChild(info);
      box.appendChild(li);
    });
  }

  // SPEC-014: 文字起こしは任意。無い・読めない・形式が違う場合は空のまま（タイトル3分割にフォールバック）。
  // SPEC-015: 値は v2（{ summary, lines }）・旧形式（配列）のどちらでもよい（teaserLines で判別）。
  function loadTranscripts() {
    return fetch("data/transcripts.json", { cache: "no-cache" })
      .then(function (res) { return res.ok ? res.json() : {}; })
      .catch(function () { return {}; })
      .then(function (raw) {
        transcripts = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      });
  }

  function loadRecs() {
    return fetch("data/recommendations.json", { cache: "no-cache" })
      .then(function (res) { return res.ok ? res.json() : []; })
      .catch(function () { return []; })
      .then(function (raw) {
        var recs = validRecs(raw);
        renderToday(recs);
        renderPast(recs);
      });
  }

  // ---- 初期化 ------------------------------------------------------------------

  function setupTabs() {
    var tabs = document.querySelectorAll(".tab");
    tabs.forEach(function (t) {
      t.addEventListener("click", function () {
        tabs.forEach(function (x) { x.classList.toggle("active", x === t); });
        document.querySelectorAll(".view").forEach(function (v) {
          v.hidden = v.id !== "view-" + t.dataset.view;
        });
      });
    });
  }

  function init(data) {
    videos = (data.videos || []).filter(function (v) { return ORDER.indexOf(v.rarity) >= 0; });
    labels = data.seriesLabels || {};
    byId = {};
    byRarity = {};
    videos.forEach(function (v) {
      byId[v.id] = v;
      (byRarity[v.rarity] = byRarity[v.rarity] || []).push(v);
    });

    var gen = data.generatedAt ? new Date(data.generatedAt).toLocaleString("ja-JP") : "-";
    $("meta").textContent = "収録 " + videos.length + " 回分 ／ データ更新 " + gen;
    // 出現率はデータに存在するレア度だけで按分して表示する（drawOne と同じ計算。SPEC-011 で全 LR なら「LR 100%」）。
    var present = RATES.filter(function (r) { return (byRarity[r.rarity] || []).length > 0; });
    var sum = present.reduce(function (s, r) { return s + r.rate; }, 0);
    $("rates").textContent = present.length ?
      "出現率: " + present.map(function (r) { return r.rarity + " " + (Math.round(r.rate / sum * 1000) / 10) + "%"; }).join(" / ") : "";

    var ok = videos.length > 0;
    $("pull1").disabled = !ok;
    if (!ok) $("meta").textContent += "（カードがありません）";
    setupFilter();
    renderZukan();
  }

  setupTabs();
  $("pull1").addEventListener("click", pullOne);
  $("reset").addEventListener("click", function () {
    if (!confirm("所持記録をリセットしますか？")) return;
    owned = {};
    saveOwned();
    renderZukan();
  });

  fetch("data/videos.json", { cache: "no-cache" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(init)
    .catch(function (e) {
      $("meta").textContent = "データを読み込めませんでした（" + e.message + "）";
    })
    .then(loadTranscripts)
    .then(loadRecs);
})();
