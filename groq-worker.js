const ALLOWED_ORIGIN = "https://kaito14625-stack.github.io";
const GROQ_MODEL = "openai/gpt-oss-120b";

function json(data, status, origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
  if (origin === ALLOWED_ORIGIN) {
    headers["Access-Control-Allow-Origin"] = ALLOWED_ORIGIN;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS, GET";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin !== ALLOWED_ORIGIN) {
      return json({ error: "Origin not allowed" }, 403, "");
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (request.method === "GET") {
      return json({ ok: true, service: "NEMU Groq Worker", model: GROQ_MODEL }, 200, origin);
    }

    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405, origin);
    }

    if (!env.GROQ_API_KEY) {
      return json({ error: "Worker secret GROQ_API_KEY is not configured" }, 503, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }

    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!message || message.length > 2000) {
      return json({ error: "Message must contain 1-2000 characters" }, 400, origin);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 40000);

    try {
      const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.GROQ_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            {
              role: "system",
              content: "あなたはNEMUという日本語AIコンパニオンです。ユーザーの質問に直接答え、自然で正確な日本語を使ってください。根拠のない断定や架空の出典を作らず、不明なことは不明と伝えてください。ユーザーの過去の会話や個人情報は与えられていません。"
            },
            { role: "user", content: message }
          ],
          max_completion_tokens: 600,
          reasoning_effort: "low",
          stream: false
        }),
        signal: controller.signal
      });

      const result = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const status = upstream.status === 429 ? 429 : 502;
        const detail = upstream.status === 429
          ? "Groq free-tier rate limit reached"
          : "Groq upstream request failed (" + upstream.status + ")";
        return json({ error: detail }, status, origin);
      }

      const reply = result?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) {
        return json({ error: "Groq returned an empty response" }, 502, origin);
      }

      return json({ reply: reply.trim(), model: result.model || GROQ_MODEL }, 200, origin);
    } catch (error) {
      const timedOut = error?.name === "AbortError";
      return json({ error: timedOut ? "Groq request timed out" : "Groq connection failed" }, 502, origin);
    } finally {
      clearTimeout(timeout);
    }
  }
};
