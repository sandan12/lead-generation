// Открытые источники, которым не нужен ни один API-ключ:
//  1) веб-поиск через DuckDuckGo (html и lite версии),
//  2) обход произвольных каталогов и страниц-списков,
//  3) официальный реестр плательщиков VAT (Biała lista, Ministerstwo Finansów),
//  4) официальный реестр KRS (Ministerstwo Sprawiedliwości) — отдаёт коды PKD.
//
// Пункты 3 и 4 закрывают главную дыру: по KRS нельзя искать по PKD,
// но можно ОФИЦИАЛЬНО подтвердить PKD у каждого найденного кандидата.

import {
  fetchWithTimeout, decodeEntities, normalizeDomain, toUrl, isValidNip
} from "./core.js";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/* ============================================================
   Хосты, которые никогда не являются лидом
   ============================================================ */

// Соцсети, маркетплейсы, госсайты, агрегаторы отзывов и вакансий.
export const SKIP_HOSTS = [
  "duckduckgo.com", "google.", "bing.com", "yandex.", "baidu.com",
  "facebook.com", "instagram.com", "youtube.com", "linkedin.com",
  "twitter.com", "x.com", "tiktok.com", "pinterest.", "vk.com",
  "wikipedia.org", "wikiwand.com",
  "allegro.pl", "allegrolokalnie.pl", "olx.pl", "ceneo.pl", "empik.com",
  "amazon.", "ebay.", "aliexpress.", "alibaba.com", "made-in-china.com",
  "gumtree.pl", "otomoto.pl", "oferteo.pl", "fixly.pl",
  "gov.pl", "ms.gov.pl", "stat.gov.pl", "podatki.gov.pl",
  "pracuj.pl", "gowork.pl", "indeed.com", "jobs.pl", "olx.",
  "opineo.pl", "trustpilot.com", "yelp.", "tripadvisor.",
  "blogspot.", "wordpress.com", "medium.com", "issuu.com",
  "scribd.com", "slideshare.net", "academia.edu", "researchgate.net"
];

// Каталоги фирм. Лидом не являются, но их страницы полезно обходить
// как источник ссылок на сайты компаний.
export const DIRECTORY_HOSTS = [
  "panoramafirm.pl", "pkt.pl", "aleo.com", "europages.", "kompass.com",
  "bazafirm.", "firmy.net", "biznesfinder.pl", "plastech.pl",
  "nasze-miasto.pl", "katalogfirm.", "branzowy.pl", "trade.gov.pl",
  "yellowpages.", "cylex.", "infobiznes.", "pomocnik."
];

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isSkippedHost(url) {
  const h = hostOf(url);
  if (!h) return true;
  return SKIP_HOSTS.some((s) => h.includes(s));
}

export function isDirectoryHost(url) {
  const h = hostOf(url);
  if (!h) return false;
  return DIRECTORY_HOSTS.some((s) => h.includes(s));
}

/* ============================================================
   Вспомогательное
   ============================================================ */

function stripTags(s) {
  return decodeEntities(String(s || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

// Из заголовка выдачи делаем что-то похожее на название компании.
export function cleanTitle(raw) {
  let t = stripTags(raw);
  // Отрезаем маркетинговый хвост после разделителя
  const parts = t.split(/\s+[|\u2013\u2014\u00b7]\s+|\s+-\s+/);
  if (parts.length > 1) {
    // Берём самую короткую осмысленную часть — обычно это имя фирмы
    const cand = parts
      .map((p) => p.trim())
      .filter((p) => p.length >= 3 && p.length <= 60);
    if (cand.length) {
      cand.sort((a, b) => a.length - b.length);
      t = cand[0];
    } else {
      t = parts[0].trim();
    }
  }
  t = t.replace(/^(sklep internetowy|sklep|hurtownia|oferta|strona glowna|home)\s*[:\-]?\s*/i, "").trim();
  return t.slice(0, 90);
}

// Раскручиваем редирект DuckDuckGo вида /l/?uddg=<encoded>
export function ddgDecode(href) {
  let h = String(href || "").trim();
  if (!h) return "";
  if (h.startsWith("//")) h = "https:" + h;
  const m = /[?&]uddg=([^&]+)/.exec(h);
  if (m) {
    try { h = decodeURIComponent(m[1]); } catch { return ""; }
  }
  if (!/^https?:\/\//i.test(h)) return "";
  // Убираем трекинговый мусор
  return h.split("#")[0];
}

/* ============================================================
   1. Веб-поиск без ключей (DuckDuckGo)
   ============================================================ */

export function parseDdgHtml(html) {
  const out = [];
  const seen = new Set();

  // Порядок атрибутов у выдачи меняется, поэтому разбираем тег целиком,
  // а не рассчитываем на последовательность class и href.
  const reAnchor = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  const reResultClass = /class="[^"]*(?:result__a|result-link)[^"]*"/i;
  const reHref = /href="([^"]+)"/i;
  // Совсем запасной вариант: любой внешний href через редирект uddg
  const reAny = /href="((?:https?:)?\/\/duckduckgo\.com\/l\/\?uddg=[^"]+)"/gi;

  const snippets = [];
  const reSnip = /class="[^"]*result(?:__snippet|-snippet)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/gi;
  let sm;
  while ((sm = reSnip.exec(html)) !== null) snippets.push(stripTags(sm[1]).slice(0, 300));

  const push = (href, title, idx) => {
    const url = ddgDecode(href);
    if (!url) return;
    const dom = normalizeDomain(url);
    if (!dom || seen.has(dom)) return;
    seen.add(dom);
    out.push({
      url,
      domain: dom,
      title: cleanTitle(title || dom),
      snippet: snippets[idx] || ""
    });
  };

  let m, i = 0;
  while ((m = reAnchor.exec(html)) !== null) {
    const attrs = m[1] || "";
    if (!reResultClass.test(attrs)) continue;
    const hm = reHref.exec(attrs);
    if (!hm) continue;
    push(hm[1], m[2], i++);
  }
  if (!out.length) {
    i = 0;
    while ((m = reAny.exec(html)) !== null) push(m[1], "", i++);
  }
  return out;
}

// Возвращает { ok, results, error }. results = [{url, domain, title, snippet}]
export async function webSearch(query, opts) {
  const q = String(query || "").trim();
  if (!q) return { ok: false, error: "Пустой поисковый запрос.", results: [] };
  const limit = Math.max(1, Math.min(50, Number(opts && opts.limit) || 25));

  const endpoints = [
    { url: "https://html.duckduckgo.com/html/", form: true },
    { url: "https://lite.duckduckgo.com/lite/", form: true }
  ];

  let lastErr = "";
  for (const ep of endpoints) {
    const body = new URLSearchParams();
    body.set("q", q);
    body.set("kl", "pl-pl");
    body.set("df", "");
    try {
      const r = await fetchWithTimeout(ep.url, {
        method: "POST",
        headers: {
          "User-Agent": BROWSER_UA,
          "Content-Type": "application/x-www-form-urlencoded",
          "Accept": "text/html,application/xhtml+xml",
          "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.6"
        },
        body: body.toString()
      }, 20000);

      if (r.status === 202 || r.status === 429) {
        lastErr = "поисковик просит подождать (" + r.status + ")";
        continue;
      }
      if (!r.ok) { lastErr = "HTTP " + r.status; continue; }

      const html = await r.text();
      if (/anomaly|are you a robot|captcha/i.test(html.slice(0, 4000)) && !/result__a|result-link/.test(html)) {
        lastErr = "поисковик показал капчу";
        continue;
      }
      const all = parseDdgHtml(html);
      const results = all.filter((x) => !isSkippedHost(x.url)).slice(0, limit);
      if (results.length || all.length) return { ok: true, results, raw: all.length };
      lastErr = "пустая выдача";
    } catch (e) {
      lastErr = (e && e.message) || "timeout";
    }
  }
  return { ok: false, error: "Веб-поиск не ответил: " + lastErr, results: [] };
}

/* ============================================================
   2. Обход произвольных каталогов и страниц-списков
   ============================================================ */

// Забирает страницу-список и выта��кивает все внешние домены компаний.
// Работает с любым каталогом, категорией или подборкой ссылок.
export async function crawlListing(pageUrl, opts) {
  const url = toUrl(String(pageUrl || "").trim());
  if (!url) return { ok: false, error: "Плохой адрес страницы.", results: [] };
  const limit = Math.max(1, Math.min(120, Number(opts && opts.limit) || 60));

  let r;
  try {
    r = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "pl-PL,pl;q=0.9"
      },
      redirect: "follow"
    }, 22000);
  } catch (e) {
    return { ok: false, error: "Страница не открылась: " + ((e && e.message) || "timeout"), results: [] };
  }
  if (!r.ok) {
    const hint = r.status === 403 ? " Сайт закрыт защитой от ботов — этот каталог не подойдёт." : "";
    return { ok: false, error: "Страница вернула " + r.status + "." + hint, results: [] };
  }

  const html = (await r.text()).slice(0, 2000000);
  const selfHost = hostOf(url);
  const seen = new Set();
  const results = [];

  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null && results.length < limit) {
    let href = m[1].trim();
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//i.test(href)) continue;
    const h = hostOf(href);
    if (!h || h === selfHost || h.endsWith("." + selfHost)) continue;
    if (isSkippedHost(href)) continue;
    if (isDirectoryHost(href)) continue;
    const dom = normalizeDomain(href);
    if (!dom || seen.has(dom)) continue;
    seen.add(dom);
    const label = cleanTitle(m[2]);
    results.push({
      url: "https://" + dom,
      domain: dom,
      title: label && label.length >= 3 && !/^(www|link|tutaj|wiecej|zobacz|strona)$/i.test(label) ? label : dom,
      snippet: ""
    });
  }

  return { ok: true, results, scanned: selfHost };
}

/* ============================================================
   3. Biała lista VAT — официальный реестр Минфина, без ключа
   ============================================================ */

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addrLine(a) {
  return String(a || "").replace(/\s+/g, " ").trim();
}

// NIP -> официальное название, адрес, REGON, KRS, статус VAT.
export async function vatLookup(nip) {
  const clean = String(nip || "").replace(/\D/g, "");
  if (!isValidNip(clean)) return { ok: false, error: "NIP не проходит контрольную сумму." };

  const url = "https://wl-api.mf.gov.pl/api/search/nip/" + clean + "?date=" + todayIso();
  let r;
  try {
    r = await fetchWithTimeout(url, { headers: { "Accept": "application/json" } }, 15000);
  } catch (e) {
    return { ok: false, error: "Biała lista не ответила: " + ((e && e.message) || "timeout") };
  }
  if (r.status === 404) return { ok: true, found: false };
  if (r.status === 429) return { ok: false, error: "Biała lista просит сбавить темп (429)." };
  if (!r.ok) return { ok: false, error: "Biała lista ошибка " + r.status + "." };

  const data = await r.json().catch(() => null);
  const s = data && data.result && data.result.subject;
  if (!s) return { ok: true, found: false };

  const addr = addrLine(s.workingAddress || s.residenceAddress || "");
  const cityM = /\d{2}-\d{3}\s+([^,]+)$/.exec(addr) || /,\s*([^,]+)$/.exec(addr);
  return {
    ok: true,
    found: true,
    legalName: String(s.name || "").trim(),
    nip: clean,
    regon: String(s.regon || "").trim(),
    krs: String(s.krs || "").replace(/\D/g, ""),
    vatStatus: String(s.statusVat || "").trim(),
    address: addr,
    city: cityM ? cityM[1].trim() : ""
  };
}

/* ============================================================
   4. KRS — официальный реестр, без ключа. Отдаёт коды PKD
   ============================================================ */

function pkdCode(o) {
  if (!o || typeof o !== "object") return "";
  const d = String(o.kodDzial || "").trim();
  const k = String(o.kodKlasa || "").trim();
  const p = String(o.kodPodklasa || "").trim();
  if (!d) return "";
  return [d, k, p].filter(Boolean).join(".");
}

function collectPkd(dzial3) {
  const out = [];
  if (!dzial3 || typeof dzial3 !== "object") return out;
  const pd = dzial3.przedmiotDzialalnosci || dzial3;
  const buckets = [
    pd.przedmiotPrzewazajacejDzialalnosci,
    pd.przedmiotPozostalejDzialalnosci
  ];
  for (const b of buckets) {
    if (!Array.isArray(b)) continue;
    for (const it of b) {
      const code = pkdCode(it);
      const desc = String((it && it.opis) || "").trim();
      if (code || desc) out.push({ code, desc });
    }
  }
  return out;
}

// Номер KRS -> официальные PKD, юридическая форма, название.
// rejestr=P — предприниматели, rejestr=S — общественные организации.
export async function krsLookup(krs) {
  const num = String(krs || "").replace(/\D/g, "");
  if (!num) return { ok: false, error: "Пустой номер KRS." };
  const padded = num.padStart(10, "0");

  for (const rejestr of ["P", "S"]) {
    const url = "https://api-krs.ms.gov.pl/api/krs/OdpisAktualny/" + padded +
                "?rejestr=" + rejestr + "&format=json";
    let r;
    try {
      r = await fetchWithTimeout(url, { headers: { "Accept": "application/json" } }, 15000);
    } catch {
      continue;
    }
    if (!r.ok) continue;
    const data = await r.json().catch(() => null);
    const odpis = data && data.odpis;
    const dane = odpis && odpis.dane;
    if (!dane) continue;

    const d1 = dane.dzial1 || {};
    const podmiot = d1.danePodmiotu || {};
    const pkd = collectPkd(dane.dzial3);
    if (!pkd.length && !podmiot.nazwa) continue;

    return {
      ok: true,
      found: true,
      krs: padded,
      legalName: String(podmiot.nazwa || "").trim(),
      legalForm: String(podmiot.formaPrawna || "").trim(),
      pkd,
      pkdCodes: pkd.map((p) => p.code).filter(Boolean),
      pkdText: pkd.map((p) => [p.code, p.desc].filter(Boolean).join(" ")).slice(0, 12).join("; ")
    };
  }
  return { ok: true, found: false };
}

/* ============================================================
   Официальная проверка одной компании: NIP -> VAT -> KRS
   ============================================================ */

export async function officialCheck(nip) {
  const vat = await vatLookup(nip);
  if (!vat.ok) return { ok: false, error: vat.error };
  if (!vat.found) return { ok: true, found: false };

  const out = {
    ok: true,
    found: true,
    legalName: vat.legalName,
    nip: vat.nip,
    regon: vat.regon,
    krs: vat.krs,
    vatStatus: vat.vatStatus,
    address: vat.address,
    city: vat.city,
    pkdCodes: [],
    pkdText: "",
    legalForm: ""
  };

  if (vat.krs) {
    const k = await krsLookup(vat.krs);
    if (k.ok && k.found) {
      out.pkdCodes = k.pkdCodes;
      out.pkdText = k.pkdText;
      out.legalForm = k.legalForm;
      if (!out.legalName) out.legalName = k.legalName;
    }
  } else {
    out.legalForm = "JDG";
  }
  return out;
}

export const __test = {
  parseDdgHtml, ddgDecode, cleanTitle, isSkippedHost, isDirectoryHost,
  pkdCode, collectPkd, hostOf, stripTags
};
