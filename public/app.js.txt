"use strict";

const DEFAULT_LIST = [
  { market: "SG", symbol: "C6L.SI", name: "Singapore Airlines (SIA)" },
  { market: "SG", symbol: "Z74.SI", name: "Singtel" },
  { market: "SG", symbol: "VC2.SI", name: "Olam Group" },
  { market: "US", symbol: "BA", name: "Boeing" },
  { market: "US", symbol: "RBLX", name: "Roblox" },
  { market: "US", symbol: "PATH", name: "UiPath" },
  { market: "US", symbol: "UNH", name: "UnitedHealth Group" },
  { market: "US", symbol: "GFS", name: "GlobalFoundries" },
  { market: "US", symbol: "LAES", name: "SEALSQ" },
  { market: "US", symbol: "NKE", name: "Nike" },
  { market: "US", symbol: "UBER", name: "Uber" },
  { market: "US", symbol: "VKTX", name: "Viking Therapeutics" },
];

// Extra counters offered in the "select" picker
const PRESETS = [
  ...DEFAULT_LIST,
  { market: "SG", symbol: "D05.SI", name: "DBS Group" },
  { market: "SG", symbol: "O39.SI", name: "OCBC Bank" },
  { market: "SG", symbol: "U11.SI", name: "UOB" },
  { market: "SG", symbol: "S68.SI", name: "SGX" },
  { market: "SG", symbol: "BN4.SI", name: "Keppel" },
  { market: "SG", symbol: "S63.SI", name: "ST Engineering" },
  { market: "SG", symbol: "C38U.SI", name: "CapitaLand Integrated Commercial Trust" },
  { market: "SG", symbol: "9CI.SI", name: "CapitaLand Investment" },
  { market: "SG", symbol: "F34.SI", name: "Wilmar International" },
  { market: "SG", symbol: "G13.SI", name: "Genting Singapore" },
  { market: "SG", symbol: "Y92.SI", name: "Thai Beverage" },
  { market: "SG", symbol: "C52.SI", name: "ComfortDelGro" },
  { market: "SG", symbol: "S58.SI", name: "SATS" },
  { market: "SG", symbol: "5E2.SI", name: "Seatrium" },
  { market: "SG", symbol: "V03.SI", name: "Venture Corp" },
  { market: "US", symbol: "AAPL", name: "Apple" },
  { market: "US", symbol: "MSFT", name: "Microsoft" },
  { market: "US", symbol: "NVDA", name: "NVIDIA" },
  { market: "US", symbol: "AMZN", name: "Amazon" },
  { market: "US", symbol: "GOOGL", name: "Alphabet" },
  { market: "US", symbol: "META", name: "Meta Platforms" },
  { market: "US", symbol: "TSLA", name: "Tesla" },
  { market: "US", symbol: "AMD", name: "AMD" },
  { market: "US", symbol: "PLTR", name: "Palantir" },
  { market: "US", symbol: "SE", name: "Sea Limited" },
  { market: "US", symbol: "GRAB", name: "Grab Holdings" },
  { market: "US", symbol: "LLY", name: "Eli Lilly" },
  { market: "US", symbol: "NVO", name: "Novo Nordisk" },
  { market: "US", symbol: "DIS", name: "Disney" },
];

const LS_KEY = "csn.watchlist.v1";
const LS_CODE = "csn.accesscode";
const state = { list: loadList(), data: {}, guru: {}, filter: "ALL", config: null };

// ---------- utils ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
const fmt = (n, d = 2) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (n) => (n == null || isNaN(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);
const cls = (n) => (n == null ? "" : n >= 0 ? "up" : "down");
const big = (n) => {
  if (n == null) return "—";
  const a = Math.abs(n);
  return a >= 1e12 ? (n / 1e12).toFixed(2) + "T" : a >= 1e9 ? (n / 1e9).toFixed(2) + "B" : a >= 1e6 ? (n / 1e6).toFixed(1) + "M" : fmt(n, 0);
};
const ago = (d) => {
  const t = new Date(d).getTime();
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const isErr = (x) => !x || (typeof x === "object" && "error" in x);

function loadList() {
  try {
    const l = JSON.parse(localStorage.getItem(LS_KEY));
    if (Array.isArray(l) && l.length) return l;
  } catch {}
  return DEFAULT_LIST.slice();
}
const saveList = () => localStorage.setItem(LS_KEY, JSON.stringify(state.list));

async function api(path, opts) {
  const res = await fetch(path, opts);
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw Object.assign(new Error(body.error || `HTTP ${res.status}`), { status: res.status });
  return body;
}

// ---------- ticker ----------
async function loadTicker() {
  try {
    const d = await api("/api/markets");
    const html = d.items
      .map((m) => {
        if (m.error || m.price == null) return `<span class="tk"><b>${esc(m.name)}</b><span class="muted">n/a</span></span>`;
        const dec = m.name.includes("IDR") ? 2 : m.price > 1000 ? 2 : 4;
        return `<span class="tk"><b>${esc(m.name)}</b>${fmt(m.price, m.name.includes("/") && !m.name.startsWith("BTC") ? dec : 2)} <span class="${cls(m.changePct)}">${m.changePct >= 0 ? "▲" : "▼"} ${pct(m.changePct)}</span></span>`;
      })
      .join("");
    $("#tickerTrack").innerHTML = html + html; // duplicated for seamless loop
  } catch (e) {
    $("#tickerTrack").innerHTML = `<span class="tk muted">Market data unavailable (${esc(e.message)})</span>`;
  }
}

// ---------- tabs & filters ----------
document.querySelectorAll(".tab").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${b.dataset.tab}`));
  }),
);
document.querySelectorAll(".pill").forEach((b) =>
  b.addEventListener("click", () => {
    state.filter = b.dataset.filter;
    document.querySelectorAll(".pill").forEach((x) => x.classList.toggle("active", x === b));
    renderCards();
  }),
);

// ---------- watchlist ----------
function renderWatchlist() {
  for (const mk of ["SG", "US"]) {
    const ul = $(`#list${mk}`);
    const items = state.list.filter((c) => c.market === mk);
    ul.innerHTML = items.length
      ? items.map((c) => `<li><span><b>${esc(c.name)}</b> <span class="muted">${esc(c.symbol)}</span></span><button class="x" data-sym="${esc(c.symbol)}" title="Remove">✕</button></li>`).join("")
      : `<li class="muted">No counters yet</li>`;
  }
  document.querySelectorAll(".wl .x").forEach((b) =>
    b.addEventListener("click", () => {
      state.list = state.list.filter((c) => c.symbol !== b.dataset.sym);
      saveList();
      renderWatchlist();
      renderCards();
    }),
  );
  $("#presetList").innerHTML = PRESETS.filter((p) => !state.list.some((c) => c.symbol === p.symbol))
    .map((p) => `<option value="${esc(p.symbol)} — ${esc(p.name)}">${p.market}</option>`)
    .join("");
}

$("#addSearch").addEventListener("input", (e) => {
  const sym = e.target.value.split(" — ")[0].trim().toUpperCase();
  const p = PRESETS.find((x) => x.symbol === sym);
  if (p) {
    $("#addMarket").value = p.market;
    $("#addName").value = p.name;
  } else if (/\.SI$/.test(sym)) $("#addMarket").value = "SG";
});

$("#addForm").addEventListener("submit", (e) => {
  e.preventDefault();
  let sym = $("#addSearch").value.split(" — ")[0].trim().toUpperCase();
  if (!sym) return;
  const market = $("#addMarket").value;
  if (market === "SG" && !sym.endsWith(".SI")) sym += ".SI";
  if (state.list.some((c) => c.symbol === sym)) return alert(`${sym} is already in your list`);
  const preset = PRESETS.find((p) => p.symbol === sym);
  const name = $("#addName").value.trim() || preset?.name || sym;
  state.list.push({ market, symbol: sym, name });
  saveList();
  $("#addSearch").value = "";
  $("#addName").value = "";
  renderWatchlist();
  renderCards();
});

$("#btnReset").addEventListener("click", () => {
  if (!confirm("Reset your watchlist to the default counters?")) return;
  state.list = DEFAULT_LIST.slice();
  saveList();
  renderWatchlist();
  renderCards();
});

// ---------- check news ----------
$("#btnCheck").addEventListener("click", checkNews);

async function checkNews() {
  const btn = $("#btnCheck");
  btn.disabled = true;
  btn.textContent = "Checking…";
  const total = state.list.length;
  let done = 0;
  const status = () => ($("#status").textContent = `Updated ${done}/${total} counters…`);
  status();
  loadTicker();
  loadGlobalNews();
  state.list.forEach((c) => (state.data[c.symbol] = { loading: true }));
  renderCards();

  const queue = state.list.slice();
  const worker = async () => {
    while (queue.length) {
      const c = queue.shift();
      try {
        state.data[c.symbol] = await api(`/api/stock?symbol=${encodeURIComponent(c.symbol)}&name=${encodeURIComponent(c.name)}&market=${c.market}`);
      } catch (e) {
        state.data[c.symbol] = { error: e.message };
      }
      done++;
      status();
      renderCard(c);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  $("#status").textContent = `Last checked ${new Date().toLocaleTimeString()}`;
  btn.disabled = false;
  btn.textContent = "🔍 Check News";

  if ($("#autoGuru").checked) {
    for (const c of state.list) await runGuru(c.symbol); // sequential: keeps API usage polite
  }
}

async function loadGlobalNews() {
  const ol = $("#globalNews");
  ol.innerHTML = `<li class="muted"><span class="spinner"></span>Finding the top stories…</li>`;
  try {
    const d = await api("/api/global-news");
    ol.innerHTML = d.items.length
      ? d.items
          .map(
            (n) => `<li><a href="${safeUrl(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>
            ${n.direction ? `<span class="tag ${esc(n.direction)}">${esc(n.direction)}</span>` : ""}
            <span class="muted small"> · ${esc(n.source)} · ${ago(n.published)}</span>
            ${n.impact ? `<span class="impact">${esc(n.impact)}</span>` : ""}</li>`,
          )
          .join("")
      : `<li class="muted">No headlines found.</li>`;
  } catch (e) {
    ol.innerHTML = `<li class="err">Could not load global news: ${esc(e.message)}</li>`;
  }
}

// ---------- rendering ----------
function sparkline(values, w = 120, h = 34) {
  if (!values || values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values);
  const sx = w / (values.length - 1), sy = max === min ? 0 : (h - 4) / (max - min);
  const pts = values.map((v, i) => `${(i * sx).toFixed(1)},${(h - 2 - (v - min) * sy).toFixed(1)}`).join(" ");
  const color = values.at(-1) >= values[0] ? "var(--up)" : "var(--down)";
  return `<svg class="spark" width="${w > 200 ? "100%" : w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="${color}" stroke-width="1.6" points="${pts}"/></svg>`;
}

function renderCards() {
  const wrap = $("#cards");
  const items = state.list.filter((c) => state.filter === "ALL" || c.market === state.filter);
  wrap.innerHTML = items.length ? items.map((c) => `<article class="card" id="card-${cssId(c.symbol)}"></article>`).join("") : `<p class="muted">No counters. Add some in the Watchlist tab.</p>`;
  items.forEach(renderCard);
}
const cssId = (s) => s.replace(/[^\w]/g, "_");

function renderCard(c) {
  const el = document.getElementById(`card-${cssId(c.symbol)}`);
  if (!el) return;
  const d = state.data[c.symbol];
  const g = state.guru[c.symbol];
  const perf = d && !d.loading && !isErr(d) ? d.performance : null;
  const wasOpen = el.classList.contains("open");
  const openSecs = [...el.querySelectorAll("details[open]")].map((x) => x.dataset.k);

  const priceHtml = d?.loading
    ? `<span class="spinner"></span>`
    : perf && !isErr(perf)
      ? `<div class="p">${esc(perf.currency || "")} ${fmt(perf.price)}</div><div class="c ${cls(perf.changePct)}">${perf.change >= 0 ? "+" : ""}${fmt(perf.change)} (${pct(perf.changePct)})</div>`
      : `<span class="muted small">${d ? "no data" : "press Check News"}</span>`;
  const chip = g?.analysis ? `<span class="verdict-chip">🧙 ${esc(g.analysis.verdict)}</span>` : "";

  el.innerHTML = `
    <div class="card-head">
      <div><div class="nm">${c.market === "SG" ? "🇸🇬" : "🇺🇸"} ${esc(c.name)} ${chip}</div><div class="sy">${esc(c.symbol)}${perf?.exchange ? " · " + esc(perf.exchange) : ""}</div></div>
      <div class="price">${priceHtml}</div>
      <div>${perf && !isErr(perf) ? sparkline(perf.spark) : ""}</div>
      <div class="chev">▶</div>
    </div>
    <div class="card-body">${d && !d.loading ? bodyHtml(c, d) : `<p class="muted">Press “Check News” to research this counter.</p>`}</div>`;
  if (wasOpen) el.classList.add("open");
  openSecs.forEach((k) => el.querySelector(`details[data-k="${k}"]`)?.setAttribute("open", ""));
  el.querySelector(".card-head").addEventListener("click", () => el.classList.toggle("open"));
  el.querySelector(".guru-btn")?.addEventListener("click", (e) => runGuru(c.symbol, e.target.dataset.fresh === "1"));
  el.querySelector(".guru-btn-fresh")?.addEventListener("click", () => runGuru(c.symbol, true));
}

const sec = (k, title, inner, open = false) => `<details class="sec" data-k="${k}" ${open ? "open" : ""}><summary><span>${title}</span></summary><div class="sec-body">${inner}</div></details>`;
const stat = (k, v, c = "") => `<div class="stat"><div class="k">${k}</div><div class="v ${c}">${v}</div></div>`;

function bodyHtml(c, d) {
  if (isErr(d) && !d.performance) return `<p class="err">Error: ${esc(d.error)}</p>`;
  return [perfSec(d.performance), newsSec(d.news), forumSec(d.forums), analystSec(d.analyst, d.performance), guruSec(c)].join("");
}

function perfSec(p) {
  if (isErr(p)) return sec("perf", "📊 Company performance", `<p class="err">${esc(p?.error)}</p>`, true);
  const r = p.returns || {};
  const returns = Object.entries(r).map(([k, v]) => stat(k, pct(v), cls(v))).join("");
  const pos52 = p.high52 && p.low52 ? ((p.price - p.low52) / (p.high52 - p.low52)) * 100 : null;
  return sec(
    "perf",
    "📊 Company performance",
    `<div class="grid">${returns}
      ${stat("52W low", fmt(p.low52))}${stat("52W high", fmt(p.high52))}
      ${stat("vs 52W range", pos52 == null ? "—" : pos52.toFixed(0) + "%")}
      ${stat("Market", esc(p.marketState || "—"))}</div>
      <div style="margin-top:10px">${sparkline(p.spark, 560, 90)}</div>
      <p class="muted small">1-year price trend.</p>`,
    true,
  );
}

function newsSec(n) {
  if (isErr(n)) return sec("news", "📰 Recent news", `<p class="err">${esc(n?.error)}</p>`);
  if (!n.length) return sec("news", "📰 Recent news", `<p class="muted">No news in the last 2 weeks.</p>`);
  return sec(
    "news",
    `📰 Recent news <span class="muted small">(${n.length})</span>`,
    `<ul class="news">${n.map((x) => `<li><a href="${safeUrl(x.link)}" target="_blank" rel="noopener">${esc(x.title)}</a><div class="meta">${esc(x.source)} · ${ago(x.published)}</div></li>`).join("")}</ul>`,
  );
}

function forumSec(f) {
  let html = "";
  const tw = f?.stocktwits;
  if (tw && !isErr(tw)) {
    const tot = tw.bullish + tw.bearish;
    const bullPct = tot ? Math.round((tw.bullish / tot) * 100) : null;
    html += `<h4 style="margin:4px 0">StockTwits ${tw.watchers ? `<span class="muted small">· ${big(tw.watchers)} watchers</span>` : ""}</h4>`;
    html += bullPct == null ? `<p class="muted small">No tagged sentiment in recent posts.</p>` : `<div class="small"><span class="up">${bullPct}% bullish</span> / <span class="down">${100 - bullPct}% bearish</span> (last ${tot} tagged posts)</div><div class="bar"><span style="width:${bullPct}%"></span></div>`;
    html += tw.posts.slice(0, 5).map((p) => `<div class="post">${p.sentiment ? `<span class="tag ${p.sentiment === "Bullish" ? "Positive" : "Negative"}">${esc(p.sentiment)}</span> ` : ""}${esc(p.body)} <a class="muted small" href="${safeUrl(p.link)}" target="_blank" rel="noopener">@${esc(p.user)} · ${ago(p.created)}</a></div>`).join("");
  } else if (tw) html += `<p class="muted small">StockTwits: ${esc(tw.error)}</p>`;
  const rd = f?.reddit;
  if (rd && !isErr(rd) && rd.posts.length) {
    html += `<h4 style="margin:10px 0 4px">Reddit</h4>` + rd.posts.slice(0, 6).map((p) => `<div class="post"><a href="${safeUrl(p.link)}" target="_blank" rel="noopener">${esc(p.title)}</a> <span class="muted small">${esc(p.sub)} · ▲${p.score} · 💬${p.comments} · ${ago(p.created)}</span></div>`).join("");
  } else if (rd) html += `<p class="muted small">Reddit: ${esc(rd.error || "no recent posts")}</p>`;
  html += `<p class="muted small">Ask the Guru below for a summary that also covers HardwareZone &amp; InvestingNote chatter.</p>`;
  return sec("forum", "💬 What forums are saying", html);
}

function analystSec(a, p) {
  if (isErr(a)) return sec("analyst", "🎯 Analyst targets", `<p class="muted">Analyst data unavailable from the feed (${esc(a?.error)}). The Guru will look it up via web search.</p>`);
  const up = a.targetMean && p?.price ? ((a.targetMean - p.price) / p.price) * 100 : null;
  const t = a.trend;
  const trend = t ? `<p class="small">Ratings: <span class="up">Strong Buy ${t.strongBuy} · Buy ${t.buy}</span> · Hold ${t.hold} · <span class="down">Sell ${t.sell} · Strong Sell ${t.strongSell}</span></p>` : "";
  return sec(
    "analyst",
    "🎯 Analyst targets",
    `<div class="grid">
      ${stat("Consensus", esc((a.recommendation || "—").replace(/_/g, " ").toUpperCase()))}
      ${stat("Avg target", fmt(a.targetMean))}${stat("Upside", pct(up), cls(up))}
      ${stat("Low / High", `${fmt(a.targetLow)} / ${fmt(a.targetHigh)}`)}
      ${stat("# Analysts", a.analystCount ?? "—")}${stat("Mkt cap", big(a.marketCap))}
      ${stat("P/E (ttm)", fmt(a.trailingPE, 1))}${stat("Fwd P/E", fmt(a.forwardPE, 1))}
      ${stat("Div yield", a.dividendYield != null ? (a.dividendYield * 100).toFixed(2) + "%" : "—")}
      ${stat("Rev growth", a.revenueGrowth != null ? pct(a.revenueGrowth * 100) : "—", cls(a.revenueGrowth))}
    </div>${trend}${a.industry ? `<p class="muted small">${esc(a.sector)} · ${esc(a.industry)}</p>` : ""}`,
  );
}

function guruSec(c) {
  const g = state.guru[c.symbol];
  const cfg = state.config;
  let inner;
  if (cfg && !cfg.guruEnabled) inner = `<p class="muted">The Guru is not configured yet (server needs an <code>ANTHROPIC_API_KEY</code> secret).</p>`;
  else if (!g) inner = `<p class="muted">The Guru reads the news, analyst views, forum mood, the industry and the overall market, then gives a balanced view.</p><button class="primary guru-btn">🧙 Ask the Guru</button>`;
  else if (g.loading) inner = `<p><span class="spinner"></span>The Guru is researching ${esc(c.name)} across news, forums, peers and the market (30–90s)…</p>`;
  else if (g.error) inner = `<p class="err">${esc(g.error)}</p><button class="ghost guru-btn">Try again</button>`;
  else inner = guruHtml(g) + `<p><button class="ghost guru-btn-fresh">↻ Re-run with fresh research</button></p>`;
  return sec("guru", "🧙 Guru’s take", `<div class="guru-box">${inner}</div>`, !!g);
}

function guruHtml(g) {
  const a = g.analysis || {};
  const list = (x) => (Array.isArray(x) && x.length ? `<ul>${x.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : "<p class='muted'>—</p>");
  const av = a.analystView || {}, fs = a.forumSentiment || {}, lv = a.levels || {};
  return `
    <div class="verdict">${esc(a.verdict)} <span class="muted small">· conviction ${esc(a.conviction)}</span></div>
    <p><i>${esc(a.oneLiner)}</i></p>
    <h4>Advice</h4><p>${esc(a.advice)}</p>
    <h4>Analysts</h4><p>${esc(av.consensus)} · avg target ${esc(av.avgTarget)} (${esc(av.range)}) · upside ${esc(av.upsidePct)}</p><p class="muted">${esc(av.notes)}</p>
    <h4>Forums — ${esc(fs.mood)}</h4><p>${esc(fs.summary)}</p>
    <h4>Industry</h4><p>${esc(a.industryView)}</p>
    <h4>Market backdrop</h4><p>${esc(a.marketView)}</p>
    <h4>Catalysts</h4>${list(a.catalysts)}
    <h4>Risks</h4>${list(a.risks)}
    <h4>Levels</h4><p>Support ${esc(lv.support)} · Resistance ${esc(lv.resistance)}<br>${esc(lv.entryIdea)}</p>
    ${g.sources?.length ? `<h4>Sources</h4><ul class="small">${g.sources.map((s) => `<li><a href="${safeUrl(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join("")}</ul>` : ""}
    <p class="muted small">Generated ${new Date(g.generated).toLocaleString()} · educational commentary, not personalised financial advice.</p>`;
}

async function runGuru(symbol, fresh = false) {
  const c = state.list.find((x) => x.symbol === symbol);
  if (!c) return;
  const d = state.data[symbol];
  state.guru[symbol] = { loading: true };
  renderCard(c);
  const snapshot = d && !isErr(d) ? {
    performance: d.performance && { ...d.performance, spark: undefined },
    analyst: d.analyst,
    news: Array.isArray(d.news) ? d.news.map((n) => `${n.title} (${n.source}, ${n.published})`) : [],
    stocktwits: d.forums?.stocktwits && !isErr(d.forums.stocktwits) ? { bullish: d.forums.stocktwits.bullish, bearish: d.forums.stocktwits.bearish, posts: d.forums.stocktwits.posts.map((p) => p.body) } : null,
    reddit: d.forums?.reddit && !isErr(d.forums.reddit) ? d.forums.reddit.posts.map((p) => p.title) : null,
  } : {};
  const headers = { "content-type": "application/json" };
  const code = localStorage.getItem(LS_CODE);
  if (code) headers["x-access-code"] = code;
  try {
    state.guru[symbol] = await api("/api/guru", { method: "POST", headers, body: JSON.stringify({ symbol, name: c.name, market: c.market, snapshot, fresh }) });
  } catch (e) {
    if (e.status === 401) {
      const entered = prompt("Enter the access code for the Guru:");
      if (entered) {
        localStorage.setItem(LS_CODE, entered);
        return runGuru(symbol, fresh);
      }
    }
    state.guru[symbol] = { error: e.message };
  }
  renderCard(c);
}

// ---------- boot ----------
(async function init() {
  renderWatchlist();
  renderCards();
  loadTicker();
  setInterval(loadTicker, 60_000);
  try { state.config = await api("/api/config"); } catch {}
})();
