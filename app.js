// 子兎白にぃと配信ガチャ（ビルド不要の素の JS）
// データは data/videos.json を読むだけ。所持記録は localStorage に保存し、サーバー送信はしない。
(function () {
  "use strict";

  // レア度ごとの出現率（%）。生成スクリプトの枠と同じ値。
  var RATES = [
    { rarity: "LR", rate: 0.5 },
    { rarity: "UR", rate: 1.5 },
    { rarity: "SSR", rate: 6 },
    { rarity: "SR", rate: 12 },
    { rarity: "R", rate: 30 },
    { rarity: "N", rate: 50 }
  ];
  var ORDER = RATES.map(function (r) { return r.rarity; });
  var STORAGE_KEY = "oshi-haishingacha:owned:v1";

  var videos = [];
  var byRarity = {};
  var owned = loadOwned();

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

  // 1回分の抽選：出現率でレア度を決め、そのレア度の中から1件を均等に選ぶ。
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

  function pull(n) {
    if (!videos.length) return;
    var results = [];
    for (var i = 0; i < n; i++) {
      var v = drawOne();
      var isNew = !owned[v.id];
      owned[v.id] = (owned[v.id] || 0) + 1;
      results.push({ video: v, isNew: isNew });
    }
    saveOwned();
    var box = document.getElementById("results");
    box.innerHTML = "";
    results.forEach(function (r) { box.appendChild(cardEl(r.video, { isNew: r.isNew })); });
    renderZukan();
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString("ja-JP");
  }

  function cardEl(v, opt) {
    opt = opt || {};
    var el = document.createElement("article");
    el.className = "card rc-" + v.rarity + (opt.locked ? " locked" : "");

    var img = document.createElement("img");
    img.src = v.thumbnail || "assets/sample-thumb.svg";
    img.alt = "";
    img.loading = "lazy";
    el.appendChild(img);

    var body = document.createElement("div");
    body.className = "body";

    var head = document.createElement("div");
    var badge = document.createElement("span");
    badge.className = "badge r-" + v.rarity;
    badge.textContent = v.rarity;
    head.appendChild(badge);
    if (opt.isNew) {
      var nw = document.createElement("span");
      nw.className = "new";
      nw.textContent = " NEW";
      head.appendChild(nw);
    }
    body.appendChild(head);

    var title = document.createElement("p");
    title.className = "title";
    title.textContent = opt.locked ? "？？？" : v.title;
    body.appendChild(title);

    var sub = document.createElement("div");
    sub.className = "sub";
    var views = document.createElement("span");
    views.textContent = opt.locked ? "" : fmtNum(v.viewCount) + " 回再生";
    sub.appendChild(views);
    if (!opt.locked) {
      var a = document.createElement("a");
      a.href = v.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "YouTube";
      sub.appendChild(a);
    }
    if (opt.count) {
      var c = document.createElement("span");
      c.textContent = "×" + opt.count;
      sub.appendChild(c);
    }
    body.appendChild(sub);
    el.appendChild(body);
    return el;
  }

  function renderZukan() {
    var have = videos.filter(function (v) { return owned[v.id]; }).length;
    var pct = videos.length ? Math.floor((have / videos.length) * 1000) / 10 : 0;
    document.getElementById("progress").textContent =
      "所持 " + have + " / " + videos.length + " 枚（所持率 " + pct + "%）";

    var sorted = videos.slice().sort(function (a, b) {
      var d = ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity);
      return d !== 0 ? d : (b.viewCount || 0) - (a.viewCount || 0);
    });
    var box = document.getElementById("zukan");
    box.innerHTML = "";
    sorted.forEach(function (v) {
      var n = owned[v.id] || 0;
      box.appendChild(cardEl(v, { locked: !n, count: n }));
    });
  }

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
    byRarity = {};
    videos.forEach(function (v) { (byRarity[v.rarity] = byRarity[v.rarity] || []).push(v); });

    var gen = data.generatedAt ? new Date(data.generatedAt).toLocaleString("ja-JP") : "-";
    document.getElementById("meta").textContent =
      "収録 " + videos.length + " 枚 ／ データ更新 " + gen;
    document.getElementById("rates").textContent =
      "出現率: " + RATES.map(function (r) { return r.rarity + " " + r.rate + "%"; }).join(" / ");

    var ok = videos.length > 0;
    document.getElementById("pull1").disabled = !ok;
    document.getElementById("pull10").disabled = !ok;
    if (!ok) document.getElementById("meta").textContent += "（カードがありません）";
    renderZukan();
  }

  setupTabs();
  document.getElementById("pull1").addEventListener("click", function () { pull(1); });
  document.getElementById("pull10").addEventListener("click", function () { pull(10); });
  document.getElementById("reset").addEventListener("click", function () {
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
      document.getElementById("meta").textContent = "データを読み込めませんでした（" + e.message + "）";
    });
})();
