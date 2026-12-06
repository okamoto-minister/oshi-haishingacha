// 子兎白にぃと配信ガチャ（ビルド不要の素の JS）
// SPEC-017: ガチャ（抽選・演出）は撤去し、「図鑑」と「過去のおすすめ一覧」だけで構成する。
// データは data/videos.json・data/recommendations.json を読むだけ（transcripts.json は読まない）。
(function () {
  "use strict";

  // 図鑑の並び順に使うレア度の順番（抽選には使わない）
  var ORDER = ["LR", "UR", "SSR", "SR", "R", "N"];
  var BONUS_LABEL = { uta: "歌ってみた", guest: "ゲスト・コラボ", zensei: "前世名義" };

  var videos = [];
  var byId = {};
  var labels = {};
  // おすすめに選ばれた動画: { videoId: [紹介日（新しい順）] }
  var recDates = {};

  function $(id) { return document.getElementById(id); }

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
  function extLink(cls, text, href) {
    var a = el("a", cls, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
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

  // おすすめ印と紹介日（SPEC-017: 図鑑とおすすめ一覧をつなぐ要素）
  function recMarkEl(v) {
    var dates = recDates[v.id];
    if (!dates || !dates.length) return null;
    var p = el("p", "rec-mark");
    p.appendChild(el("span", "rec-badge", "おすすめ"));
    p.appendChild(el("span", "rec-date", dates.join("・") + " 紹介"));
    return p;
  }

  function cardEl(v) {
    var card = el("article", "card rc-" + v.rarity + (recDates[v.id] ? " recommended" : ""));

    var img = el("img");
    img.src = v.thumbnail || "assets/sample-thumb.svg";
    img.alt = "";
    img.loading = "lazy";
    var link = extLink("thumb", null, v.url);
    link.appendChild(img);
    card.appendChild(link);

    var body = el("div", "body");
    body.appendChild(badges(v));
    var mark = recMarkEl(v);
    if (mark) body.appendChild(mark);
    body.appendChild(el("p", "title", v.title));
    var bn = bonusEl(v);
    if (bn) body.appendChild(bn);

    var sub = el("div", "sub");
    sub.appendChild(el("span", null, fmtNum(v.viewCount) + " 回再生"));
    sub.appendChild(extLink(null, "YouTube", v.url));
    body.appendChild(sub);
    card.appendChild(body);
    return card;
  }

  // ---- 図鑑（親シリーズ → 作品シリーズ）。全件を最初から表示する ------------------

  function sortCards(list) {
    return list.slice().sort(function (a, b) {
      var d = ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity);
      return d !== 0 ? d : (b.viewCount || 0) - (a.viewCount || 0);
    });
  }

  function countText(list) { return "全 " + list.length; }

  function currentFilter() {
    var f = $("filter").value;
    return function (v) {
      if (!f) return true;
      var kv = f.split(":");
      return kv[0] === "maker" ? v.maker === kv[1] : v.project === kv[1];
    };
  }

  function cardsBox(list) {
    var box = el("div", "cards");
    sortCards(list).forEach(function (v) { box.appendChild(cardEl(v)); });
    return box;
  }

  var openGroups = {};

  function renderZukan() {
    var recCount = videos.filter(function (v) { return recDates[v.id]; }).length;
    $("progress").textContent = "全 " + videos.length + " 回分" + (recCount ? "（うち おすすめ " + recCount + " 回分）" : "");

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
  }

  // ---- 過去のおすすめ一覧 ---------------------------------------------------------

  function todayJst() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }

  // 形式が正しいエントリを新しい順に並べる。日付が未来のもの（予約分）はその日まで出さない。
  function validRecs(raw) {
    if (!Array.isArray(raw)) return [];
    var today = todayJst();
    return raw.filter(function (r) {
      return r && typeof r.date === "string" && typeof r.videoId === "string" && r.videoId && r.date <= today;
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }

  function renderPast(recs) {
    var box = $("past");
    box.innerHTML = "";
    if (!recs.length) {
      box.appendChild(el("li", "empty", "おすすめはまだありません。"));
      return;
    }
    var today = todayJst();
    recs.forEach(function (r) {
      var v = byId[r.videoId];
      var url = watchUrl(r.videoId);
      var li = el("li", "past-item");
      var a = extLink("past-thumb", null, url);
      var img = el("img");
      img.src = thumbOf(v, r.videoId);
      img.alt = "";
      img.loading = "lazy";
      a.appendChild(img);
      li.appendChild(a);
      var info = el("div", "past-info");
      var d = el("p", "date", r.date);
      if (r.date === today) d.appendChild(el("span", "today-mark", "今日のおすすめ"));
      info.appendChild(d);
      var t = el("p", "past-title");
      t.appendChild(extLink(null, r.title || (v && v.title) || r.videoId, url));
      info.appendChild(t);
      if (r.reason) info.appendChild(el("p", "reason", r.reason));
      if (r.highlight) info.appendChild(el("p", "highlight", "見どころ: " + r.highlight));
      info.appendChild(extLink("watch", "YouTube で見る", url));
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
        recDates = {};
        recs.forEach(function (r) { (recDates[r.videoId] = recDates[r.videoId] || []).push(r.date); });
        renderPast(recs);
        if (videos.length) renderZukan();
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
    videos.forEach(function (v) { byId[v.id] = v; });

    var gen = data.generatedAt ? new Date(data.generatedAt).toLocaleString("ja-JP") : "-";
    $("meta").textContent = "収録 " + videos.length + " 回分 ／ データ更新 " + gen;
    if (!videos.length) $("meta").textContent += "（カードがありません）";
    setupFilter();
    renderZukan();
  }

  setupTabs();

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
