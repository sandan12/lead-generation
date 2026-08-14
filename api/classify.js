// Классификация лида под ICP SilvoTech. С ИИ или по правилам, если ключа нет.
import {
  jsonResponse, readBody, fetchWithTimeout,
  SYSTEM_PROMPT, buildUserPrompt, parseAiJson, sanitizeAiResult,
  buildAiRequest, readAiResponse, classifyByRules, buildSignals, AI_PROVIDERS
} from "./_lib/core.js";

export const config = { maxDuration: 30 };

async function classifyWithAi(lead, cfg) {
  const provider = String(cfg.provider || "groq");
  const apiKey = String(cfg.apiKey || "").trim();
  if (!apiKey) return { error: "Нет ключа ИИ" };

  const { url, init } = buildAiRequest(
    provider, cfg.model, apiKey, SYSTEM_PROMPT, buildUserPrompt(lead), cfg.baseUrl
  );

  let r;
  try {
    r = await fetchWithTimeout(url, init, 25000);
  } catch (e) {
    return { error: "ИИ не ответил: " + (e.message || "timeout") };
  }

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    let hint = "";
    if (r.status === 401) hint = " Ключ неверный.";
    if (r.status === 429) hint = " Лимит запросов — снизьте скорость в настройках.";
    if (r.status === 404) hint = " Модель не найдена — проверьте название модели.";
    return { error: "ИИ ошибка " + r.status + "." + hint + " " + t.slice(0, 180) };
  }

  const data = await r.json().catch(() => null);
  if (!data) return { error: "ИИ вернул не JSON" };
  const raw = readAiResponse(provider, data);
  const parsed = parseAiJson(raw);
  const clean = sanitizeAiResult(parsed, lead);
  if (!clean) return { error: "ИИ вернул неразборчивый ответ" };
  return { result: clean };
}

// Жёсткие бизнес-правила поверх ИИ: пользователь явно исключил фарму и производителей шлангов.
export function applyHardRules(result) {
  if (!result) return result;
  if (result.is_pharma && result.tier !== "X") {
    return Object.assign({}, result, {
      tier: "X",
      dlaczego: "Фарма/медицина — исключено по вашему правилу (там только тендеры). " + (result.dlaczego || ""),
      nastepny_krok: "Не звонить."
    });
  }
  if (result.is_hose_manufacturer && result.has_food_silicone && result.tier !== "X") {
    return Object.assign({}, result, {
      tier: "X",
      dlaczego: "Сам производит силиконовые пищевые шланги — прямой конкурент. " + (result.dlaczego || ""),
      nastepny_krok: "Не звонить."
    });
  }
  return result;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return jsonResponse(res, 405, { ok: false, error: "Нужен POST" });
  let body;
  try { body = await readBody(req); } catch { return jsonResponse(res, 400, { ok: false, error: "Плохой JSON" }); }

  const lead = body.lead || {};
  const ai = body.ai || {};
  const useAi = !!ai.enabled && !!String(ai.apiKey || "").trim();

  try {
    if (!useAi) {
      const r = classifyByRules(lead);
      return jsonResponse(res, 200, { ok: true, result: r, engine: "rules" });
    }
    const out = await classifyWithAi(lead, ai);
    if (out.error) {
      // Не теряем лид: падаем на правила и честно говорим об этом
      const r = classifyByRules(lead);
      r.dlaczego = "[ИИ недоступен, решено по правилам] " + r.dlaczego;
      return jsonResponse(res, 200, { ok: true, result: r, engine: "rules", warning: out.error });
    }
    const withRules = applyHardRules(out.result);
    withRules.signals = buildSignals(lead);
    return jsonResponse(res, 200, { ok: true, result: withRules, engine: "ai" });
  } catch (e) {
    const r = classifyByRules(lead);
    return jsonResponse(res, 200, { ok: true, result: r, engine: "rules", warning: String(e && e.message ? e.message : e) });
  }
}

// Проверка ключа из интерфейса
export const __test = { classifyWithAi, applyHardRules, AI_PROVIDERS };
