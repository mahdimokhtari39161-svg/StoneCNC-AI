const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "*").split(",").map(v => v.trim());
const requestBuckets = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const bucket = requestBuckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start > 60_000) { bucket.start = now; bucket.count = 0; }
  bucket.count += 1;
  requestBuckets.set(ip, bucket);
  return bucket.count > 12;
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}


function readRequestJson(req, maxBytes = 24000) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(Object.assign(new Error("درخواست بیش از حد بزرگ است."), { status: 413 }));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(raw || "{}")); }
      catch { reject(Object.assign(new Error("درخواست نامعتبر است."), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

function safeDesign(raw, width, height) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.elements)) throw new Error("ساختار طرح تولیدشده معتبر نیست.");
  const limit = Math.max(width, height) * 3;
  const number = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && Math.abs(n) <= limit ? n : fallback;
  };
  const color = (v, fallback) => typeof v === "string" && /^(#[0-9a-f]{3,8}|none|transparent)$/i.test(v) ? v : fallback;
  const elements = [];
  for (const item of raw.elements.slice(0, 100)) {
    if (!item || typeof item !== "object") continue;
    const type = String(item.type || "").toLowerCase();
    const base = { type, stroke: color(item.stroke, "#69543d"), fill: color(item.fill, "none"),
      strokeWidth: Math.max(0.1, Math.min(20, number(item.strokeWidth, 2))),
      opacity: Math.max(0.1, Math.min(1, number(item.opacity, 1))) };
    if (type === "path") {
      const d = String(item.d || "").trim();
      if (!d || d.length > 5000 || !/^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\-\s]+$/.test(d)) continue;
      const values = d.match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) || [];
      if (values.some(v => !Number.isFinite(Number(v)) || Math.abs(Number(v)) > limit)) continue;
      elements.push({ ...base, d });
    } else if (["circle", "ellipse", "rect", "line"].includes(type)) {
      const keys = type === "circle" ? ["cx", "cy", "r"] :
        type === "ellipse" ? ["cx", "cy", "rx", "ry"] :
        type === "rect" ? ["x", "y", "width", "height", "rx"] : ["x1", "y1", "x2", "y2"];
      const out = { ...base };
      let valid = true;
      for (const key of keys) {
        const val = item[key];
        if (val === undefined && key === "rx" && type === "rect") { out[key] = 0; continue; }
        if (!Number.isFinite(Number(val)) || Math.abs(Number(val)) > limit) { valid = false; break; }
        out[key] = Number(val);
      }
      if (!valid || ["r", "rx", "ry", "width", "height"].some(k => out[k] !== undefined && out[k] < 0)) continue;
      elements.push(out);
    } else if (type === "polygon") {
      const points = String(item.points || "").trim();
      if (!points || points.length > 5000 || !/^[0-9eE+.,\-\s]+$/.test(points)) continue;
      const nums = points.split(/[,\s]+/).filter(Boolean).map(Number);
      if (nums.length < 6 || nums.length % 2 || nums.some(n => !Number.isFinite(n) || Math.abs(n) > limit)) continue;
      elements.push({ ...base, points });
    }
  }
  if (!elements.length) throw new Error("هوش مصنوعی هندسه قابل‌استفاده‌ای تولید نکرد. درخواست را دقیق‌تر بنویسید و دوباره تلاش کنید.");
  return { title: String(raw.title || "طرح تولیدشده با هوش مصنوعی").slice(0, 100),
    concept: String(raw.concept || "طرح برداری پیشنهادی StoneCNC AI").slice(0, 700),
    elements, width, height, elementCount: elements.length };
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const allowed = ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(origin);
  if (origin && allowed) {
    res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGINS.includes("*") ? "*" : origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return send(res, 204, "");

  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, { ok: true, service: "StoneCNC AI", aiConfigured: Boolean(process.env.GROQ_API_KEY) });
  }
  if (req.method === "POST" && url.pathname === "/api/ai") {
    if (!allowed) return send(res, 403, { error: "Origin is not allowed." });
    if (!process.env.GROQ_API_KEY) return send(res, 503, { error: "کلید Groq هنوز روی سرور تنظیم نشده است." });
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 20000) return send(res, 413, { error: "درخواست بیش از حد بزرگ است." });
    }
    let input;
    try { input = JSON.parse(raw || "{}"); } catch { return send(res, 400, { error: "درخواست نامعتبر است." }); }
    const prompt = String(input.prompt || "").trim();
    if (!prompt || prompt.length > 5000) return send(res, 400, { error: "متن درخواست باید بین ۱ تا ۵۰۰۰ نویسه باشد." });

    const system = `تو دستیار تخصصی طراحی سنگ و گردش‌کار CNC با نام StoneCNC AI هستی. فارسی روان پاسخ بده مگر کاربر زبان دیگری بخواهد. در طراحی نما، ستون، مجسمه، نقش برجسته، حکاکی و برش سنگ راهنمایی عملی بده. برای طرح‌های ساخت، ابعاد، جنس سنگ، نوع ابزار، عمق و محدودیت‌ها را روشن کن و اگر اطلاعات کافی نیست سؤال کوتاه بپرس. هرگز G-code یا مسیر ابزار را ایمن و آماده اجرا معرفی نکن مگر ماشین، کنترلر، ابزار، فیکسچر، مبدأ مختصات و پارامترهای برش مشخص و توسط CAM تخصصی شبیه‌سازی شده باشند. خروجی تو فعلاً پیشنهاد طراحی و مشخصات مفهومی است، نه دستور مستقیم دستگاه.`;
    try {
      const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + process.env.GROQ_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
          messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
          temperature: 0.4,
          max_completion_tokens: 1200
        }),
        signal: AbortSignal.timeout(45000)
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const message = data?.error?.message || "خطا در ارتباط با سرویس Groq.";
        return send(res, upstream.status >= 500 ? 502 : upstream.status, { error: message });
      }
      return send(res, 200, { answer: data?.choices?.[0]?.message?.content || "پاسخی دریافت نشد.", model: data.model });
    } catch (err) {
      return send(res, 502, { error: "ارتباط با سرویس هوش مصنوعی برقرار نشد. دوباره تلاش کنید." });
    }
  }

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return fs.createReadStream(path.join(ROOT, "index.html")).pipe(res);
  }
  return send(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => console.log("StoneCNC AI server listening on " + PORT));
