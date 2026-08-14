// Открытые источники без ключей, часть 2: устойчивый веб-поиск и глубокий обход каталогов.
//
// Зачем этот файл. Vercel выполняет функции с IP дата-центра, а бесплатные
// поисковики такие адреса режут: DuckDuckGo отвечает 202 (антибот),
// Overpass — 429. Один источник тут работать не может в принципе.
// Поэтому здесь: несколько независимых движков, автоматический перебор,
// публичный текстовый ридер как последний шанс и обход карточек каталога
// вторым переходом (страница-список -> профиль фирмы -> сайт фирмы).

import {
  fetchWithTimeout, normalizeDomain, toUrl,
  extractEmails, extractPhones, extractNips
} from "./core.js";
import { isSkippedHost, isDirectoryHost, cleanTitle, parseDdgHtml } from "./open.js";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const HTML_HEADERS = {
  "User-Agent": BROWSER_UA,
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.6"
};

function clamp(v, lo, hi, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function firstString(arr) {
  if (!Array.isArray(arr) || !arr.length) return "";
  const x = arr[0];
  if (typeof x === "string") return x;
  if (x && typeof x === "object") return String(x.email || x.phone || x.value || x.nip || "");
  return "";
}

/* ============================================================
   Текстовые ридеры: тянут страницу со своих адресов, ключ не нужен
   ============================================================ */

export const READERS = [
  { name: "r.jina.ai", build: (u) => "https://r.jina.ai/" + u },
  { name: "allorigins", build: (u) => "https://api.allorigins.win/raw?url=" + encodeURIComponent(u) },
  { name: "codetabs", build: (u) => "https://api.codetabs.com/v1/proxy/?quest=" + encodeURIComponent(u) }
];

export function looksBlocked(text) {
  const head = String(text || "").slice(0, 5000);
  return /anomaly|are you a robot|unusual traffic|verify you are human|captcha|cf-browser-verification|just a moment/i.test(head);
}

// Возвращает { ok, status, text, via, error }.
// Сначала пробует напрямую, при отказе — через публичные ридеры.
export async function fetchText(url, opts) {
  const o = opts || {};
  const timeout = o.timeout || 20000;

  const attempt = async (target) => {
    const init = {
      headers: Object.assign({}, HTML_HEADERS, o.headers || {}),
      redirect: "follow"
    };
    const r = await fetchWithTimeout(target, init, timeout);
    const text = r.ok ? await r.text().catch(() => "") : "";
    return { ok: r.ok, status: r.status, text };
  };

  let status = 0;
  let err = "";
  try {
    const d = await attempt(url);
    if (d.ok && d.text && !looksBlocked(d.text)) {
      return { ok: true, status: d.status, text: d.text, via: "direct" };
    }
    status = d.status;
    if (d.ok && d.text) err = "антибот";
  } catch (e) {
    err = (e && e.message) || "timeout";
  }

  if (o.allowProxy === false) {
    return { ok: false, status, error: err || ("HTTP " + status), text: "" };
  }

  for (const rd of READERS) {
    try {
      const d = await attempt(rd.build(url));
      if (d.ok && d.text && !looksBlocked(d.text)) {
        return { ok: true, status: d.status, text: d.text, via: rd.name };
      }
    } catch (e) {
      err = err || (e && e.message) || "timeout";
    }
  }
  return { ok: false, status, error: err || ("HTTP " + status), text: "" };
}

/* ============================================================
   Универсальный разбор ссылок: HTML и Markdown от ридера
   ============================================================ */

export function extractLinks(html, baseUrl) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]{0,300}?)<\/a>/gi;
  const reHref = /href="([^"]+)"|href='([^']+)'/i;
  let m;
  while ((m = re.exec(html)) !== null) {
    const hm = reHref.exec(m[1] || "");
    if (!hm) continue;
    let href = String(hm[1] || hm[2] || "").trim();
    if (!href || href.startsWith("#")) continue;
    if (/^(mailto|tel|javascript|data):/i.test(href)) continue;
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//i.test(href)) {
      if (!baseUrl) continue;
      try { href = new URL(href, baseUrl).href; } catch { continue; }
    }
    out.push({ url: href.split("#")[0], text: cleanTitle(m[2]) });
    if (out.length >= 4000) break;
  }
  return out;
}

export function parseMarkdownLinks(md) {
  const out = [];
  const re = /\[([^\]]{0,160})\]\((https?:\/\/[^)\s]+)\)/g;
  let m;
  while ((m = re.exec(md)) !== null) {
    out.push({ url: m[2].split("#")[0], text: cleanTitle(m[1]) });
    if (out.length >= 2000) break;
  }
  return out;
}

// Разворачивает редиректы поисковиков: uddg= / url= / q=
export function unwrapRedirect(url) {
  const m = /[?&](?:uddg|url|u|q|to)=([^&]+)/i.exec(url);
  if (!m) return url;
  let v = m[1];
  if (!/^https?(%3A|:)/i.test(v)) return url;
  try { v = decodeURIComponent(v); } catch { return url; }
  return /^https?:\/\//i.test(v) ? v.split("#")[0] : url;
}

// Из любой страницы выдачи делает список компаний-кандидатов.
export function parseGenericSerp(text, engineHost) {
  const body = String(text || "");
  const isMd = !/<a\b/i.test(body) && /\]\(https?:\/\//.test(body);
  const raw = isMd
    ? parseMarkdownLinks(body)
    : extractLinks(body, engineHost ? "https://" + engineHost + "/" : "");

  const seen = new Set();
  const out = [];
  const eng = String(engineHost || "").replace(/^www\./, "");
  for (const l of raw) {
    const url = unwrapRedirect(l.url);
    if (!/^https?:\/\//i.test(url)) continue;
    if (isSkippedHost(url) || isDirectoryHost(url)) continue;
    const dom = normalizeDomain(url);
    if (!dom || seen.has(dom)) continue;
    if (eng && dom.includes(eng)) continue;
    seen.add(dom);
    const t = l.text || "";
    out.push({
      url: "https://" + dom,
      domain: dom,
      title: t.length >= 3 ? t : dom,
      snippet: ""
    });
  }
  return out;
}

export function parseSearxJson(text) {
  let data = null;
  try { data = JSON.parse(text); } catch { return []; }
  const arr = (data && data.results) || [];
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const it of arr) {
    const url = String((it && it.url) || "");
    if (!/^https?:\/\//i.test(url)) continue;
    if (isSkippedHost(url) || isDirectoryHost(url)) continue;
    const dom = normalizeDomain(url);
    if (!dom || seen.has(dom)) continue;
    seen.add(dom);
    out.push({
      url: "https://" + dom,
      domain: dom,
      title: cleanTitle((it && it.title) || dom) || dom,
      snippet: String((it && it.content) || "").slice(0, 300)
    });
  }
  return out;
}

/* ============================================================
   Движки поиска. Перебираются сверху вниз до первого результата
   ============================================================ */

export const SEARX_INSTANCES = [
  "https://searx.be",
  "https://search.inetol.net",
  "https://searxng.site",
  "https://search.rhscz.eu"
];

export const SEARCH_ENGINES = [
  {
    name: "DuckDuckGo",
    urls: (q) => [
      "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q) + "&kl=pl-pl",
      "https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q) + "&kl=pl-pl"
    ],
    parse: (t) => {
      const a = parseDdgHtml(t);
      return a.length ? a.filter((x) => !isSkippedHost(x.url)) : parseGenericSerp(t, "duckduckgo.com");
    }
  },
  {
    name: "Mojeek",
    urls: (q) => ["https://www.mojeek.com/search?q=" + encodeURIComponent(q) + "&arc=none"],
    parse: (t) => parseGenericSerp(t, "www.mojeek.com")
  },
  {
    name: "SearXNG",
    urls: (q) => SEARX_INSTANCES.map(
      (b) => b + "/search?q=" + encodeURIComponent(q) + "&language=pl&format=json"
    ),
    parse: (t) => {
      const j = parseSearxJson(t);
      return j.length ? j : parseGenericSerp(t, "");
    }
  },
  {
    name: "Bing",
    urls: (q) => [
      "https://www.bing.com/search?q=" + encodeURIComponent(q) + "&setlang=pl&cc=PL"
    ],
    parse: (t) => parseGenericSerp(t, "www.bing.com")
  },
  {
    name: "Marginalia",
    urls: (q) => ["https://search.marginalia.nu/search?query=" + encodeURIComponent(q)],
    parse: (t) => parseGenericSerp(t, "search.marginalia.nu")
  }
];

// { ok, results, engine, tried[] }
export async function webSearchMulti(query, opts) {
  const q = String(query || "").trim();
  if (!q) return { ok: false, error: "Пустой поисковый запрос.", results: [], tried: [] };
  const o = opts || {};
  const limit = clamp(o.limit, 1, 50, 25);
  const only = String(o.engine || "").trim();
  const allowProxy = o.proxy !== false;
  const tried = [];

  for (const eng of SEARCH_ENGINES) {
    if (only && eng.name.toLowerCase() !== only.toLowerCase()) continue;
    for (const u of eng.urls(q)) {
      let got;
      try {
        got = await fetchText(u, { timeout: o.timeout || 18000, allowProxy });
      } catch (e) {
        tried.push(eng.name + ": " + ((e && e.message) || "сбой"));
        continue;
      }
      if (!got.ok) {
        tried.push(eng.name + ": " + (got.error || "нет ответа"));
        continue;
      }
      let all = [];
      try { all = eng.parse(got.text) || []; } catch { all = []; }
      const results = all.filter((x) => x && x.url && !isSkippedHost(x.url)).slice(0, limit);
      if (results.length) {
        return {
          ok: true,
          results,
          engine: eng.name + (got.via === "direct" ? "" : " через " + got.via),
          tried
        };
      }
      tried.push(eng.name + ": пустая выдача");
    }
  }
  return {
    ok: false,
    error: "Ни один поисковик не отдал результатов. " + tried.slice(0, 8).join(" · "),
    results: [],
    tried
  };
}

/* ============================================================
   Глубокий обход каталога: список -> карточка фирмы -> сайт фирмы
   ============================================================ */

export const PROFILE_HINTS =
  /(firma|firmy|katalog-firm|katalog|profil|wizytowka|company|companies|przedsiebiorstwo|dostawc|producen|oferta|member|czlonk|detail|show)/i;

export function looksLikeProfileUrl(url, selfHost, listUrl) {
  const h = hostOf(url);
  if (!h) return false;
  const self = String(selfHost || "").replace(/^www\./, "");
  if (self && h !== self && !h.endsWith("." + self)) return false;
  let path = "";
  try { path = new URL(url).pathname + new URL(url).search; } catch { return false; }
  if (path === "/" || path.length < 4) return false;
  if (/\.(jpg|jpeg|png|gif|svg|webp|css|js|pdf|zip|xml)$/i.test(path)) return false;
  if (listUrl) {
    const a = String(url).replace(/\/$/, "");
    const b = String(listUrl).replace(/\/$/, "");
    if (a === b) return false;
  }
  return PROFILE_HINTS.test(path);
}

// Из карточки фирмы вытаскиваем сайт, название и контакты.
export function parseProfile(html, pageUrl, selfHost) {
  const out = { website: "", title: "", nip: "", email: "", phone: "" };
  const body = String(html || "");
  const h1 = /<h1[^>]*>([\s\S]{0,250}?)<\/h1>/i.exec(body);
  const ti = /<title[^>]*>([\s\S]{0,250}?)<\/title>/i.exec(body);
  out.title = cleanTitle((h1 && h1[1]) || (ti && ti[1]) || "");

  const self = String(selfHost || "").replace(/^www\./, "");
  for (const l of extractLinks(body, pageUrl)) {
    const u = unwrapRedirect(l.url);
    const h = hostOf(u);
    if (!h) continue;
    if (self && (h === self || h.endsWith("." + self))) continue;
    if (isSkippedHost(u) || isDirectoryHost(u)) continue;
    const dom = normalizeDomain(u);
    if (!dom) continue;
    out.website = "https://" + dom;
    break;
  }

  try { out.nip = firstString(extractNips(body)); } catch { out.nip = ""; }
  try { out.email = firstString(extractEmails(body)); } catch { out.email = ""; }
  try { out.phone = firstString(extractPhones(body)); } catch { out.phone = ""; }
  return out;
}

export async function crawlListingDeep(pageUrl, opts) {
  const o = opts || {};
  const url = toUrl(String(pageUrl || "").trim());
  if (!url) return { ok: false, error: "Плохой адрес страницы.", results: [] };

  const limit = clamp(o.limit, 1, 120, 60);
  const maxProfiles = clamp(o.maxProfiles, 0, 40, 18);
  const minExternal = clamp(o.minExternal, 0, 50, 5);
  const deadline = Date.now() + clamp(o.budgetMs, 4000, 26000, 22000);

  const got = await fetchText(url, { timeout: 18000 });
  if (!got.ok) {
    const hint = got.status === 403 || got.status === 401
      ? " Сайт закрыт защитой от ботов — пробовал и напрямую, и через ридеры."
      : "";
    return {
      ok: false,
      error: "Страница не отдала содержимое (" + (got.error || ("HTTP " + got.status)) + ")." + hint,
      results: []
    };
  }

  const html = String(got.text).slice(0, 2000000);
  const selfHost = hostOf(url);
  const links = extractLinks(html, url);
  const seen = new Set();
  const results = [];

  const push = (rawUrl, title, extra) => {
    if (results.length >= limit) return;
    const u = unwrapRedirect(rawUrl);
    if (!/^https?:\/\//i.test(u)) return;
    const h = hostOf(u);
    if (!h) return;
    if (selfHost && (h === selfHost || h.endsWith("." + selfHost))) return;
    if (isSkippedHost(u) || isDirectoryHost(u)) return;
    const dom = normalizeDomain(u);
    if (!dom || seen.has(dom)) return;
    seen.add(dom);
    const label = cleanTitle(title || "");
    const good = label && label.length >= 3 &&
      !/^(www|link|tutaj|wiecej|zobacz|strona|kontakt|dalej|home)$/i.test(label);
    results.push(Object.assign({
      url: "https://" + dom,
      domain: dom,
      title: good ? label : dom,
      snippet: ""
    }, extra || {}));
  };

  // Проход 1: внешние сайты прямо со страницы-списка.
  for (const l of links) push(l.url, l.text);
  const direct = results.length;

  // Проход 2: если внешних мало, каталог держит сайты внутри карточек фирм.
  let profiles = 0;
  if (direct < minExternal && maxProfiles > 0) {
    const inner = [];
    const seenP = new Set();
    for (const l of links) {
      if (!looksLikeProfileUrl(l.url, selfHost, url)) continue;
      const key = l.url.replace(/\/$/, "");
      if (seenP.has(key)) continue;
      seenP.add(key);
      inner.push(l);
      if (inner.length >= maxProfiles) break;
    }

    const chunk = 3;
    for (let i = 0; i < inner.length; i += chunk) {
      if (Date.now() > deadline || results.length >= limit) break;
      const batch = inner.slice(i, i + chunk);
      const pages = await Promise.all(batch.map(
        (l) => fetchText(l.url, { timeout: 9000, allowProxy: false }).catch(() => ({ ok: false }))
      ));
      for (let j = 0; j < pages.length; j++) {
        profiles++;
        const p = pages[j];
        if (!p || !p.ok || !p.text) continue;
        let info;
        try { info = parseProfile(p.text, batch[j].url, selfHost); } catch { continue; }
        if (!info.website) continue;
        const extra = {};
        if (info.nip) extra.nip = info.nip;
        if (info.email) extra.email = info.email;
        if (info.phone) extra.phone = info.phone;
        push(info.website, info.title || batch[j].text, extra);
      }
    }
  }

  return {
    ok: true,
    results: results.slice(0, limit),
    scanned: selfHost,
    direct,
    profiles,
    via: got.via
  };
}

/* ============================================================
   Домены из произвольного текста: вставка из браузера
   ============================================================ */

const TLD_OK =
  /\.(pl|com|eu|net|org|de|cz|sk|info|biz|shop|store|tech|online|it|fr|es|nl|hu|lt|lv|ee|ua|ro|bg|at|ch|se|dk|fi|no|uk|io|pro)$/i;

export function extractDomainsFromText(text) {
  const body = String(text || "");
  const out = [];
  const seen = new Set();
  const re = /(?:https?:\/\/)?(?:www\.)?([a-z0-9][a-z0-9-]{1,62}(?:\.[a-z0-9-]{2,63})+)(\/[^\s"'<>)]*)?/gi;
  let m;
  while ((m = re.exec(body)) !== null) {
    const at = m.index > 0 ? body[m.index - 1] : "";
    if (at === "@") continue;
    const host = String(m[1] || "").toLowerCase();
    if (!TLD_OK.test(host)) continue;
    const url = "https://" + host;
    if (isSkippedHost(url) || isDirectoryHost(url)) continue;
    const dom = normalizeDomain(url);
    if (!dom || seen.has(dom)) continue;
    seen.add(dom);
    out.push({ url: "https://" + dom, domain: dom, title: dom, snippet: "" });
    if (out.length >= 300) break;
  }
  return out;
}

export const __test = {
  hostOf, clamp, firstString, extractLinks, parseMarkdownLinks, unwrapRedirect,
  parseGenericSerp, parseSearxJson, looksBlocked, looksLikeProfileUrl,
  parseProfile, extractDomainsFromText
};
