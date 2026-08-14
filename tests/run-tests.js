// Автотесты SilvoTech Lead Finder. Запуск: node tests/run-tests.js
import * as C from "../api/_lib/core.js";
import * as APP from "../assets/app.js";
import searchHandler, { __test as ST } from "../api/search.js";
import enrichHandler from "../api/enrich.js";
import classifyHandler, { applyHardRules } from "../api/classify.js";

let pass = 0; const fails = [];
function t(name, fn) { try { fn(); pass++; } catch (e) { fails.push(name + "\n      " + e.message); } }
async function ta(name, fn) { try { await fn(); pass++; } catch (e) { fails.push(name + "\n      " + e.message); } }
function ok(v, m) { if (!v) throw new Error(m || "ожидалось true"); }
function eq(a, b, m) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((m ? m + ": " : "") + "ожидалось " + sb + ", получено " + sa);
}

/* ---------- моки HTTP ---------- */
const realFetch = globalThis.fetch;
function mockFetch(fn) { globalThis.fetch = fn; }
function restoreFetch() { globalThis.fetch = realFetch; }
function resp(body, opts = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: opts.status ? opts.status < 400 : true,
    status: opts.status || 200,
    url: opts.url || "https://mock.local/",
    headers: { get: (k) => (k.toLowerCase() === "content-type" ? (opts.ct || "application/json") : null) },
    json: async () => (typeof body === "string" ? JSON.parse(body) : body),
    text: async () => text,
    arrayBuffer: async () => new TextEncoder().encode(text).buffer
  };
}
function mockRes() {
  const r = { statusCode: 0, headers: {}, payload: null };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.end = (s) => { r.payload = JSON.parse(s); };
  return r;
}
const mockReq = (body, method = "POST") => ({ method, body });

/* ============ 1. NIP ============ */
t("NIP: реальные корректные проходят", () => {
  for (const n of ["5214027648", "6112191540", "5040002752", "8943092497", "6461003011"]) {
    ok(C.isValidNip(n), "должен быть валиден: " + n);
  }
});
t("NIP: битая контрольная сумма отбрасывается", () => {
  for (const n of ["5214027649", "1111111111", "123", "", "12345678901"]) {
    ok(!C.isValidNip(n), "не должен быть валиден: " + n);
  }
});
t("NIP: форматы с дефисами", () => {
  ok(C.isValidNip("611-219-15-40"));
  ok(C.isValidNip("521 402 76 48"));
});

/* ============ 2. Экстракторы ============ */
t("extractEmails: чистит мусор и приоритизирует продажи", () => {
  const got = C.extractEmails("foo@sentry.io logo@example.com jan@ticon.pl biuro@ticon.pl x@w3.org");
  eq(got[0], "biuro@ticon.pl", "ролевой адрес вперёд");
  ok(!got.some((e) => e.includes("sentry")), "sentry должен быть отфильтрован");
  ok(!got.some((e) => e.includes("w3.org")), "w3.org должен быть отфильтрован");
});
t("extractPhones: нормализует польские номера", () => {
  const got = C.extractPhones("tel. +48 75 615 20 30, kom. 534 693 566");
  ok(got.includes("+48 756 152 030"), "стационарный: " + JSON.stringify(got));
  ok(got.includes("+48 534 693 566"), "мобильный: " + JSON.stringify(got));
});
t("extractPhones: отбрасывает мусор", () => {
  eq(C.extractPhones("000000000 111111111 12345"), []);
});
t("extractNips: берёт только валидные", () => {
  eq(C.extractNips("NIP: 611-219-15-40"), ["6112191540"]);
  eq(C.extractNips("NIP 5214027649"), []);
});
t("extractRegon", () => {
  eq(C.extractRegon("REGON: 525821420"), "525821420");
});
t("extractContactPerson: по должности", () => {
  const got = C.extractContactPerson("Kierownik sprzedazy Anna Nowak, tel...");
  ok(got.includes("Nowak"), "получено: " + got);
});

/* ============ 3. HTML ============ */
const FIX = [
  "<!DOCTYPE html><html><head><title>Hurtownia Wezy TEST</title>",
  '<meta name="description" content="Weze przemyslowe, zlaczki, opaski">',
  "</head><body>",
  '<a href="/kontakt">Kontakt</a><a href="/oferta">Oferta</a><a href="https://obcy.pl/kontakt">X</a>',
  "<p>NIP: 611-219-15-40</p><p>REGON: 123456789</p>",
  "<p>biuro@intertech.info.pl</p><p>tel. +48 75 615 20 30</p>",
  "<script>var x=1;</script><style>.a{color:red}</style>",
  "</body></html>"
].join("");

t("htmlToText: вырезает script и style", () => {
  const txt = C.htmlToText(FIX);
  ok(!txt.includes("var x=1"), "script не вырезан");
  ok(!txt.includes("color:red"), "style не вырезан");
  ok(txt.includes("biuro@intertech.info.pl"), "почта потеряна");
});
t("extractTitle / extractMetaDescription", () => {
  eq(C.extractTitle(FIX), "Hurtownia Wezy TEST");
  eq(C.extractMetaDescription(FIX), "Weze przemyslowe, zlaczki, opaski");
});
t("findInternalLinks: только свой домен", () => {
  const links = C.findInternalLinks(FIX, "https://test.pl/");
  ok(links.some((l) => l.endsWith("/kontakt")), "нет /kontakt");
  ok(links.some((l) => l.endsWith("/oferta")), "нет /oferta");
  ok(!links.some((l) => l.includes("obcy.pl")), "чужой домен просочился");
});
t("decodeEntities", () => {
  eq(C.decodeEntities("A&nbsp;B&amp;C"), "A B&C");
});

/* ============ 4. Нормализация ============ */
t("normalizeDomain", () => {
  eq(C.normalizeDomain("https://WWW.Ticon.PL/sklep?a=1"), "ticon.pl");
  eq(C.normalizeDomain(""), "");
});
t("toUrl", () => {
  eq(C.toUrl("ticon.pl"), "https://ticon.pl");
  eq(C.toUrl("http://ticon.pl"), "http://ticon.pl");
});
t("normalizeCompanyName: срезает правовую форму", () => {
  eq(C.normalizeCompanyName("TOBI Polska sp. z o.o."), "tobi polska");
  eq(C.normalizeCompanyName("KONTAKT S.A."), "kontakt");
});

/* ============ 5. CSV ============ */
t("toCsv: BOM, точка с запятой, CRLF, точные колонки", () => {
  const csv = C.toCsv([{ name: "A", city: "Warszawa" }], C.CSV_COLUMNS, ";");
  ok(csv.startsWith("\ufeff"), "нет BOM");
  const head = csv.replace(/^\ufeff/, "").split("\r\n")[0];
  eq(head, "name;nip;city;address;industry;website;contact_person;email;phone;source;notes");
});
t("CSV: экранирование кавычек и разделителя", () => {
  eq(C.csvEscape('a;b', ";"), '"a;b"');
  eq(C.csvEscape('say "hi"', ";"), '"say ""hi"""');
  eq(C.csvEscape("plain", ";"), "plain");
});
t("CSV: round-trip сохраняет данные", () => {
  const rows = [
    { name: "Firma; z średniki", nip: "6112191540", city: "Piła", address: "", industry: "",
      website: "https://a.pl", contact_person: "", email: "a@a.pl", phone: "", source: "CEIDG",
      notes: 'cytat "test"' }
  ];
  const back = C.parseCsv(C.toCsv(rows, C.CSV_COLUMNS, ";")).rows;
  eq(back.length, 1);
  eq(back[0].name, "Firma; z średniki");
  eq(back[0].notes, 'cytat "test"');
  eq(back[0].nip, "6112191540");
});
t("parseCsv: автоопределение разделителя и BOM", () => {
  eq(C.parseCsv("\ufeffa,b\r\n1,2").rows[0], { a: "1", b: "2" });
  eq(C.parseCsv("a;b\r\n1;2").rows[0], { a: "1", b: "2" });
});

/* ============ 6. Дедупликация ============ */
t("dedupeKey: NIP важнее домена", () => {
  eq(C.dedupeKey({ nip: "6112191540", website: "x.pl" }), "nip:6112191540");
  eq(C.dedupeKey({ website: "https://www.X.pl/a" }), "dom:x.pl");
});
t("dedupeLeads: склеивает по домену и дополняет поля", () => {
  const out = C.dedupeLeads([
    { name: "A", website: "https://a.pl", email: "a@a.pl", source: "CEIDG" },
    { name: "A", website: "http://www.a.pl/kontakt", phone: "+48 111 222 333", source: "Google Maps" }
  ]);
  eq(out.length, 1, "дубли не склеились");
  eq(out[0].email, "a@a.pl");
  eq(out[0].phone, "+48 111 222 333");
  ok(out[0].source.includes("CEIDG") && out[0].source.includes("Google Maps"), "источники: " + out[0].source);
});
t("dedupeLeads: разные компании не склеиваются", () => {
  eq(C.dedupeLeads([
    { name: "A", website: "https://a.pl" },
    { name: "B", website: "https://b.pl" }
  ]).length, 2);
});

/* ============ 7. Классификатор по правилам ============ */
const case_ = (text, name) => C.classifyByRules({ name: name || "Firma", text });

t("Правила → A2: продаёт шланги, пищевого силикона нет", () => {
  const r = case_("Hurtownia wezy przemyslowych. Oferta: weze, zlaczki, opaski. Sklep internetowy, sprzedaz hurtowa i detaliczna.");
  eq(r.tier, "A2", r.dlaczego);
});
t("Правила → A1: уже есть пищевой силикон", () => {
  const r = case_("Hurtownia. Oferta: weze silikonowe spozywcze do kontaktu z zywnoscia, atest PZH, zlaczki. Sklep internetowy.");
  eq(r.tier, "A1", r.dlaczego);
});
t("Правила → X: фарма и медицина", () => {
  const r = case_("Dystrybucja wyrobow medycznych, sprzet laboratoryjny dla szpitali, ISO 13485.");
  eq(r.tier, "X", r.dlaczego);
});
t("Правила → X: производитель силиконовых шлангов", () => {
  const r = case_("Producent wezy silikonowych. Produkcja wezy spozywczych, wytlaczanie silikonu, wulkanizacja.");
  eq(r.tier, "X", r.dlaczego);
});
t("Правила → A2: производит ДРУГИЕ шланги, но держит магазин (кейс RONDO 2)", () => {
  const r = case_("Producent wezy wentylacyjnych. Sklep internetowy i hurtownia. Oferta: weze, zlaczki, opaski, przewody.");
  eq(r.tier, "A2", "не должен попасть в X: " + r.dlaczego);
});
t("Правила → D: завод и конечный потребитель", () => {
  const r = case_("Produkcja napojow i rozlew. Nasza mleczarnia posiada nowoczesne linie produkcyjne.");
  eq(r.tier, "D", r.dlaczego);
});
t("Правила → C: смежный канал", () => {
  const r = case_("Hurtownia wyposazenia dla gastronomii. Sklep: czesci zamienne, serwis maszyn, uszczelnienia.");
  eq(r.tier, "C", r.dlaczego);
});
t("Правила → B: данных почти нет", () => {
  const r = C.classifyByRules({ name: "ABC" });
  eq(r.tier, "B", r.dlaczego);
  ok(r.confidence <= 30, "уверенность должна быть низкой");
});
t("Классификатор всегда возвращает полный объект", () => {
  const r = case_("cokolwiek tekst o firmie handlowej ktory jest wystarczajaco dlugi");
  ok(C.TIERS[r.tier], "невалидный tier: " + r.tier);
  ok(typeof r.dlaczego === "string" && r.dlaczego.length > 0, "нет обоснования");
  ok(typeof r.nastepny_krok === "string" && r.nastepny_krok.length > 0, "нет следующего шага");
});

/* ============ 8. Ответы ИИ ============ */
t("parseAiJson: markdown-обёртка и хвостовая запятая", () => {
  eq(C.parseAiJson('```json\n{"tier":"A2"}\n```').tier, "A2");
  eq(C.parseAiJson('Вот ответ: {"tier":"B",}').tier, "B");
  eq(C.parseAiJson("мусор без json"), null);
});
t("sanitizeAiResult: чинит tier и зажимает confidence", () => {
  const r = C.sanitizeAiResult({ tier: "tier a2", confidence: 999, dlaczego: "x", nastepny_krok: "y" });
  eq(r.tier, "A2");
  eq(r.confidence, 100);
  eq(r.engine, "ai");
});
t("sanitizeAiResult: мусор отвергается", () => {
  eq(C.sanitizeAiResult({ tier: "Z" }), null);
  eq(C.sanitizeAiResult(null), null);
});
t("buildAiRequest: openai-стиль", () => {
  const { url, init } = C.buildAiRequest("groq", "", "KEY123", "sys", "usr");
  ok(url.includes("api.groq.com"), url);
  eq(init.headers.Authorization, "Bearer KEY123");
  const b = JSON.parse(init.body);
  eq(b.model, "llama-3.3-70b-versatile");
  eq(b.messages.length, 2);
});
t("buildAiRequest: gemini-стиль кладёт ключ в URL", () => {
  const { url, init } = C.buildAiRequest("gemini", "", "KEY123", "sys", "usr");
  ok(url.includes("gemini-2.0-flash:generateContent?key=KEY123"), url);
  ok(!init.headers.Authorization, "gemini не должен слать Authorization");
  eq(JSON.parse(init.body).contents[0].parts[0].text, "usr");
});
t("buildAiRequest: custom берёт свой URL", () => {
  const { url } = C.buildAiRequest("custom", "m", "K", "s", "u", "https://my.server/v1/chat/completions");
  eq(url, "https://my.server/v1/chat/completions");
});
t("readAiResponse: оба формата", () => {
  eq(C.readAiResponse("groq", { choices: [{ message: { content: "hi" } }] }), "hi");
  eq(C.readAiResponse("gemini", { candidates: [{ content: { parts: [{ text: "hi" }] } }] }), "hi");
  eq(C.readAiResponse("groq", {}), "");
});
t("applyHardRules: фарма принудительно в X", () => {
  eq(applyHardRules({ tier: "A1", is_pharma: true, dlaczego: "" }).tier, "X");
});
t("applyHardRules: производитель пищевого силикона в X", () => {
  eq(applyHardRules({ tier: "A1", is_hose_manufacturer: true, has_food_silicone: true }).tier, "X");
});
t("applyHardRules: производитель БЕЗ пищевого силикона остаётся", () => {
  eq(applyHardRules({ tier: "A2", is_hose_manufacturer: true, has_food_silicone: false }).tier, "A2");
});

/* ============ 9. Мапперы источников ============ */
t("mapCeidg: собирает адрес, владельца и сайт", () => {
  const l = ST.mapCeidg({
    nazwa: "TEST HURTOWNIA", nip: "6112191540",
    adresDzialalnosci: { ulica: "Testowa", budynek: "5", miasto: "Warszawa", kod: "00-001" },
    wlasciciel: { imie: "Jan", nazwisko: "Kowalski" },
    www: "test-hurtownia.pl", pkd: ["4674Z"]
  });
  eq(l.name, "TEST HURTOWNIA");
  eq(l.nip, "6112191540");
  eq(l.city, "Warszawa");
  eq(l.address, "Testowa 5, 00-001 Warszawa");
  eq(l.website, "https://test-hurtownia.pl");
  eq(l.contact_person, "Jan Kowalski");
  eq(l.source, "CEIDG");
});
t("mapPlace: вытаскивает город из адреса", () => {
  const l = ST.mapPlace({
    displayName: { text: "TICON" },
    formattedAddress: "ul. Test 1, 61-001 Poznan, Polska",
    websiteUri: "https://ticon.pl", nationalPhoneNumber: "61 818 72 34"
  });
  eq(l.name, "TICON");
  eq(l.city, "Poznan");
  eq(l.source, "Google Maps");
});
t("mapOsm: читает теги", () => {
  const l = ST.mapOsm({ tags: {
    name: "HYDRON", website: "https://hydron.com.pl",
    "addr:city": "Pila", "addr:street": "Wysoka", "addr:housenumber": "3", shop: "trade"
  } });
  eq(l.name, "HYDRON");
  eq(l.city, "Pila");
  eq(l.address, "Wysoka 3, Pila");
  eq(l.source, "OpenStreetMap");
});
t("overpassQuery: экранирует кавычки", () => {
  const q = ST.overpassQuery('we"z', 'War"szawa');
  ok(!q.includes('we"z'), "кавычка не экранирована");
  ok(q.includes("[out:json]"), "нет заголовка Overpass");
});

/* ============ 10. Эндпоинты на моках ============ */
await ta("/api/search: без токена CEIDG — понятная ошибка", async () => {
  const res = mockRes();
  await searchHandler(mockReq({ source: "ceidg", pkd: "4674Z" }), res);
  eq(res.payload.ok, false);
  ok(res.payload.error.includes("токен"), res.payload.error);
});
await ta("/api/search: неизвестный источник → 400", async () => {
  const res = mockRes();
  await searchHandler(mockReq({ source: "что-то" }), res);
  eq(res.statusCode, 400);
});
await ta("/api/search: GET отклоняется", async () => {
  const res = mockRes();
  await searchHandler(mockReq({}, "GET"), res);
  eq(res.statusCode, 405);
});
await ta("/api/search: CEIDG на моке возвращает лиды", async () => {
  mockFetch(async () => resp({ firmy: [{
    nazwa: "HURT TEST", nip: "6112191540",
    adresDzialalnosci: { miasto: "Warszawa", ulica: "Prosta", budynek: "1" },
    www: "hurt-test.pl", pkd: ["4674Z"]
  }], count: 1 }));
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "ceidg", pkd: "4674Z", ceidgToken: "T" }), res);
    eq(res.payload.ok, true);
    eq(res.payload.leads.length, 1);
    eq(res.payload.leads[0].name, "HURT TEST");
  } finally { restoreFetch(); }
});
await ta("/api/search: Places на моке", async () => {
  mockFetch(async () => resp({ places: [{
    displayName: { text: "SKLEP TECHNICZNY" },
    formattedAddress: "ul. A 1, 00-001 Warszawa, Polska",
    websiteUri: "https://sklep.pl"
  }] }));
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "places", query: "hurtownia", placesKey: "K" }), res);
    eq(res.payload.ok, true);
    eq(res.payload.leads[0].name, "SKLEP TECHNICZNY");
  } finally { restoreFetch(); }
});
await ta("/api/search: Places 403 → подсказка про Places API (New)", async () => {
  mockFetch(async () => resp("forbidden", { status: 403, ct: "text/plain" }));
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "places", query: "x", placesKey: "K" }), res);
    eq(res.payload.ok, false);
    ok(res.payload.error.includes("Places API"), res.payload.error);
  } finally { restoreFetch(); }
});
await ta("/api/search: Overpass падает на запасной сервер", async () => {
  let calls = 0;
  mockFetch(async () => {
    calls++;
    if (calls === 1) throw new Error("timeout");
    return resp({ elements: [{ tags: { name: "OSM FIRMA", website: "https://osm.pl" } }] });
  });
  try {
    const res = mockRes();
    await searchHandler(mockReq({ source: "overpass", query: "wez" }), res);
    eq(res.payload.ok, true);
    eq(res.payload.leads[0].name, "OSM FIRMA");
    eq(calls, 2, "должен быть ретрай на второй сервер");
  } finally { restoreFetch(); }
});

await ta("/api/enrich: читает сайт и собирает контакты", async () => {
  mockFetch(async (url) => resp(FIX, { ct: "text/html", url: String(url) }));
  try {
    const res = mockRes();
    await enrichHandler(mockReq({ items: [{ website: "https://test.pl" }] }), res);
    const r = res.payload.results[0];
    eq(r.ok, true, r.error);
    eq(r.title, "Hurtownia Wezy TEST");
    eq(r.emails[0], "biuro@intertech.info.pl");
    eq(r.nips[0], "6112191540");
    ok(r.phones.length > 0, "телефон не найден");
    ok(r.pagesRead.length >= 2, "не зашёл на страницу контактов");
  } finally { restoreFetch(); }
});
await ta("/api/enrich: мёртвый сайт не роняет пачку", async () => {
  mockFetch(async () => { throw new Error("ECONNREFUSED"); });
  try {
    const res = mockRes();
    await enrichHandler(mockReq({ items: [{ website: "https://dead.pl" }] }), res);
    eq(res.payload.ok, true);
    eq(res.payload.results[0].ok, false);
    ok(res.payload.results[0].error.length > 0);
  } finally { restoreFetch(); }
});

await ta("/api/classify: без ключа работает по правилам", async () => {
  const res = mockRes();
  await classifyHandler(mockReq({
    lead: { name: "H", text: "Hurtownia wezy przemyslowych. Sklep internetowy, oferta: weze, zlaczki, opaski." },
    ai: { enabled: false }
  }), res);
  eq(res.payload.engine, "rules");
  eq(res.payload.result.tier, "A2");
});
await ta("/api/classify: с ИИ на моке", async () => {
  mockFetch(async () => resp({ choices: [{ message: { content:
    '{"tier":"A2","confidence":90,"industry":"Hurtownia techniczna","dlaczego":"Sprzedaje weze","nastepny_krok":"Zadzwonic","sells_hoses":true,"has_food_silicone":false,"is_hose_manufacturer":false,"is_pharma":false}'
  } }] }));
  try {
    const res = mockRes();
    await classifyHandler(mockReq({
      lead: { name: "H", text: "Hurtownia wezy" },
      ai: { enabled: true, provider: "groq", apiKey: "K" }
    }), res);
    eq(res.payload.engine, "ai");
    eq(res.payload.result.tier, "A2");
    eq(res.payload.result.confidence, 90);
  } finally { restoreFetch(); }
});
await ta("/api/classify: ИИ говорит A1 + фарма → жёсткое правило даёт X", async () => {
  mockFetch(async () => resp({ choices: [{ message: { content:
    '{"tier":"A1","confidence":80,"dlaczego":"Sprzedaje weze medyczne","nastepny_krok":"x","is_pharma":true}'
  } }] }));
  try {
    const res = mockRes();
    await classifyHandler(mockReq({ lead: { name: "MED" }, ai: { enabled: true, provider: "groq", apiKey: "K" } }), res);
    eq(res.payload.result.tier, "X");
  } finally { restoreFetch(); }
});
await ta("/api/classify: ИИ упал → падаем на правила, лид не теряется", async () => {
  mockFetch(async () => resp("rate limited", { status: 429, ct: "text/plain" }));
  try {
    const res = mockRes();
    await classifyHandler(mockReq({
      lead: { name: "H", text: "Hurtownia wezy przemyslowych. Sklep internetowy, oferta: weze, zlaczki, opaski." },
      ai: { enabled: true, provider: "groq", apiKey: "K" }
    }), res);
    eq(res.payload.ok, true);
    eq(res.payload.engine, "rules");
    eq(res.payload.result.tier, "A2");
    ok(res.payload.warning.includes("429"), res.payload.warning);
    ok(res.payload.result.dlaczego.includes("ИИ недоступен"), "нет честной пометки");
  } finally { restoreFetch(); }
});

/* ============ 11. Синхрон констант сервер ↔ браузер ============ */
t("Колонки CSV совпадают с форматом CRM пользователя", () => {
  eq(C.CSV_COLUMNS, ["name", "nip", "city", "address", "industry", "website",
    "contact_person", "email", "phone", "source", "notes"]);
  eq(APP.CSV_COLUMNS, C.CSV_COLUMNS, "браузер расходится с сервером");
});
t("PKD-пресеты синхронны", () => {
  eq(APP.PKD_PRESETS.map((p) => p.code), C.PKD_PRESETS.map((p) => p.code));
  eq(APP.PKD_PRESETS.map((p) => p.dotted), C.PKD_PRESETS.map((p) => p.dotted));
  eq(APP.PKD_PRESETS.map((p) => !!p.core), C.PKD_PRESETS.map((p) => !!p.core));
});
t("Поисковые запросы синхронны", () => eq(APP.QUERY_PRESETS, C.QUERY_PRESETS));
t("Воеводства синхронны", () => {
  eq(APP.VOIVODESHIPS.map((v) => v.slug), C.VOIVODESHIPS.map((v) => v.slug));
  eq(APP.VOIVODESHIPS.map((v) => v.city), C.VOIVODESHIPS.map((v) => v.city));
  eq(APP.VOIVODESHIPS.length, 16);
});
t("Список провайдеров ИИ синхронен", () => {
  eq(Object.keys(APP.AI_PROVIDERS), Object.keys(C.AI_PROVIDERS));
  for (const k of Object.keys(C.AI_PROVIDERS)) {
    eq(APP.AI_PROVIDERS[k].model, C.AI_PROVIDERS[k].defaultModel, "модель " + k);
  }
});
t("Функции браузера ведут себя как серверные", () => {
  for (const n of ["5214027648", "6112191540", "5214027649", "111"]) {
    eq(APP.isValidNip(n), C.isValidNip(n), "isValidNip " + n);
  }
  eq(APP.normalizeDomain("https://WWW.A.pl/x"), C.normalizeDomain("https://WWW.A.pl/x"));
  eq(APP.dedupeKey({ website: "https://a.pl" }), C.dedupeKey({ website: "https://a.pl" }));
});

/* ============ 12. Экспорт в CRM ============ */
t("buildCrmRows: только нужные тиры и ровно 11 колонок", () => {
  const leads = [
    { name: "A2", tier: "A2", confidence: 88, dlaczego: "powod", nastepny_krok: "krok" },
    { name: "B", tier: "B", confidence: 50 },
    { name: "X", tier: "X", confidence: 90 }
  ];
  const ab = APP.buildCrmRows(leads, "AB");
  eq(ab.length, 2, "режим AB должен отсеять X");
  eq(Object.keys(ab[0]), C.CSV_COLUMNS, "лишние колонки сломают импорт в CRM");
  ok(ab[0].notes.includes("TIER A2"), "тир потерян в notes: " + ab[0].notes);
  ok(ab[0].notes.includes("powod"), "обоснование потеряно");
  eq(APP.buildCrmRows(leads, "A").length, 1, "режим A");
  eq(APP.buildCrmRows(leads, "ALL").length, 3, "режим ALL");
});
t("Экспорт переживает польские буквы и разделители", () => {
  const rows = APP.buildCrmRows([{ name: "Węże i złącza; sp. z o.o.", tier: "A2", dlaczego: "a" }], "AB");
  const back = C.parseCsv(APP.toCsv(rows, C.CSV_COLUMNS, ";")).rows[0];
  eq(back.name, "Węże i złącza; sp. z o.o.");
});

/* ---------- итог ---------- */
console.log("");
if (fails.length) {
  console.log("ПРОВАЛЕНО: " + fails.length + "  |  Пройдено: " + pass + "\n");
  fails.forEach((f, i) => console.log("  " + (i + 1) + ") " + f));
  process.exit(1);
} else {
  console.log("Все тесты пройдены: " + pass);
  process.exit(0);
}
