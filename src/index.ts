import Anthropic from "@anthropic-ai/sdk";
import INDEX_HTML from "../public/index.html";
import STYLES_CSS from "../public/styles.css";
import APP_JS from "../public/app.js.txt";

const STATIC: Record<string, [string, string]> = {
  "/": [INDEX_HTML, "text/html; charset=utf-8"],
  "/index.html": [INDEX_HTML, "text/html; charset=utf-8"],
  "/styles.css": [STYLES_CSS, "text/css; charset=utf-8"],
  "/app.js": [APP_JS, "application/javascript; charset=utf-8"],
};

export interface Env {
  ANTHROPIC_API_KEY?: string;
  ACCESS_CODE?: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MODEL = "claude-opus-5-5";

// ---------- helpers ----------
const json = (data: unknown, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-store",
    },
  });

async function cached<T>(
  ctx: ExecutionContext,
  key: string,
  ttlSeconds: number,
  producer: () => Promise<T>,
): Promise<T> {
  const cache = caches.default;
  const req = new Request(`https://cache.internal/${encodeURIComponent(key)}`);
  const hit = await cache.match(req);
  if (hit) return (await hit.json()) as T;
  const value = await producer();
  ctx.waitUntil(
    cache.put(
      req,
      new Response(JSON.stringify(value), {
        headers: { "cache-control": `public, max-age=${ttlSeconds}`, "content-type": "application/json" },
      }),
    ),
  );
  return value;
}

async function fetchText(url: string, init: RequestInit = {}): Promise<string> {
  const res = await fetch(url, {
    ...init,
    headers: { "user-agent": UA, accept: "*/*", ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.text();
}

const decodeEntities = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, "")
    .trim();

// ---------- Yahoo Finance ----------
interface Chart {
  symbol: string;
  currency?: string;
  price: number | null;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  closes: { t: number; c: number }[];
  high52?: number;
  low52?: number;
  exchange?: string;
  marketState?: string;
}

async function yahooChart(symbol: string, range = "1y", interval = "1d"): Promise<Chart> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  const data: any = JSON.parse(await fetchText(url));
  const r = data?.chart?.result?.[0];
  if (!r) throw new Error(data?.chart?.error?.description || "No chart data");
  const m = r.meta || {};
  const ts: number[] = r.timestamp || [];
  const cl: (number | null)[] = r.indicators?.quote?.[0]?.close || [];
  const closes = ts
    .map((t, i) => ({ t, c: cl[i] as number }))
    .filter((p) => typeof p.c === "number");
  const price = m.regularMarketPrice ?? closes.at(-1)?.c ?? null;
  // previous close for the day: second-last daily close is the most reliable
  const prevClose =
    range === "1y" || range === "5d"
      ? closes.length > 1
        ? closes.at(-2)!.c
        : m.chartPreviousClose ?? null
      : m.previousClose ?? m.chartPreviousClose ?? null;
  const change = price != null && prevClose != null ? price - prevClose : null;
  return {
    symbol,
    currency: m.currency,
    price,
    prevClose,
    change,
    changePct: change != null && prevClose ? (change / prevClose) * 100 : null,
    closes,
    high52: m.fiftyTwoWeekHigh,
    low52: m.fiftyTwoWeekLow,
    exchange: m.fullExchangeName || m.exchangeName,
    marketState: m.marketState,
  };
}

let crumbState: { cookie: string; crumb: string; at: number } | null = null;
async function yahooCrumb(): Promise<{ cookie: string; crumb: string }> {
  if (crumbState && Date.now() - crumbState.at < 30 * 60_000) return crumbState;
  const r1 = await fetch("https://fc.yahoo.com/", { headers: { "user-agent": UA }, redirect: "manual" });
  const setCookie = r1.headers.get("set-cookie") || "";
  const cookie = setCookie
    .split(/,(?=\s*\w+=)/)
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
  const crumb = await fetchText("https://query2.finance.yahoo.com/v1/test/getcrumb", {
    headers: { cookie },
  });
  if (!crumb || crumb.includes("<")) throw new Error("No crumb");
  crumbState = { cookie, crumb, at: Date.now() };
  return crumbState;
}

async function yahooAnalyst(symbol: string) {
  const { cookie, crumb } = await yahooCrumb();
  const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
    symbol,
  )}?modules=financialData,recommendationTrend,summaryDetail,defaultKeyStatistics,assetProfile&crumb=${encodeURIComponent(crumb)}`;
  const data: any = JSON.parse(await fetchText(url, { headers: { cookie } }));
  const r = data?.quoteSummary?.result?.[0];
  if (!r) throw new Error("No analyst data");
  const fd = r.financialData || {};
  const sd = r.summaryDetail || {};
  const ks = r.defaultKeyStatistics || {};
  const trend = r.recommendationTrend?.trend?.[0] || null;
  const v = (x: any) => (x && typeof x === "object" ? x.raw ?? null : x ?? null);
  return {
    targetMean: v(fd.targetMeanPrice),
    targetHigh: v(fd.targetHighPrice),
    targetLow: v(fd.targetLowPrice),
    targetMedian: v(fd.targetMedianPrice),
    analystCount: v(fd.numberOfAnalystOpinions),
    recommendation: fd.recommendationKey || null,
    recommendationMean: v(fd.recommendationMean),
    trend: trend
      ? {
          strongBuy: trend.strongBuy,
          buy: trend.buy,
          hold: trend.hold,
          sell: trend.sell,
          strongSell: trend.strongSell,
        }
      : null,
    marketCap: v(sd.marketCap),
    trailingPE: v(sd.trailingPE),
    forwardPE: v(sd.forwardPE) ?? v(ks.forwardPE),
    dividendYield: v(sd.dividendYield),
    revenueGrowth: v(fd.revenueGrowth),
    profitMargins: v(fd.profitMargins),
    sector: r.assetProfile?.sector || null,
    industry: r.assetProfile?.industry || null,
  };
}

function perfFromCloses(closes: { t: number; c: number }[], price: number | null) {
  if (!closes.length || price == null) return {};
  const now = closes.at(-1)!.t;
  const back = (days: number) => {
    const target = now - days * 86400;
    let best = closes[0];
    for (const p of closes) if (p.t <= target) best = p;
    return best.c;
  };
  const ytdStart = Date.UTC(new Date(now * 1000).getUTCFullYear(), 0, 1) / 1000;
  const ytdBase = [...closes].reverse().find((p) => p.t < ytdStart)?.c ?? closes[0].c;
  const pct = (base: number) => ((price - base) / base) * 100;
  return {
    "1W": pct(back(7)),
    "1M": pct(back(30)),
    "3M": pct(back(91)),
    "6M": pct(back(182)),
    YTD: pct(ytdBase),
    "1Y": pct(closes[0].c),
  };
}

// ---------- News (Google News RSS) ----------
interface NewsItem {
  title: string;
  link: string;
  source: string;
  published: string;
}

async function googleNews(query: string, region: "US" | "SG" = "US", limit = 8): Promise<NewsItem[]> {
  const params =
    region === "SG" ? "hl=en-SG&gl=SG&ceid=SG:en" : "hl=en-US&gl=US&ceid=US:en";
  const xml = await fetchText(
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${params}`,
  );
  return parseRss(xml).slice(0, limit);
}

function parseRss(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const get = (tag: string) =>
      decodeEntities(block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || "");
    let title = get("title");
    const source = get("source");
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    items.push({ title, link: get("link"), source, published: get("pubDate") });
  }
  return items;
}

// ---------- Forums ----------
async function stocktwits(symbol: string) {
  const data: any = JSON.parse(
    await fetchText(`https://api.stocktwits.com/api/2/streams/symbol/${encodeURIComponent(symbol)}.json`),
  );
  const msgs = (data?.messages || []) as any[];
  let bull = 0,
    bear = 0;
  const posts = msgs.slice(0, 30).map((m) => {
    const s = m?.entities?.sentiment?.basic || null;
    if (s === "Bullish") bull++;
    if (s === "Bearish") bear++;
    return {
      body: String(m.body || "").slice(0, 280),
      user: m.user?.username,
      sentiment: s,
      created: m.created_at,
      link: `https://stocktwits.com/${m.user?.username}/message/${m.id}`,
    };
  });
  return {
    source: "StockTwits",
    watchers: data?.symbol?.watchlist_count ?? null,
    bullish: bull,
    bearish: bear,
    posts: posts.slice(0, 8),
  };
}

async function reddit(query: string) {
  const data: any = JSON.parse(
    await fetchText(
      `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=new&t=month&limit=10`,
    ),
  );
  return {
    source: "Reddit",
    posts: (data?.data?.children || []).map((c: any) => ({
      title: c.data.title,
      sub: c.data.subreddit_name_prefixed,
      score: c.data.score,
      comments: c.data.num_comments,
      link: `https://www.reddit.com${c.data.permalink}`,
      created: new Date(c.data.created_utc * 1000).toISOString(),
    })),
  };
}

const settle = async <T>(p: Promise<T>): Promise<T | { error: string }> => {
  try {
    return await p;
  } catch (e: any) {
    return { error: String(e?.message || e) };
  }
};

// ---------- Endpoints ----------
const MARKETS = [
  { key: "NASDAQ", symbol: "^IXIC" },
  { key: "STI", symbol: "^STI" },
  { key: "DJI", symbol: "^DJI" },
  { key: "S&P 500", symbol: "^GSPC" },
  { key: "USD/SGD", symbol: "SGD=X" },
  { key: "EUR/SGD", symbol: "EURSGD=X" },
  { key: "SGD/MYR", symbol: "SGDMYR=X" },
  { key: "SGD/IDR", symbol: "SGDIDR=X" },
  { key: "BTC/USD", symbol: "BTC-USD" },
];

async function markets() {
  const out = await Promise.all(
    MARKETS.map(async (m) => {
      try {
        const c = await yahooChart(m.symbol, "5d", "1d");
        return { name: m.key, symbol: m.symbol, price: c.price, change: c.change, changePct: c.changePct };
      } catch (e: any) {
        return { name: m.key, symbol: m.symbol, error: String(e?.message || e) };
      }
    }),
  );
  return { updated: new Date().toISOString(), items: out };
}

async function stock(symbol: string, name: string, market: string) {
  const region = market === "SG" ? "SG" : "US";
  const cleanSym = symbol.replace(/\.SI$/i, "");
  const [chart, analyst, news, tw, rd] = await Promise.all([
    settle(yahooChart(symbol, "1y", "1d")),
    settle(yahooAnalyst(symbol)),
    settle(googleNews(`"${name}" stock when:14d`, region)),
    region === "US" ? settle(stocktwits(symbol)) : Promise.resolve({ error: "StockTwits covers US listings only" }),
    settle(reddit(region === "SG" ? `${name} SGX` : `${cleanSym} ${name} stock`)),
  ]);
  let performance: any = { error: "unavailable" };
  if (!("error" in chart)) {
    performance = {
      price: chart.price,
      currency: chart.currency,
      change: chart.change,
      changePct: chart.changePct,
      high52: chart.high52,
      low52: chart.low52,
      exchange: chart.exchange,
      marketState: chart.marketState,
      returns: perfFromCloses(chart.closes, chart.price),
      spark: chart.closes.filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map((p) => +p.c.toFixed(4)),
    };
  } else performance = chart;
  return {
    symbol,
    name,
    market,
    updated: new Date().toISOString(),
    performance,
    analyst,
    news,
    forums: { stocktwits: tw, reddit: rd },
  };
}

// ---------- Claude ----------
function extractJson(text: string): any {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("Guru did not return JSON");
  return JSON.parse(body.slice(start, end + 1));
}

async function askClaude(
  env: Env,
  system: string,
  user: string,
  opts: { webSearch?: number; effort?: "low" | "medium" | "high" } = {},
): Promise<{ text: string; sources: { title: string; url: string }[] }> {
  if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not configured on the server");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const tools: any[] = opts.webSearch
    ? [{ type: "web_search_20260318", name: "web_search", max_uses: opts.webSearch }]
    : [];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: user }];
  const sources = new Map<string, string>();
  let text = "";
  // pause_turn: server tool loop may pause; resume a few times.
  for (let i = 0; i < 4; i++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      system,
      messages,
      tools,
      output_config: { effort: opts.effort ?? "high" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    } as any);
    const msg = await stream.finalMessage();
    for (const b of msg.content as any[]) {
      if (b.type === "text") text += b.text;
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
        for (const r of b.content) if (r.url) sources.set(r.url, r.title || r.url);
      }
    }
    if (msg.stop_reason === "refusal") throw new Error("The model declined this request");
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content as any });
  }
  return { text, sources: [...sources].map(([url, title]) => ({ url, title })).slice(0, 12) };
}

const GURU_SYSTEM = `You are "The Guru": a seasoned, level-headed equity strategist covering US and Singapore (SGX) markets.
You give sound, balanced, evidence-based views — never hype. You weigh: the company's fundamentals and recent news,
analyst consensus and price targets, retail/forum sentiment (StockTwits, Reddit, HardwareZone, InvestingNote) as a
contrarian signal, the company's industry/peer trends, and the broader macro & stock-market backdrop (rates, USD,
sector rotation, index trend). Use web search to verify and fill gaps with information from the last few weeks.
Today is ${new Date().toISOString().slice(0, 10)}.

Respond with ONLY a JSON object (no prose outside it) matching:
{
  "verdict": "Accumulate" | "Buy on dips" | "Hold" | "Trim" | "Avoid",
  "conviction": "Low" | "Medium" | "High",
  "oneLiner": string,                       // <= 25 words
  "analystView": { "consensus": string, "avgTarget": string, "range": string, "upsidePct": string, "notes": string },
  "forumSentiment": { "mood": "Bullish" | "Mixed" | "Bearish", "summary": string },
  "industryView": string,                   // peers, sector cycle, competitive position
  "marketView": string,                     // macro / index backdrop and how it affects this stock
  "catalysts": string[],                    // upcoming events in the next 3-6 months
  "risks": string[],
  "levels": { "support": string, "resistance": string, "entryIdea": string },
  "advice": string                          // 3-6 sentences of practical, sized, risk-aware guidance
}
Keep each string concise. State uncertainty honestly. This is educational commentary, not personalised financial advice.`;

async function guru(env: Env, body: any) {
  const { symbol, name, market, snapshot } = body || {};
  if (!symbol || !name) throw new Error("symbol and name are required");
  const user = `Analyse ${name} (${symbol}, ${market === "SG" ? "SGX Singapore" : "US-listed"}).
Here is the data my app already collected (may be partial or stale — verify with search):
${JSON.stringify(snapshot ?? {}, null, 0).slice(0, 12000)}

Search for: latest news & earnings, analyst price targets/rating changes, what forums are saying, industry/peer
developments, and current overall market conditions. Then return the JSON.`;
  const { text, sources } = await askClaude(env, GURU_SYSTEM, user, { webSearch: 6, effort: "high" });
  return { symbol, generated: new Date().toISOString(), analysis: extractJson(text), sources };
}

async function globalNews(env: Env) {
  const [a, b, c] = await Promise.all([
    settle(googleNews("stock market when:2d", "US", 15)),
    settle(googleNews("global economy markets Fed when:2d", "US", 10)),
    settle(googleNews("Asia markets STI when:2d", "SG", 8)),
  ]);
  const pool: NewsItem[] = [a, b, c].flatMap((x) => (Array.isArray(x) ? x : []));
  const seen = new Set<string>();
  const uniq = pool.filter((n) => (seen.has(n.title) ? false : (seen.add(n.title), true))).slice(0, 30);
  if (!env.ANTHROPIC_API_KEY || uniq.length === 0) {
    return { ranked: false, items: uniq.slice(0, 3).map((n) => ({ ...n, impact: "" })) };
  }
  try {
    const list = uniq.map((n, i) => `${i}. ${n.title} (${n.source}, ${n.published})`).join("\n");
    const { text } = await askClaude(
      env,
      "You are a markets editor. Pick the 3 headlines that matter most for global stock markets right now (prefer distinct stories). Reply ONLY with JSON: {\"picks\":[{\"index\":number,\"impact\":string (<=30 words: why it matters & which markets/sectors are affected),\"direction\":\"Positive\"|\"Negative\"|\"Mixed\"}]}",
      list,
      { effort: "low" },
    );
    const picks = extractJson(text).picks as { index: number; impact: string; direction: string }[];
    return {
      ranked: true,
      items: picks
        .filter((p) => uniq[p.index])
        .slice(0, 3)
        .map((p) => ({ ...uniq[p.index], impact: p.impact, direction: p.direction })),
    };
  } catch {
    return { ranked: false, items: uniq.slice(0, 3).map((n) => ({ ...n, impact: "" })) };
  }
}

// ---------- Router ----------
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const p = url.pathname;
    if (!p.startsWith("/api/")) {
      const f = STATIC[p];
      if (!f) return new Response("Not found", { status: 404 });
      return new Response(f[0], { headers: { "content-type": f[1], "cache-control": "public, max-age=300" } });
    }
    try {
      if (p === "/api/markets") {
        return json(await cached(ctx, "markets", 60, markets), 200, 30);
      }
      if (p === "/api/stock") {
        const symbol = (url.searchParams.get("symbol") || "").trim().toUpperCase();
        const name = (url.searchParams.get("name") || symbol).trim();
        const market = (url.searchParams.get("market") || "US").toUpperCase();
        if (!symbol || !/^[\w.\-=^]{1,15}$/.test(symbol)) return json({ error: "bad symbol" }, 400);
        const force = url.searchParams.get("fresh") === "1";
        const run = () => stock(symbol, name, market);
        return json(force ? await run() : await cached(ctx, `stock:${symbol}:${name}`, 600, run));
      }
      if (p === "/api/global-news") {
        return json(await cached(ctx, "global-news", 1800, () => globalNews(env)));
      }
      if (p === "/api/config") {
        return json({ guruEnabled: !!env.ANTHROPIC_API_KEY, accessCodeRequired: !!env.ACCESS_CODE });
      }
      if (p === "/api/guru" && request.method === "POST") {
        if (env.ACCESS_CODE && request.headers.get("x-access-code") !== env.ACCESS_CODE) {
          return json({ error: "Access code required" }, 401);
        }
        const body: any = await request.json();
        const day = new Date().toISOString().slice(0, 10);
        const key = `guru:${String(body?.symbol).toUpperCase()}:${day}`;
        const result = body?.fresh
          ? await guru(env, body)
          : await cached(ctx, key, 6 * 3600, () => guru(env, body));
        return json(result);
      }
      return json({ error: "not found" }, 404);
    } catch (e: any) {
      return json({ error: String(e?.message || e) }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
