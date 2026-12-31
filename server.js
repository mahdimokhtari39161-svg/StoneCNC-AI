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
  if (!raw || typeof raw !== "object") throw new Error("ساختار طرح تولیدشده معتبر نیست.");
  const sourceElements = Array.isArray(raw.elements) ? raw.elements : (Array.isArray(raw.paths) ? raw.paths.map(d => ({ type: "path", d, stroke: raw.stroke || "#70543b", fill: "none", strokeWidth: raw.strokeWidth || 2, opacity: 1 })) : []);
  if (!sourceElements.length) throw new Error("هوش مصنوعی مسیر برداری تولید نکرد.");
  const limit = Math.max(width, height) * 3;
  const number = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && Math.abs(n) <= limit ? n : fallback;
  };
  const color = (v, fallback) => typeof v === "string" && /^(#[0-9a-f]{3,8}|none|transparent)$/i.test(v) ? v : fallback;
  const elements = [];
  for (const item of sourceElements.slice(0, 140)) {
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


function buildParametricOrnamentDesign(prompt, width, height, options = {}) {
  const text = String(prompt || "");
  const w = width, h = height, unit = Math.min(w, h) / 400;
  const cx = w / 2, cy = h / 2;
  const paths = [];
  const add = (d, strokeWidth = 2, stroke = "#70543b", fill = "none") => {
    if (d && d.length < 5000) paths.push({ type: "path", d, stroke, fill, strokeWidth, opacity: 1 });
  };
  const f = n => Number(n.toFixed(2));
  const point = (x, y) => f(x) + " " + f(y);
  const polar = (r, a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  const circle = (x, y, r) => {
    const k = r * 0.55228475;
    return "M " + point(x+r,y) + " C " + point(x+r,y+k) + " " + point(x+k,y+r) + " " + point(x,y+r) +
      " C " + point(x-k,y+r) + " " + point(x-r,y+k) + " " + point(x-r,y) +
      " C " + point(x-r,y-k) + " " + point(x-k,y-r) + " " + point(x,y-r) +
      " C " + point(x+k,y-r) + " " + point(x+r,y-k) + " " + point(x+r,y) + " Z";
  };
  const roundRect = (x, y, rw, rh, r) =>
    "M " + point(x+r,y) + " L " + point(x+rw-r,y) + " Q " + point(x+rw,y) + " " + point(x+rw,y+r) +
    " L " + point(x+rw,y+rh-r) + " Q " + point(x+rw,y+rh) + " " + point(x+rw-r,y+rh) +
    " L " + point(x+r,y+rh) + " Q " + point(x,y+rh) + " " + point(x,y+rh-r) +
    " L " + point(x,y+r) + " Q " + point(x,y) + " " + point(x+r,y) + " Z";
  const petal = (r0, rt, half, angle) => {
    const p0 = polar(r0, angle-half), p1 = polar(rt, angle);
    const p2 = polar(r0, angle+half), inner = polar(r0*.72, angle);
    const c1 = polar(r0+(rt-r0)*.45, angle-half*.92);
    const c2 = polar(rt*.9, angle-half*.2);
    const c3 = polar(rt*.9, angle+half*.2);
    const c4 = polar(r0+(rt-r0)*.45, angle+half*.92);
    return "M " + point(...p0) + " C " + point(...c1) + " " + point(...c2) + " " + point(...p1) +
      " C " + point(...c3) + " " + point(...c4) + " " + point(...p2) + " Q " + point(...inner) + " " + point(...p0) + " Z";
  };
  const star = (n, outer, inner, phase=0, ox=cx, oy=cy) => {
    const p = [];
    for (let i=0;i<n*2;i++) {
      const rr = i%2 ? inner : outer, a = phase+i*Math.PI/n;
      const q = [ox + Math.cos(a)*rr, oy + Math.sin(a)*rr];
      p.push(point(...q));
    }
    return "M " + p.join(" L ") + " Z";
  };
  const leaf = (mx,my,length,thickness,angle) => {
    const c=Math.cos(angle),s=Math.sin(angle);
    const tr=(u,v)=>[mx+u*c-v*s,my+u*s+v*c];
    const a=tr(-length/2,0), tip=tr(length/2,0), e=tr(-length*.20,thickness*.25);
    const c1=tr(-length*.08,-thickness*1.1),c2=tr(length*.22,-thickness*.95);
    const c3=tr(length*.22,thickness*.95),c4=tr(-length*.08,thickness*1.1);
    const vein1=tr(-length*.18,0),vein2=tr(length*.30,0);
    add("M " + point(...a) + " C " + point(...c1) + " " + point(...c2) + " " + point(...tip) +
      " C " + point(...c3) + " " + point(...c4) + " " + point(...e) + " Q " + point(...a) + " " + point(...a) + " Z",1.35);
    add("M " + point(...vein1) + " Q " + point(...tr(0,-thickness*.08)) + " " + point(...vein2),.9,"#9a744f");
  };

  const symmetry = options.symmetry === "radial8" ? 8 :
    options.symmetry === "radial16" ? 16 :
    options.symmetry === "radial12" ? 12 :
    options.symmetry === "bilateral" ? 2 :
    (/8\\s*پر|هشت.?پر|eight.?point/i.test(text) ? 8 : /16\\s*پر|شانزده.?پر|sixteen.?point/i.test(text) ? 16 : 12);
  const detailScale = options.detail === "balanced" ? .88 : options.detail === "intricate" ? 1.04 : 1;
  const r = Math.min(w*.29,h*.31) * (options.composition === "border" ? .66 : options.composition === "capital" ? .78 : 1) * detailScale;
  const marginX=w*.065, marginY=h*.075;
  add(roundRect(marginX,marginY,w-2*marginX,h-2*marginY,12*unit),2.6);
  add(roundRect(marginX+8*unit,marginY+8*unit,w-2*(marginX+8*unit),h-2*(marginY+8*unit),9*unit),1.35,"#9a744f");
  add(roundRect(marginX+16*unit,marginY+16*unit,w-2*(marginX+16*unit),h-2*(marginY+16*unit),6*unit),1.8);
  add(roundRect(marginX+23*unit,marginY+23*unit,w-2*(marginX+23*unit),h-2*(marginY+23*unit),5*unit),.85,"#9a744f");

  [r*.13,r*.34,r*.52,r*.73,r*.98,r*1.10].forEach((rr,i)=>add(circle(cx,cy,rr),i===4?1.7:1.05,i%2?"#9a744f":"#70543b"));
  add(star(symmetry,r*1.04,r*.88,-Math.PI/2),1.65);
  add(star(symmetry,r*.86,r*.70,-Math.PI/2+Math.PI/symmetry),1.15,"#9a744f");
  for(let i=0;i<symmetry;i++){
    const a=-Math.PI/2+i*2*Math.PI/symmetry;
    add(petal(r*.40,r*.96,Math.PI/symmetry*.48,a),1.75);
    add(petal(r*.20,r*.59,Math.PI/symmetry*.43,a+Math.PI/symmetry),1.25,"#9a744f");
    add(petal(r*.08,r*.34,Math.PI/symmetry*.40,a),1.05);
    const q1=polar(r*.76,a),q2=polar(r*1.08,a);
    add("M " + point(...q1) + " Q " + point(...polar(r*.94,a+0.06)) + " " + point(...q2),.8,"#9a744f");
  }
  add(circle(cx,cy,r*.25),1.5);
  add(star(8,r*.22,r*.13,Math.PI/8),1.35);
  add(circle(cx,cy,r*.075),1.2);

  const corners=[
    [marginX+36*unit,marginY+35*unit,Math.PI/4],
    [w-marginX-36*unit,marginY+35*unit,3*Math.PI/4],
    [w-marginX-36*unit,h-marginY-35*unit,-3*Math.PI/4],
    [marginX+36*unit,h-marginY-35*unit,-Math.PI/4]
  ];
  for(const [x,y,a] of corners){
    leaf(x,y,38*unit,9*unit,a);
    leaf(x+Math.cos(a)*15*unit,y+Math.sin(a)*15*unit,25*unit,6*unit,a+.8);
    leaf(x+Math.cos(a)*15*unit,y+Math.sin(a)*15*unit,25*unit,6*unit,a-.8);
    const p0=[x,y],p2=[x+Math.cos(a)*52*unit,y+Math.sin(a)*52*unit];
    add("M " + point(...p0) + " C " +
      point(x+Math.cos(a-1)*22*unit,y+Math.sin(a-1)*22*unit) + " " +
      point(x+Math.cos(a+1)*34*unit,y+Math.sin(a+1)*34*unit) + " " + point(...p2),1.45);
  }

  for(const side of [-1,1]){
    const x=cx+side*(w*.36), y=cy;
    add(circle(x,y,18*unit),1.2,"#9a744f");
    add(star(8,16*unit,10*unit,Math.PI/8,x,y),1);
    for(let j=0;j<3;j++){
      const sy=cy+(j-1)*42*unit;
      const sx=cx+side*(w*.32);
      add("M " + point(sx,sy) + " C " +
        point(sx-side*24*unit,sy-20*unit) + " " +
        point(sx-side*24*unit,sy+20*unit) + " " + point(sx,sy+28*unit) +
        " C " + point(sx+side*18*unit,sy+44*unit) + " " +
        point(sx+side*34*unit,sy+10*unit) + " " + point(sx+side*15*unit,sy),1.25);
      leaf(sx+side*18*unit,sy+12*unit,24*unit,6*unit,side>0?0:Math.PI);
    }
  }

  const title = options.composition === "arch" ? "قاب محرابی و قوس معماری — طرح پارامتریک" :
    options.composition === "capital" ? "سرستون تزئینی سنگی — طرح پارامتریک" :
    options.composition === "border" ? "حاشیه پیوسته سنگی — طرح پارامتریک" :
    options.style === "modern" ? "پنل هندسی مدرن — طرح پارامتریک" :
    options.style === "botanical" ? "اسلیمی گیاهی سنگی — طرح پارامتریک" :
    options.style === "classical" ? "قاب کلاسیک سنگی — طرح پارامتریک" :
    /اسلیمی|arabesque/i.test(text) ? "قاب سنگی اسلیمی و شمسه — طرح پارامتریک" : "شمسه و قاب معماری — طرح پارامتریک";
  return {
    title,
    concept: "طرح برداری پارامتریک با تقارن هندسی، شمسه چندلایه، حاشیه معماری و خوشه‌های اسلیمی؛ تولیدشده به‌عنوان جایگزین محلی هنگام نامعتبر بودن پاسخ هوش مصنوعی.",
    elements: paths,
    width,
    height,
    elementCount: paths.length
  };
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
    return send(res, 200, { ok: true, service: "StoneCNC AI", aiConfigured: Boolean(process.env.GROQ_API_KEY), model: process.env.GROQ_MODEL || "openai/gpt-oss-20b", designResponseMode: "compact_paths_json_server_validation", reasoningEffort: "low", maxCompletionTokens: 6800, parametricFallback: true });
  }

  if (req.method === "POST" && url.pathname === "/api/design") {
    const ip = req.socket.remoteAddress || "unknown";
    if (!allowed) return send(res, 403, { error: "Origin is not allowed." });
    if (rateLimited(ip)) return send(res, 429, { error: "تعداد درخواست‌ها زیاد است؛ یک دقیقه دیگر دوباره امتحان کنید." });
    if (!process.env.GROQ_API_KEY) return send(res, 503, { error: "کلید Groq هنوز روی سرور تنظیم نشده است." });
    let input;
    try { input = await readRequestJson(req, 24000); }
    catch (err) { return send(res, err.status || 400, { error: err.message || "درخواست نامعتبر است." }); }
    const prompt = String(input.prompt || "").trim();
    const width = Math.max(50, Math.min(20000, Number(input.width) || 600));
    const height = Math.max(50, Math.min(20000, Number(input.height) || 400));
    const mode = ["generate", "refine", "variation"].includes(input.mode) ? input.mode : "generate";
    const currentSvg = typeof input.currentSvg === "string" ? input.currentSvg.slice(0, 12000) : "";
    const optionInput = input.designOptions && typeof input.designOptions === "object" ? input.designOptions : {};
    const designOptions = {
      style: ["persian", "classical", "botanical", "modern", "minimal"].includes(optionInput.style) ? optionInput.style : "persian",
      composition: ["panel", "medallion", "arch", "capital", "border", "free"].includes(optionInput.composition) ? optionInput.composition : "panel",
      symmetry: ["auto", "radial8", "radial12", "radial16", "bilateral", "free"].includes(optionInput.symmetry) ? optionInput.symmetry : "auto",
      detail: ["balanced", "high", "intricate"].includes(optionInput.detail) ? optionInput.detail : "high"
    };
    const designGuides = {
      style: {
        persian: "Persian and Islamic ornament: accurate girih construction, interlaced stars, pointed rosettes, arabesque vines, palmettes and refined khatayi details.",
        classical: "Classical European ornament: architectural mouldings, acanthus leaves, restrained volutes, laurel details, balanced cartouches and classical proportion.",
        botanical: "Botanical arabesque: flowing continuous stems, natural leaf clusters, layered flowers, palmettes and organic rhythm; avoid mechanical repetition.",
        modern: "Modern geometric luxury: crisp geometry, controlled repetition, precise line hierarchy, generous negative space and contemporary architectural rhythm; avoid floral clichés.",
        minimal: "Minimal luxury: few but strong forms, refined proportions, very restrained ornament, broad negative space and deliberate line placement."
      },
      composition: {
        panel: "Rectangular architectural panel: establish an outer silhouette, inner mouldings, a focal center and balanced corner transitions.",
        medallion: "Central medallion composition: build the radial motif as the focal point, with secondary rings and carefully balanced surrounding ornament.",
        arch: "Arch or mihrab composition: build a true architectural arch silhouette with nested archivolts, spandrels and ornament that follows the curve.",
        capital: "Column capital or architectural component: prioritize vertical proportion, load-bearing visual structure, abacus, necking and coherent acanthus or geometric detailing.",
        border: "Decorative border or frieze: create a continuous horizontal/vertical band with repeatable modules, clear start/end transitions and no oversized central medallion.",
        free: "Free composition: follow the written brief and choose the most appropriate visual hierarchy without forcing a panel or medallion."
      },
      symmetry: {
        auto: "Infer the most appropriate symmetry from the written brief and composition.",
        radial8: "Use mathematically consistent eight-fold radial symmetry for the primary motif.",
        radial12: "Use mathematically consistent twelve-fold radial symmetry for the primary motif.",
        radial16: "Use mathematically consistent sixteen-fold radial symmetry for the primary motif.",
        bilateral: "Use precise bilateral mirror symmetry around the vertical center axis.",
        free: "Use controlled asymmetry with deliberate balance; do not impose radial symmetry."
      },
      detail: {
        balanced: "Detail level: balanced. Target 18–24 meaningful paths with a clean focal hierarchy and comfortable negative space.",
        high: "Detail level: high. Target 24–30 meaningful paths with refined secondary ornament and architectural finishing.",
        intricate: "Detail level: intricate. Target 28–34 meaningful paths with fine but readable carving detail; avoid clutter and tiny disconnected islands."
      }
    };
    const pathTarget = designOptions.detail === "balanced" ? "18 to 24" : designOptions.detail === "intricate" ? "28 to 34" : "24 to 30";

    if (!prompt || prompt.length > 2500) return send(res, 400, { error: "شرح طراحی باید بین ۱ تا ۲۵۰۰ نویسه باشد." });
    if (mode !== "generate" && !currentSvg) return send(res, 400, { error: "برای بهبود یا ایجاد تنوع، ابتدا یک طرح روی میز طراحی قرار دهید." });

    const system = [
      "You are a senior architectural ornament designer and stone-carving specialist for premium natural stone projects.",
      "Return one compact valid JSON object only: {title:string, concept:string, paths:string[]}. Do not use markdown, comments, code fences or extra keys.",
      "The paths array must contain approximately " + pathTarget + " distinct SVG path-data strings. Do not return objects for paths. Each path must use SVG path commands M,L,H,V,C,S,Q,T,A,Z and numeric coordinates only, fit inside the viewBox with a 4 percent margin, and remain under 1400 characters.",
      "Style direction: " + designGuides.style[designOptions.style],
      "Composition direction: " + designGuides.composition[designOptions.composition],
      "Symmetry direction: " + designGuides.symmetry[designOptions.symmetry],
      "Detail direction: " + designGuides.detail[designOptions.detail],
      "Treat the user's written request as the subject-specific brief. Do not replace a requested object with a generic rosette. Do not force a central medallion unless the user asks for one or it suits the selected composition.",
      "Design as a professional architectural drawing: clear silhouette, focal hierarchy, consistent spacing, graceful transitions, controlled line weights, balanced negative space and convincing ornamental flow.",
      "For organic ornament, use coherent stems that connect leaves and flowers; for geometric ornament, use precise construction and consistent angles; for architectural components, respect proportion and structural hierarchy.",
      "Avoid clip-art, icons, generic flower symbols, random repeated motifs, tangled paths, self-intersections, accidental overlaps, tiny detached islands and decoration without a compositional purpose.",
      "Use a restrained stone-carving palette such as #70543b, #9a744f or #4d443c. Usually set fill to none and express carving as clean vector strokes. Never draw a background.",
      "The concept must be a short Persian explanation of the design. The title must be Persian. Return complete JSON within the token budget."
    ].join("\n");
    const userPayload = {
      task: mode === "refine" ? "Redesign the supplied composition into a more refined and coherent premium stone ornament." :
        mode === "variation" ? "Create a distinctly different premium ornament while respecting the design brief." :
        "Create a complete original premium architectural stone ornament from scratch.",
      request: prompt,
      output_contract: "Return JSON with title, concept, and paths array only. Each paths item is one SVG path-data string.",
      canvas: { viewBox: "0 0 " + width + " " + height, width_mm: width, height_mm: height },
      material: String(input.material || "تراورتن").slice(0, 40),
      operation: String(input.operation || "حکاکی تزئینی").slice(0, 60),
      design_options: {
        style: designOptions.style,
        composition: designOptions.composition,
        symmetry: designOptions.symmetry,
        detail: designOptions.detail
      },
      current_design_svg_reference: currentSvg || null
    };
    try {
      const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + process.env.GROQ_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
          messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(userPayload) }],
          temperature: 0.68,
          reasoning_effort: "low",
          include_reasoning: false,
          max_completion_tokens: 6800
        }),
        signal: AbortSignal.timeout(60000)
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const message = data?.error?.message || "خطا در ارتباط با سرویس Groq.";
        const groqCode = data?.error?.code || null;
        console.error("[StoneCNC] Groq design request failed", { status: upstream.status, code: groqCode, message: String(message).slice(0, 400), model: process.env.GROQ_MODEL || "openai/gpt-oss-20b" });
        const capacityError = upstream.status === 413 || upstream.status === 429 ||
          /tokens per minute|\bTPM\b|Request too large|json_validate_failed/i.test(String(message) + " " + String(groqCode || ""));
        if (capacityError) {
          const fallback = buildParametricOrnamentDesign(prompt, width, height, designOptions);
          fallback.designOptions = designOptions;
          const warning = /tokens per minute|\bTPM\b|Request too large/i.test(String(message))
            ? "محدودیت حجم/سهمیه درخواست Groq فعال شد؛ موتور هندسی داخلی طرح جایگزین ساخت."
            : "پاسخ ساختاریافته Groq قابل‌اعتبارسنجی نبود؛ موتور هندسی داخلی طرح جایگزین ساخت.";
          return send(res, 200, { ok: true, design: fallback, model: "parametric-local", fallback: true, warning, upstreamCode: groqCode });
        }
        return send(res, upstream.status >= 500 ? 502 : upstream.status, { error: message, stage: "groq_api" });
      }
      const content = data?.choices?.[0]?.message?.content || "";
      let parsed;
      try {
        let clean = String(content).trim();
        clean = clean.replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "");
        try { parsed = JSON.parse(clean); }
        catch {
          const first = clean.indexOf("{"), last = clean.lastIndexOf("}");
          if (first < 0 || last <= first) throw new Error("پاسخ JSON پیدا نشد.");
          parsed = JSON.parse(clean.slice(first, last + 1));
        }
      } catch (parseError) {
        console.error("[StoneCNC] Groq returned non-JSON design content", { model: data.model || null, finishReason: data?.choices?.[0]?.finish_reason || null });
        const fallback = buildParametricOrnamentDesign(prompt, width, height, designOptions);
          fallback.designOptions = designOptions;
        return send(res, 200, { ok: true, design: fallback, model: "parametric-local", fallback: true, warning: "پاسخ متنی مدل JSON معتبر نبود؛ موتور هندسی داخلی طرح جایگزین ساخت." });
      }
      try {
        const design = safeDesign(parsed, width, height);
        design.designOptions = designOptions;
        console.log("[StoneCNC] Design generated", { model: data.model || null, elements: design.elementCount, mode });
        return send(res, 200, { ok: true, design, model: data.model });
      } catch (validationError) {
        console.error("[StoneCNC] Generated design failed geometry validation", { model: data.model || null, message: String(validationError.message).slice(0, 300) });
        const fallback = buildParametricOrnamentDesign(prompt, width, height, designOptions);
          fallback.designOptions = designOptions;
        return send(res, 200, { ok: true, design: fallback, model: "parametric-local", fallback: true, warning: "هندسه پاسخ Groq قابل استفاده نبود؛ موتور هندسی داخلی طرح پارامتریک ساخت." });
      }
    } catch (err) {
      return send(res, 502, { error: err.message || "ارتباط با سرویس هوش مصنوعی برقرار نشد." });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/ai") {
    if (!allowed) return send(res, 403, { error: "Origin is not allowed." });
    const ip = req.socket.remoteAddress || "unknown";
    if (rateLimited(ip)) return send(res, 429, { error: "تعداد درخواست‌ها زیاد است؛ یک دقیقه دیگر دوباره امتحان کنید." });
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
