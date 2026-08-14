// SilvoTech Lead Finder — общее ядро.
// Ноль зависимостей. Работает на Node 18+ (Vercel serverless) и покрыто тестами.

export const APP = {
  name: "SilvoTech Lead Finder",
  version: "1.0.0",
  brand: "SilvoTech",
  site: "https://silvotech.eu"
};

/* ============================================================
   1. ICP — профиль идеального клиента SilvoTech
   ============================================================ */

export const TIERS = {
  A1: { rank: 2, label: "Уже продаёт силиконовый пищевой шланг", take: true },
  A2: { rank: 1, label: "Продаёт шланги, но без пищевой силиконовой линии", take: true },
  B:  { rank: 3, label: "Техническая оптовка — квалифицировать", take: true },
  C:  { rank: 4, label: "Смежный канал (гастро, компоненты, сервис)", take: true },
  D:  { rank: 5, label: "OEM / конечный потребитель — не реселлер", take: false },
  X:  { rank: 6, label: "Исключено (фарма, медицина, производитель шлангов)", take: false }
};

export const TIER_ORDER = ["A2", "A1", "B", "C", "D", "X"];

// Словари. Всё в нижнем регистре, сравнение по нормализованному тексту.
export const KW = {
  // Признаки перепродажи — это главное, что мы ищем
  reseller: [
    "hurtownia", "hurtowni", "hurtowa sprzedaz", "sprzedaz hurtowa", "dystrybutor",
    "dystrybucja", "sklep", "e-sklep", "sklep internetowy", "oferta", "katalog produktow",
    "nasz asortyment", "asortyment", "koszyk", "dodaj do koszyka", "cennik", "zamow online",
    "dostawca", "handel", "b2b", "resel", "autoryzowany przedstawiciel", "partner handlowy",
    "magazyn", "dostepne od reki", "wysylka 24", "sprzedaz detaliczna", "detal i hurt"
  ],
  // Признаки, что компания работает со шлангами
  hose: [
    "waz ", "weze", "wezy", "wezyk", "wezow", "przewod", "przewody", "szlauch",
    "zlaczk", "szybkozlacz", "camlock", "opask", "obejm", "kolnierz", "armatura",
    "hydraulika silowa", "pneumatyka", "technika plynow", "hose", "tubing"
  ],
  // Пищевой силикон — если это уже есть, компания в A1
  foodSilicone: [
    "silikonow", "silikon", "spozywcz", "kontakt z zywnoscia", "do zywnosci",
    "fda", "1935/2004", "lfgb", "atest pzh", "platynow", "mleczarski", "browarnicz",
    "food grade", "food contact"
  ],
  // Производители шлангов — прямые конкуренты, пользователь просил исключать
  hoseMaker: [
    "producent wezy", "producent wezow", "produkcja wezy", "produkcja wezow",
    "wytwarzanie wezy", "wytlaczanie", "ekstruzja", "wulkanizacja", "mieszanki gumowe",
    "produkujemy weze", "wlasna produkcja wezy", "zaklad produkcyjny wezy",
    "producent wyrobow silikonowych", "formowanie wtryskowe silikonu"
  ],
  // Фарма и медицина — пользователь работает там только через тендеры
  pharma: [
    "farmaceut", "pharma", "medyczn", "apteka", "aptek", "iso 13485", "usp class vi",
    "wyrob medyczny", "wyroby medyczne", "klinicz", "szpital", "laboratori",
    "diagnostyk", "biotechnolog", "sterylizacj", "cgmp", "lek ", "leki "
  ],
  // OEM и конечные потребители — не реселлеры
  endUser: [
    "producent maszyn", "produkcja maszyn", "linia produkcyjna", "linie produkcyjne",
    "integrator", "pod klucz", "montaz instalacji", "instalacje procesowe",
    "produkcja kosmetykow", "produkcja napojow", "produkcja zywnosci", "rozlew",
    "mleczarnia", "browar ", "gorzelnia", "masarnia", "zaklad miesny",
    "uslugi cnc", "obrobka skrawaniem", "konstrukcje stalowe", "automatyka przemyslowa"
  ],
  // Смежные каналы
  adjacent: [
    "gastronomi", "wyposazenie gastronomii", "horeca", "czesci zamienne",
    "serwis maszyn", "naprawa maszyn", "uszczelnien", "komponenty", "lozysk",
    "technika napedowa", "artykuly techniczne", "zaopatrzenie przemyslu", "brh", "mro"
  ]
};

// PKD, по которым имеет смысл искать реселлеров
export const PKD_PRESETS = [
  { code: "4674Z", dotted: "46.74.Z", label: "Hurt wyrobów metalowych + sprzęt hydrauliczny", core: true },
  { code: "4669Z", dotted: "46.69.Z", label: "Hurt pozostałych maszyn i urządzeń", core: true },
  { code: "4676Z", dotted: "46.76.Z", label: "Hurt pozostałych półproduktów (guma, silikon)", core: true },
  { code: "4752Z", dotted: "47.52.Z", label: "Detal drobnych wyrobów metalowych (sklepy techniczne)", core: true },
  { code: "4791Z", dotted: "47.91.Z", label: "Sprzedaż przez internet (e-sklepy)", core: true },
  { code: "4690Z", dotted: "46.90.Z", label: "Hurt niewyspecjalizowany", core: false },
  { code: "3312Z", dotted: "33.12.Z", label: "Naprawa i konserwacja maszyn (serwisy)", core: false },
  { code: "4673Z", dotted: "46.73.Z", label: "Hurt drewna i wyposażenia sanitarnego", core: false },
  { code: "4661Z", dotted: "46.61.Z", label: "Hurt maszyn rolniczych", core: false },
  { code: "4663Z", dotted: "46.63.Z", label: "Hurt maszyn dla budownictwa i górnictwa", core: false },
  { code: "4638Z", dotted: "46.38.Z", label: "Hurt pozostałej żywności (kanał gastro)", core: false },
  { code: "4644Z", dotted: "46.44.Z", label: "Hurt wyrobów ceramicznych i środków czyszczących", core: false },
  { code: "4675Z", dotted: "46.75.Z", label: "Hurt wyrobów chemicznych", core: false },
  { code: "4649Z", dotted: "46.49.Z", label: "Hurt pozostałych artykułów użytku domowego", core: false }
];

// Поисковые фразы для Google Maps / Overpass
export const QUERY_PRESETS = [
  "hurtownia węży przemysłowych",
  "węże i złącza przemysłowe",
  "hurtownia techniczna",
  "sklep techniczny węże",
  "hydraulika siłowa sklep",
  "pneumatyka hurtownia",
  "artykuły techniczne hurtownia",
  "uszczelnienia techniczne hurtownia",
  "wyposażenie gastronomii hurtownia",
  "części zamienne do maszyn spożywczych"
];

export const VOIVODESHIPS = [
  { slug: "MAZOWIECKIE", label: "mazowieckie", city: "Warszawa" },
  { slug: "SLASKIE", label: "śląskie", city: "Katowice" },
  { slug: "WIELKOPOLSKIE", label: "wielkopolskie", city: "Poznań" },
  { slug: "MALOPOLSKIE", label: "małopolskie", city: "Kraków" },
  { slug: "DOLNOSLASKIE", label: "dolnośląskie", city: "Wrocław" },
  { slug: "POMORSKIE", label: "pomorskie", city: "Gdańsk" },
  { slug: "LODZKIE", label: "łódzkie", city: "Łódź" },
  { slug: "KUJAWSKO-POMORSKIE", label: "kujawsko-pomorskie", city: "Bydgoszcz" },
  { slug: "LUBELSKIE", label: "lubelskie", city: "Lublin" },
  { slug: "PODKARPACKIE", label: "podkarpackie", city: "Rzeszów" },
  { slug: "ZACHODNIOPOMORSKIE", label: "zachodniopomorskie", city: "Szczecin" },
  { slug: "WARMINSKO-MAZURSKIE", label: "warmińsko-mazurskie", city: "Olsztyn" },
  { slug: "LUBUSKIE", label: "lubuskie", city: "Zielona Góra" },
  { slug: "OPOLSKIE", label: "opolskie", city: "Opole" },
  { slug: "PODLASKIE", label: "podlaskie", city: "Białystok" },
  { slug: "SWIETOKRZYSKIE", label: "świętokrzyskie", city: "Kielce" }
];

/* ============================================================
   2. Нормализация текста
   ============================================================ */

const PL_MAP = { "ą": "a", "ć": "c", "ę": "e", "ł": "l", "ń": "n", "ó": "o", "ś": "s", "ź": "z", "ż": "z" };

export function deaccent(s) {
  return String(s || "").toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => PL_MAP[c] || c);
}

export function norm(s) {
  return deaccent(s).replace(/\s+/g, " ").trim();
}

// Убирает организационно-правовые формы, чтобы сравнивать названия по сути
export function normalizeCompanyName(s) {
  let n = norm(s);
  n = n.replace(/"|'|„|”|«|»/g, " ");
  n = n.replace(/\b(spolka z ograniczona odpowiedzialnoscia|sp\.? ?z ?o\.? ?o\.?|s\.? ?k\.? ?a\.?|sp\.? ?j\.?|spolka jawna|spolka komandytowa|s\.? ?c\.?|s\.? ?a\.?|z ?o\.? ?o\.?|ltd|gmbh)\b/g, " ");
  return n.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

export function normalizeDomain(url) {
  if (!url) return "";
  let u = String(url).trim().toLowerCase();
  u = u.replace(/^https?:\/\//, "").replace(/^www\./, "");
  u = u.split(/[/?#]/)[0];
  return u.replace(/[^a-z0-9.-]/g, "");
}

export function toUrl(domainOrUrl) {
  if (!domainOrUrl) return "";
  const s = String(domainOrUrl).trim();
  if (/^https?:\/\//i.test(s)) return s;
  const d = normalizeDomain(s);
  return d ? "https://" + d : "";
}

/* ============================================================
   3. HTML -> текст
   ============================================================ */

const ENTITIES = {
  "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"',
  "&#39;": "'", "&apos;": "'", "&oacute;": "ó", "&aacute;": "á", "&eacute;": "é"
};

export function decodeEntities(s) {
  return String(s || "")
    .replace(/&[a-z]+;|&#\d+;/gi, (m) => {
      const low = m.toLowerCase();
      if (ENTITIES[low]) return ENTITIES[low];
      const num = /^&#(\d+);$/.exec(m);
      if (num) {
        const code = parseInt(num[1], 10);
        if (code > 0 && code < 1114111) return String.fromCodePoint(code);
      }
      return " ";
    });
}

export function htmlToText(html) {
  let s = String(html || "");
  s = s.replace(/<script[\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style[\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  s = s.replace(/<svg[\s\S]*?<\/svg>/gi, " ");
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/[ \t\u00a0]+/g, " ");
  s = s.replace(/\n\s*\n\s*\n+/g, "\n\n");
  return s.trim();
}

export function extractTitle(html) {
  const m = /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(String(html || ""));
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : "";
}

export function extractMetaDescription(html) {
  const s = String(html || "");
  const m = /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]{0,500}?)["']/i.exec(s) ||
            /<meta[^>]+content=["']([\s\S]{0,500}?)["'][^>]+name=["']description["']/i.exec(s);
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : "";
}

// Ссылки на страницы контактов и предложения — там живут почты и NIP
export function findInternalLinks(html, baseUrl) {
  const out = [];
  const seen = new Set();
  let base;
  try { base = new URL(baseUrl); } catch { return out; }
  const wanted = /(kontakt|contact|o-nas|o_nas|about|oferta|offer|produkty|products|asortyment|firma|impressum|regulamin|dane-firmy)/i;
  const re = /<a[^>]+href=["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(String(html || ""))) !== null) {
    const href = m[1];
    if (!wanted.test(href)) continue;
    let abs;
    try { abs = new URL(href, base); } catch { continue; }
    if (abs.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
    const clean = abs.origin + abs.pathname;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 4) break;
  }
  return out;
}

/* ============================================================
   4. Экстракторы контактов
   ============================================================ */

const BAD_EMAIL_HOST = /(example|sentry|wixpress|godaddy|schema\.org|w3\.org|gravatar|jquery|bootstrap|googleapis|cloudflare|\.png|\.jpg|\.jpeg|\.gif|\.svg|\.webp|\.css|\.js)/i;
const ROLE_PRIORITY = ["biuro", "office", "kontakt", "contact", "sklep", "shop", "handlowy", "sprzedaz", "sales", "zamowienia", "info", "b2b"];

export function extractEmails(text) {
  const found = String(text || "").match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}/g) || [];
  const out = [];
  const seen = new Set();
  for (const raw of found) {
    const e = raw.toLowerCase().replace(/[.,;]+$/, "");
    if (BAD_EMAIL_HOST.test(e)) continue;
    if (e.length > 80) continue;
    if (seen.has(e)) continue;
    seen.add(e);
    out.push(e);
  }
  // Ролевые адреса продаж — вперёд
  out.sort((a, b) => {
    const ia = ROLE_PRIORITY.findIndex((r) => a.startsWith(r));
    const ib = ROLE_PRIORITY.findIndex((r) => b.startsWith(r));
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  return out.slice(0, 6);
}

export function extractPhones(text) {
  const s = String(text || "").replace(/\u00a0/g, " ");
  const found = s.match(/(?:\+ ?48[ -]?)?(?:\(?\d{2}\)?[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}|\d{3}[ -]?\d{3}[ -]?\d{3})/g) || [];
  const out = [];
  const seen = new Set();
  for (const raw of found) {
    const digits = raw.replace(/\D/g, "");
    let d = digits;
    if (d.length === 11 && d.startsWith("48")) d = d.slice(2);
    if (d.length !== 9) continue;
    if (/^(\d)\1{8}$/.test(d)) continue;      // 000000000
    if (/^(0|1)/.test(d)) continue;            // не бывает польских номеров с 0/1
    if (seen.has(d)) continue;
    seen.add(d);
    out.push("+48 " + d.slice(0, 3) + " " + d.slice(3, 6) + " " + d.slice(6));
  }
  return out.slice(0, 4);
}

export function isValidNip(nip) {
  const d = String(nip || "").replace(/\D/g, "");
  if (d.length !== 10) return false;
  if (/^(\d)\1{9}$/.test(d)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += w[i] * Number(d[i]);
  const c = sum % 11;
  return c !== 10 && c === Number(d[9]);
}

export function extractNips(text) {
  const s = String(text || "");
  const out = [];
  const seen = new Set();
  const re = /NIP[^0-9A-Za-z]{0,15}((?:PL)?[\s-]?\d[\d\s-]{8,16})/gi;
  let m;
  while ((m = re.exec(s)) !== null) {
    const d = m[1].replace(/\D/g, "").slice(0, 10);
    if (isValidNip(d) && !seen.has(d)) { seen.add(d); out.push(d); }
  }
  if (out.length === 0) {
    const loose = s.match(/\b\d{3}[- ]?\d{3}[- ]?\d{2}[- ]?\d{2}\b/g) || [];
    for (const raw of loose) {
      const d = raw.replace(/\D/g, "");
      if (isValidNip(d) && !seen.has(d)) { seen.add(d); out.push(d); }
      if (out.length >= 2) break;
    }
  }
  return out.slice(0, 3);
}

export function extractRegon(text) {
  const m = /REGON[^0-9]{0,12}(\d{9}(?:\d{5})?)/i.exec(String(text || ""));
  return m ? m[1] : "";
}

// Имя контактного лица рядом с должностью или почтой
export function extractContactPerson(text) {
  const s = String(text || "");
  const cap = "[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]{2,}";
  const roleRe = new RegExp(
    "(?:Dzia[łl] Handlowy|Przedstawiciel Handlowy|Doradca|Kierownik|Specjalista|Handlowiec|Opiekun Klienta|W[łl]a[śs]ciciel|Prezes|Dyrektor)[^A-ZĄĆĘŁŃÓŚŹŻ]{0,40}(" + cap + "\\s+" + cap + ")",
    "u"
  );
  let m = roleRe.exec(s);
  if (m) return m[1].trim();
  const nearMail = new RegExp("(" + cap + "\\s+" + cap + ")[^\\n]{0,30}?[a-zA-Z0-9._%+-]+@", "u");
  m = nearMail.exec(s);
  if (m) return m[1].trim();
  return "";
}

/* ============================================================
   5. Сигналы и классификация по правилам (работает без ИИ)
   ============================================================ */

function countHits(haystack, list) {
  let n = 0;
  const hits = [];
  for (const kw of list) {
    if (haystack.includes(kw)) { n++; hits.push(kw); }
  }
  return { n, hits };
}

export function buildSignals(lead) {
  const blob = norm([
    lead.name, lead.industry, lead.title, lead.description,
    lead.text, lead.pkdText, lead.notes, lead.website
  ].filter(Boolean).join(" "));

  const reseller = countHits(blob, KW.reseller);
  const hose = countHits(blob, KW.hose);
  const foodSil = countHits(blob, KW.foodSilicone);
  const maker = countHits(blob, KW.hoseMaker);
  const pharma = countHits(blob, KW.pharma);
  const endUser = countHits(blob, KW.endUser);
  const adjacent = countHits(blob, KW.adjacent);

  // "silikon" + "spozywcz" рядом — сильный признак готовой пищевой линии
  const hasSilicone = blob.includes("silikon");
  const hasFoodWord = blob.includes("spozywcz") || blob.includes("zywnosci") || blob.includes("food");
  const foodSiliconeLine = hasSilicone && hasFoodWord && hose.n > 0;

  return {
    resellerScore: reseller.n,
    hoseScore: hose.n,
    foodSiliconeScore: foodSil.n,
    makerScore: maker.n,
    pharmaScore: pharma.n,
    endUserScore: endUser.n,
    adjacentScore: adjacent.n,
    foodSiliconeLine,
    hits: {
      reseller: reseller.hits.slice(0, 6),
      hose: hose.hits.slice(0, 6),
      foodSilicone: foodSil.hits.slice(0, 6),
      maker: maker.hits.slice(0, 4),
      pharma: pharma.hits.slice(0, 4),
      endUser: endUser.hits.slice(0, 4),
      adjacent: adjacent.hits.slice(0, 4)
    },
    textLength: blob.length
  };
}

export function classifyByRules(lead) {
  const s = buildSignals(lead);
  const r = (tier, conf, why, step) => ({
    tier, confidence: conf, dlaczego: why, nastepny_krok: step,
    engine: "rules", signals: s
  });

  if (s.textLength < 40) {
    return r("B", 20, "Слишком мало данных о компании — сайт не отдал текст.",
      "Открыть сайт вручную и проверить, есть ли раздел со шлангами.");
  }

  // Жёсткие исключения
  if (s.pharmaScore >= 2 && s.resellerScore < 2) {
    return r("X", 85, "Фарма/медицина/лаборатории — вы туда идёте только через тендеры.", "Не звонить.");
  }
  if (s.makerScore >= 1 && s.foodSiliconeScore >= 2) {
    return r("X", 80, "Сам производит силиконовые шланги — прямой конкурент, а не канал.", "Не звонить.");
  }

  // A1 — пищевая силиконовая линия уже есть
  if (s.foodSiliconeLine && s.resellerScore >= 1) {
    return r("A1", 80, "Уже торгует силиконовым пищевым шлангом — есть действующий поставщик.",
      "Заходить как второй источник: наличие в Варшаве, MOQ, цена за метр, срок поставки.");
  }

  // A2 — торгует шлангами, но пищевого силикона нет. Лучший таргет
  if (s.hoseScore >= 2 && s.resellerScore >= 2) {
    if (s.foodSiliconeScore >= 2) {
      return r("A1", 65, "Есть силиконовая тема в ассортименте, похоже на действующую линию.",
        "Уточнить текущего поставщика и условия, предложить сравнение по цене и температуре.");
    }
    return r("A2", 88, "Продаёт шланги и соединения, но пищевой силиконовой линии не видно — закрываем пробел в ассортименте.",
      "Питч: готовая товарная категория под ключ, склад в Варшаве, документы 1935/2004 + LFGB.");
  }

  // OEM и конечники
  if (s.endUserScore >= 2 && s.resellerScore < 2) {
    return r("D", 75, "Похоже на производство или конечного потребителя, а не на перепродажу.",
      "Во вторую волну — как прямой потребитель, не как канал.");
  }

  // Смежные каналы
  if (s.adjacentScore >= 2 && s.resellerScore >= 2) {
    return r("C", 60, "Смежный канал: гастро-оборудование, запчасти или комплектующие.",
      "Проверить, продают ли они расходники — шланг может стать допродажей.");
  }

  // Техническая оптовка без явной шланговой темы
  if (s.resellerScore >= 3) {
    return r("B", 55, "Техническая оптовка или интернет-магазин, шланговая линия не подтверждена.",
      "Квалифицировать звонком: есть ли категория шлангов и кто сейчас поставщик.");
  }
  if (s.hoseScore >= 2) {
    return r("B", 45, "Тема шлангов есть, но признаков перепродажи мало — возможно, сервис или монтаж.",
      "Уточнить, перепродают ли они шланг или только ставят у клиента.");
  }

  return r("D", 40, "Признаков перепродажи шлангов не найдено.", "Пропустить.");
}

/* ============================================================
   6. Промпт для ИИ
   ============================================================ */

export const SYSTEM_PROMPT = [
  "Ты — B2B лид-квалификатор для компании SilvoTech (silvotech.eu).",
  "SilvoTech производит в Словакии прозрачный силиконовый шланг для контакта с пищевыми продуктами,",
  "рабочий диапазон -50…+200 °C, документы: Регламент (WE) 1935/2004 и LFGB, отчёт SGS Institut Fresenius.",
  "Склад в Варшаве. Продажа идёт ЧЕРЕЗ КАНАЛ.",
  "",
  "КОГО ИЩЕМ: оптовые базы и розничные продавцы шлангов и технических товаров, которые ПЕРЕПРОДАЮТ.",
  "КОГО НЕ БЕРЁМ: фарму, медицину, лаборатории (там только тендеры) и производителей шлангов (конкуренты).",
  "",
  "Присвой ровно один tier:",
  "A1 — уже продаёт силиконовый шланг для пищевых продуктов. Есть поставщик, заходим вторым источником.",
  "A2 — продаёт шланги/РТИ/технику, но пищевой силиконовой линии НЕТ. Лучший таргет: закрываем пробел.",
  "B  — техническая оптовка или интернет-магазин, шланговая линия не подтверждена. Нужна квалификация.",
  "C  — смежный канал: гастро-оборудование, запчасти, комплектующие, сервис.",
  "D  — OEM, завод, интегратор или конечный потребитель. Не канал.",
  "X  — исключить: фарма, медицина, лаборатории ИЛИ производитель силиконовых/резиновых шлангов.",
  "",
  "Важный нюанс: если компания производит ДРУГИЕ шланги (вентиляционные, отводящие), но при этом",
  "держит магазин и перепродаёт чужой ассортимент — это A2, а не X. Конкурент — только тот,",
  "кто делает силиконовые пищевые шланги.",
  "",
  "Отвечай СТРОГО одним JSON-объектом, без markdown и пояснений вокруг:",
  '{"tier":"A2","confidence":0-100,"industry":"кратко по-польски","dlaczego":"1-2 предложения по-русски",',
  '"nastepny_krok":"конкретное действие по-русски","contact_person":"имя или пустая строка",',
  '"sells_hoses":true,"has_food_silicone":false,"is_hose_manufacturer":false,"is_pharma":false}'
].join("\n");

export function buildUserPrompt(lead) {
  const parts = [];
  parts.push("Название: " + (lead.name || "—"));
  if (lead.website) parts.push("Сайт: " + lead.website);
  if (lead.city) parts.push("Город: " + lead.city);
  if (lead.pkdText) parts.push("PKD: " + lead.pkdText);
  if (lead.title) parts.push("Title сайта: " + lead.title);
  if (lead.description) parts.push("Описание: " + lead.description);
  if (lead.source) parts.push("Источник: " + lead.source);
  const body = String(lead.text || "").slice(0, 4000);
  if (body) parts.push("\nТекст с сайта:\n" + body);
  return parts.join("\n");
}

export function parseAiJson(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  s = s.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    try {
      return JSON.parse(s.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1"));
    } catch { return null; }
  }
}

export function sanitizeAiResult(obj, fallbackLead) {
  if (!obj || typeof obj !== "object") return null;
  let tier = String(obj.tier || "").trim().toUpperCase();
  if (!TIERS[tier]) {
    const m = /(A1|A2|B|C|D|X)/.exec(tier);
    tier = m ? m[1] : "";
  }
  if (!TIERS[tier]) return null;
  let conf = Number(obj.confidence);
  if (!isFinite(conf)) conf = 60;
  conf = Math.max(0, Math.min(100, Math.round(conf)));
  const str = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
  return {
    tier,
    confidence: conf,
    industry: str(obj.industry, 120) || str(fallbackLead && fallbackLead.industry, 120),
    dlaczego: str(obj.dlaczego || obj.why || obj.reason, 400),
    nastepny_krok: str(obj.nastepny_krok || obj.next_step, 300),
    contact_person: str(obj.contact_person, 80),
    sells_hoses: !!obj.sells_hoses,
    has_food_silicone: !!obj.has_food_silicone,
    is_hose_manufacturer: !!obj.is_hose_manufacturer,
    is_pharma: !!obj.is_pharma,
    engine: "ai"
  };
}

/* ============================================================
   7. Провайдеры ИИ
   ============================================================ */

export const AI_PROVIDERS = {
  groq: {
    label: "Groq (бесплатный)",
    url: "https://api.groq.com/openai/v1/chat/completions",
    defaultModel: "llama-3.3-70b-versatile",
    keyUrl: "https://console.groq.com/keys",
    style: "openai",
    free: true
  },
  gemini: {
    label: "Google Gemini (бесплатный лимит)",
    url: "https://generativelanguage.googleapis.com/v1beta/models",
    defaultModel: "gemini-2.0-flash",
    keyUrl: "https://aistudio.google.com/apikey",
    style: "gemini",
    free: true
  },
  openrouter: {
    label: "OpenRouter (есть бесплатные модели)",
    url: "https://openrouter.ai/api/v1/chat/completions",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    keyUrl: "https://openrouter.ai/keys",
    style: "openai",
    free: true
  },
  openai: {
    label: "OpenAI",
    url: "https://api.openai.com/v1/chat/completions",
    defaultModel: "gpt-4o-mini",
    keyUrl: "https://platform.openai.com/api-keys",
    style: "openai",
    free: false
  },
  deepseek: {
    label: "DeepSeek",
    url: "https://api.deepseek.com/chat/completions",
    defaultModel: "deepseek-chat",
    keyUrl: "https://platform.deepseek.com/api_keys",
    style: "openai",
    free: false
  },
  custom: {
    label: "Свой OpenAI-совместимый сервер",
    url: "",
    defaultModel: "",
    keyUrl: "",
    style: "openai",
    free: false
  }
};

export function buildAiRequest(provider, model, apiKey, system, user, baseUrl) {
  const p = AI_PROVIDERS[provider] || AI_PROVIDERS.openai;
  const mdl = model || p.defaultModel;

  if (p.style === "gemini") {
    const root = baseUrl || p.url;
    return {
      url: root + "/" + encodeURIComponent(mdl) + ":generateContent?key=" + encodeURIComponent(apiKey),
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 700, responseMimeType: "application/json" }
        })
      }
    };
  }

  const url = baseUrl || p.url;
  const headers = {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + apiKey
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = APP.site;
    headers["X-Title"] = APP.name;
  }
  return {
    url,
    init: {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: mdl,
        temperature: 0,
        max_tokens: 700,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user }
        ]
      })
    }
  };
}

export function readAiResponse(provider, data) {
  const p = AI_PROVIDERS[provider] || AI_PROVIDERS.openai;
  if (p.style === "gemini") {
    const c = data && data.candidates && data.candidates[0];
    const parts = c && c.content && c.content.parts;
    if (!parts || !parts.length) return "";
    return parts.map((x) => x.text || "").join("");
  }
  const ch = data && data.choices && data.choices[0];
  if (!ch) return "";
  if (ch.message && typeof ch.message.content === "string") return ch.message.content;
  if (typeof ch.text === "string") return ch.text;
  return "";
}

/* ============================================================
   8. Слияние, дедупликация, CSV
   ============================================================ */

export const CSV_COLUMNS = [
  "name", "nip", "city", "address", "industry", "website",
  "contact_person", "email", "phone", "source", "notes"
];

export const CSV_COLUMNS_EXTENDED = [
  "tier", "confidence", "dlaczego", "nastepny_krok"
].concat(CSV_COLUMNS);

export function dedupeKey(lead) {
  if (lead.nip && isValidNip(lead.nip)) return "nip:" + String(lead.nip).replace(/\D/g, "");
  const d = normalizeDomain(lead.website);
  if (d) return "dom:" + d;
  const n = normalizeCompanyName(lead.name);
  const c = norm(lead.city);
  if (n) return "name:" + n + "|" + c;
  return "rnd:" + Math.random().toString(36).slice(2);
}

function better(a, b) {
  // Чем больше заполненных полей, тем ценнее запись
  const score = (x) => CSV_COLUMNS.reduce((n, k) => n + (x[k] ? 1 : 0), 0);
  return score(a) >= score(b) ? a : b;
}

export function mergeLeads(a, b) {
  const base = better(a, b);
  const other = base === a ? b : a;
  const out = Object.assign({}, other, base);
  for (const k of CSV_COLUMNS) {
    if (!out[k] && other[k]) out[k] = other[k];
  }
  const srcs = new Set(
    [a.source, b.source].filter(Boolean).join(",").split(",").map((s) => s.trim()).filter(Boolean)
  );
  out.source = Array.from(srcs).join(", ");
  return out;
}

export function dedupeLeads(list) {
  const map = new Map();
  for (const lead of list || []) {
    const k = dedupeKey(lead);
    if (map.has(k)) map.set(k, mergeLeads(map.get(k), lead));
    else map.set(k, lead);
  }
  return Array.from(map.values());
}

export function csvEscape(v, sep) {
  const s = v == null ? "" : String(v);
  if (s === "") return "";
  if (s.includes('"') || s.includes(sep) || s.includes("\n") || s.includes("\r")) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export function toCsv(rows, columns, sep) {
  const s = sep || ";";
  const cols = columns || CSV_COLUMNS;
  const head = cols.join(s);
  const body = (rows || []).map((r) => cols.map((c) => csvEscape(r[c], s)).join(s));
  return "\ufeff" + [head].concat(body).join("\r\n") + "\r\n";
}

// Парсер CSV: понимает кавычки, ; и , как разделитель
export function parseCsv(text) {
  let s = String(text || "").replace(/^\ufeff/, "");
  if (!s.trim()) return { columns: [], rows: [] };
  const firstLine = s.split(/\r?\n/)[0];
  const sep = (firstLine.split(";").length > firstLine.split(",").length) ? ";" : ",";
  const rows = [];
  let cur = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === sep) {
      cur.push(field); field = "";
    } else if (ch === "\n") {
      cur.push(field); field = "";
      rows.push(cur); cur = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field !== "" || cur.length) { cur.push(field); rows.push(cur); }
  if (!rows.length) return { columns: [], rows: [] };
  const columns = rows[0].map((h) => h.trim());
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length === 1 && rows[i][0].trim() === "") continue;
    const obj = {};
    columns.forEach((c, j) => { obj[c] = (rows[i][j] || "").trim(); });
    out.push(obj);
  }
  return { columns, rows: out };
}

/* ============================================================
   9. Утилиты HTTP
   ============================================================ */

export async function fetchWithTimeout(url, init, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 12000);
  try {
    return await fetch(url, Object.assign({}, init, { signal: ctl.signal }));
  } finally {
    clearTimeout(t);
  }
}

export function jsonResponse(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return {}; }
}

export function clampInt(v, min, max, dflt) {
  const n = parseInt(v, 10);
  if (!isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, n));
}

/* ============================================================
   10. Оценка, сравнение и отбор самых квалифицированных
   ============================================================ */

// Официальные коды PKD, которые подтверждают или убивают лида.
export const PKD_CORE_CODES = ["46.74.Z", "46.69.Z", "46.76.Z", "47.52.Z", "47.91.Z"];
export const PKD_EXTRA_CODES = [
  "46.90.Z", "33.12.Z", "46.73.Z", "46.61.Z", "46.63.Z",
  "46.38.Z", "46.44.Z", "46.75.Z", "46.49.Z", "47.99.Z", "46.72.Z"
];
// 22.21/22.19/22.29 — производство шлангов, РТИ и пластика — конкуренты.
// 21.x, 46.46, 32.50 — фарма и медизделия — туда только через тендеры.
export const PKD_BLOCKED_CODES = [
  "22.21.Z", "22.19.Z", "22.29.Z", "21.10.Z", "21.20.Z", "46.46.Z", "32.50.Z", "20.59.Z"
];

function pkdKey(code) {
  return String(code || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
}

export function matchPkd(codes) {
  const list = (Array.isArray(codes) ? codes : []).map(pkdKey).filter(Boolean);
  const set = new Set(list);
  const hit = (arr) => arr.filter((c) => set.has(pkdKey(c)));
  const core = hit(PKD_CORE_CODES);
  const extra = hit(PKD_EXTRA_CODES);
  const blocked = hit(PKD_BLOCKED_CODES);
  return {
    core, extra, blocked,
    coreCount: core.length,
    extraCount: extra.length,
    blockedCount: blocked.length,
    total: list.length
  };
}

/**
 * Скоринг 0..100. Главное отличие от тира: тир говорит "что это за компания",
 * а скор — "насколько уверенно можно звонить именно сейчас". Сортируем по скору.
 * Работает полностью без ИИ.
 */
export function scoreLead(lead, signalsIn, officialIn) {
  const s = signalsIn || buildSignals(lead || {});
  const off = officialIn || (lead && lead.official) || null;
  const pm = matchPkd(off && off.pkdCodes);

  const parts = [];
  let score = 0;
  const add = (n, label) => {
    if (!n) return;
    score += n;
    parts.push((n > 0 ? "+" : "") + n + " " + label);
  };

  // 1. Признаки перепродажи — до 22
  add(Math.round(Math.min(s.resellerScore, 5) / 5 * 22), "признаки перепродажи");
  // 2. Шланговая тема — до 22
  add(Math.round(Math.min(s.hoseScore, 5) / 5 * 22), "товарная тема шлангов");
  // 3. Официальный PKD — до 18. Самый надёжный сигнал, его не подделать
  if (pm.coreCount) add(Math.min(18, 12 + pm.coreCount * 3), "официальный PKD оптовой торговли");
  else if (pm.extraCount) add(8, "официальный PKD близкой категории");
  // 4. До кого реально дозвониться — до 14
  add(lead && lead.email ? 6 : 0, "есть почта");
  add(lead && lead.phone ? 4 : 0, "есть телефон");
  add(lead && lead.nip ? 4 : 0, "есть NIP");
  // 5. Компания живая — до 11
  if (off && off.found) {
    add(off.vatStatus === "Czynny" ? 6 : 0, "активный плательщик VAT");
    if (off.vatStatus && off.vatStatus !== "Czynny") add(-10, "VAT не активен");
  }
  add(s.textLength > 600 ? 5 : s.textLength > 200 ? 3 : 0, "сайт отдал содержание");
  // 6. Смежные каналы — небольшой плюс
  add(Math.min(s.adjacentScore, 3) * 2, "смежный ассортимент");

  // Штрафы
  if (s.makerScore >= 1) add(-14 * Math.min(s.makerScore, 2), "признаки собственного производства шлангов");
  if (s.pharmaScore >= 2) add(-12 * Math.min(s.pharmaScore, 3), "фарма и медицина");
  if (s.endUserScore >= 2 && s.resellerScore < 2) add(-12, "похоже на конечного потребителя");
  if (pm.blockedCount) add(-25, "официальный PKD конкурента или фармы");

  // Уже торгует пищевым силиконом — это не плюс и не минус, а другой сценарий
  if (s.foodSiliconeLine) parts.push("есть действующая силиконовая линия");

  const final = Math.max(0, Math.min(100, Math.round(score)));
  return { score: final, parts, pkdMatch: pm };
}

/**
 * Корректирует результат классификации по официальным данным реестров.
 * Реестр весит больше, чем текст на сайте, и больше, чем мнение ИИ.
 */
export function applyOfficialRules(result, official) {
  if (!result) return result;
  const off = official;
  if (!off || !off.found) return result;
  const pm = matchPkd(off.pkdCodes);
  const out = Object.assign({}, result);
  const notes = [];

  // Жёсткие исключения по официальному PKD
  const blockedPharma = pm.blocked.filter((c) => /^(21|46\.46|32\.50)/.test(c));
  const blockedMaker = pm.blocked.filter((c) => /^(22|20\.59)/.test(c));

  if (blockedPharma.length && !pm.coreCount) {
    out.tier = "X";
    out.confidence = 92;
    out.dlaczego = "Официальный PKD " + blockedPharma.join(", ") + " — фарма или медизделия, вы туда только через тендеры.";
    out.nastepny_krok = "Не звонить.";
    out.engine = (out.engine || "rules") + "+krs";
    return out;
  }
  if (blockedMaker.length && (result.tier === "A1" || result.tier === "A2" || pm.coreCount === 0)) {
    out.tier = "X";
    out.confidence = 88;
    out.dlaczego = "Официальный PKD " + blockedMaker.join(", ") + " — сама производит шланги или РТИ, это конкурент.";
    out.nastepny_krok = "Не звонить.";
    out.engine = (out.engine || "rules") + "+krs";
    return out;
  }

  // Официальное подтверждение оптовой торговли поднимает слабые тиры
  if (pm.coreCount && (out.tier === "B" || out.tier === "C")) {
    out.tier = "A2";
    out.confidence = Math.max(Number(out.confidence) || 0, 72);
    notes.push("официальный PKD " + pm.core.join(", ") + " подтверждает оптовую торговлю");
    out.nastepny_krok = out.nastepny_krok ||
      "Питч: готовая категория под ключ, склад в Варшаве, документы 1935/2004 + LFGB.";
  } else if (pm.coreCount) {
    notes.push("PKD " + pm.core.join(", ") + " подтверждён в реестре");
    out.confidence = Math.min(99, (Number(out.confidence) || 0) + 6);
  }

  if (off.vatStatus && off.vatStatus !== "Czynny") {
    notes.push("внимание: статус VAT «" + off.vatStatus + "», перед сделкой проверить");
    out.confidence = Math.max(10, (Number(out.confidence) || 0) - 15);
  }

  if (notes.length) {
    out.dlaczego = String(out.dlaczego || "").trim() + " Реестр: " + notes.join("; ") + ".";
    out.engine = (out.engine || "rules") + "+krs";
  }
  return out;
}

/**
 * Финальный отбор: считает скор, сортирует по пригодности и отрезает слабых.
 * Сортировка: сначала тир, внутри тира — скор, потом уверенность.
 */
export function rankLeads(leads) {
  const arr = (Array.isArray(leads) ? leads : []).map((l) => {
    if (typeof l.score === "number") return l;
    const sc = scoreLead(l);
    return Object.assign({}, l, { score: sc.score, scoreParts: sc.parts });
  });
  const rank = (t) => {
    const i = TIER_ORDER.indexOf(String(t || "D"));
    return i < 0 ? TIER_ORDER.length : i;
  };
  arr.sort((a, b) => {
    const d = rank(a.tier) - rank(b.tier);
    if (d !== 0) return d;
    const ds = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (ds !== 0) return ds;
    return (Number(b.confidence) || 0) - (Number(a.confidence) || 0);
  });
  return arr;
}
