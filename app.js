// 子兎白にぃと配信ガチャ（ビルド不要の素の JS）
// データは data/videos.json と data/recommendations.json を読むだけ。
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
    $("progress").textContent = "所持 " + have + " / " + videos.length + " 枚（所持率 " + pct + "%）";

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
  var GOD_MS = 2600;

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // 画面全体を使う神引き演出（SPEC-008 でモダン化）。終わったら done を呼ぶ。
  // 構成: 暗転と余白 → 中心の光がタメて収束 → ブルーム（白〜金）と衝撃リング → 物理パーティクル
  //       → 細身・字間広めの「神引き」 → フェードアウトしてカードが静かに決まる。色は白・金＋差し色（ラベンダー）のみ。
  function godPull(done) {
    if (reducedMotion()) { done(); return; }
    var ov = el("div", "god-overlay");
    ov.setAttribute("aria-hidden", "true");
    ov.appendChild(el("div", "god-veil"));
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
    title.appendChild(el("span", "god-kicker", "GOD PULL"));
    title.appendChild(el("span", "god-text", "神引き"));
    title.appendChild(el("span", "god-sub", "推しは引くもの"));
    ov.appendChild(title);
    document.body.appendChild(ov);

    var stopParticles = runParticles(canvas, 1050);
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      ov.classList.add("out");
      setTimeout(function () { stopParticles(); if (ov.parentNode) ov.parentNode.removeChild(ov); }, 450);
      done();
    }
    ov.addEventListener("click", finish);
    setTimeout(finish, GOD_MS);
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
      thumbnail: thumbOf(null, r.videoId), rarity: "", viewCount: 0
    };
  }

  function recNote(r, drawn) {
    var info = el("div", "today-info");
    var d = r.date === todayJst() ? r.date + " のおすすめ" : r.date + " のおすすめ（最新の過去分）";
    info.appendChild(el("p", "date", d));
    if (drawn) {
      info.appendChild(el("p", "drawn", "神引き！"));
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
      godPull(function () {
        slot.innerHTML = "";
        var card = cardEl(recVideo(r), { isNew: isNew, large: true });
        card.classList.add("god-card");
        if (!reducedMotion()) card.classList.add("reveal");
        slot.appendChild(card);
        // 引き終わったら結果カードだけを残し、ボタンは出さない（SPEC-007）。
        // 再読み込みすればまた引ける。引き済みの記録は残さない。
        box.replaceChild(recNote(r, true), box.lastChild);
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
    $("meta").textContent = "収録 " + videos.length + " 枚 ／ データ更新 " + gen;
    $("rates").textContent =
      "出現率: " + RATES.map(function (r) { return r.rarity + " " + r.rate + "%"; }).join(" / ");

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
    .then(loadRecs);
})();
