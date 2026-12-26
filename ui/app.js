"use strict";
const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const svg = d => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 20 20"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s; };
const MAX = 120, S = { files: [], talk: [], busy: false, work: 0, ready: false, stop: null, run: 0, study: null };
const note = t => { $("note").textContent = t || ""; };

async function post(path, body, signal) {
  let r; try { r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }); }
  catch (e) { if (e.name === "AbortError") throw e; throw new Error("Clareal has stopped. Run start.command again."); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Something went wrong. Try again.");
  return r;
}

/* ---------- attachments ---------- */
const clean = t => t.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
function addCode(name, code) {
  code = clean(code); if (!code) return note("The file is empty.");
  const n = code.split("\n").length; S.files.push({ name, code, n, from: 1, to: Math.min(n, MAX) }); tray();
}
function addImage(file) {
  return new Promise(ok => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => { const k = Math.min(1, 1600 / Math.max(i.width, i.height)), c = el("canvas"); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      let d = c.toDataURL("image/png"); if (d.length > 4e6) d = c.toDataURL("image/jpeg", .9); S.files.push({ name: file.name || "picture", image: d }); tray(); ok(); };
    i.onerror = () => { URL.revokeObjectURL(u); note(`“${file.name}” cannot be opened. Try a PNG or JPG.`); ok(); };
    i.src = u;
  });
}
async function add(list) {
  note();
  for (const f of list) {
    if (S.files.length >= 5) { note("Up to 5 files in one message."); break; }
    if (f.type.startsWith("image/") && f.type !== "image/svg+xml") { if (S.files.filter(x => x.image).length >= 3) { note("Up to 3 pictures in one message."); continue; } await addImage(f); continue; }
    if (f.size > 200000) { note(`“${f.name}” is too large. Paste only the part you want to understand.`); continue; }
    const t = await f.text(); if (/\0|�/.test(t) || t.startsWith("%PDF")) { note(`“${f.name}” is not a text file. Clareal reads code, text and pictures.`); continue; }
    addCode(f.name, t);
  }
  $("msg").focus();
}
function tray() {
  $("tray").hidden = !S.files.length;
  $("tray").replaceChildren(...S.files.map((f, i) => {
    const c = el("div", f.image ? "chip pic" : "chip"), x = el("button"); x.type = "button"; x.append(svg("M5 5l10 10M15 5L5 15")); x.setAttribute("aria-label", "Remove " + f.name); x.onclick = () => { S.files.splice(i, 1); tray(); };
    if (f.image) { const im = el("img"); im.src = f.image; im.alt = f.name; c.append(im, x); return c; }
    const d = el("div"); d.append(el("b", "", f.name)); const s = el("small");
    if (f.n > MAX) { s.append("lines "); for (const k of ["from", "to"]) { const q = el("input"); q.type = "number"; q.min = 1; q.max = f.n; q.value = f[k]; q.setAttribute("aria-label", k === "from" ? "From line" : "To line"); q.onchange = () => { f[k] = Math.max(1, Math.min(f.n, +q.value || 1)); if (k === "from" && (f.to < f.from || f.to - f.from >= MAX)) f.to = Math.min(f.n, f.from + MAX - 1); if (k === "to" && (f.from > f.to || f.to - f.from >= MAX)) f.from = Math.max(1, f.to - MAX + 1); tray(); }; s.append(q, k === "from" ? " to " : ` of ${f.n}`); } }
    else s.textContent = f.n === 1 ? "1 line" : f.n + " lines";
    d.append(s); c.append(d, x); return c;
  }));
  const two = S.files.length === 2 && S.files.every(f => f.code); $("pair").hidden = !two; if (!two) $("compare").checked = false;
  ui();
}
const isCode = t => t.split("\n").length >= 4 && (t.match(/[{};=()<>\[\]]|^\s+(return|if|for|def)\b|^(import|def|class|function|const|let)\b/gm) || []).length >= t.split("\n").length * .6;

/* ---------- drawing ---------- */
const KW = new Set("const let var function return if else for while do switch case break continue new throw try catch finally class extends import from export default async await of in typeof instanceof yield void delete static public private protected interface type enum implements readonly as def elif lambda pass raise except with not and or is global nonlocal assert del fn pub mut impl struct use match loop func package go defer select".split(" "));
const LIT = new Set("null undefined true false this super None True False self nil".split(" "));
const PY = /(#.*$|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?)|(\b\d[\d_.]*(?:e[+-]?\d+)?\b)|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/gm;
const CL = /(\/\/.*$|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`(?:\\.|[^`\\])*`?)|(\b\d[\d_.]*(?:e[+-]?\d+)?n?\b)|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/gm;
function paint(text, py) { // a light tokenizer: comments, strings, numbers, keywords, calls
  const out = []; let at = 0;
  for (const m of text.matchAll(py ? PY : CL)) {
    if (m.index > at) out.push(text.slice(at, m.index)); at = m.index + m[0].length; const w = m[3] || m[4];
    const k = m[1] ? (/^(\/\/|\/\*|#)/.test(m[1]) ? "tc" : "ts") : m[2] ? "tn" : KW.has(w) ? "tk" : LIT.has(w) ? "tl" : m[3] ? "tf" : "";
    out.push(el("b", k || "ti", m[0]));
  }
  if (at < text.length) out.push(text.slice(at)); return out;
}
function card(name, rows, open) {
  const d = el("details", "file"), s = el("summary"), ol = el("ol", "lines"); d.open = open;
  const n = rows.filter(r => r.n).length, py = /\.(py|rb|sh|ya?ml|toml|r)$/i.test(name); s.append(svg("M6 3h5l4 4v10H6zM11 3v4h4"), el("b", "", name), el("span", "", n === 1 ? "1 line" : n + " lines"), svg("M6 8l4 4 4-4"));
  ol.append(...rows.map(r => { const li = el("li", r.kind); r.li = li; li.dataset.n = r.kind === "old" ? "" : r.n || ""; const t = el("span"); t.append(...paint(r.text, py)); li.append(el("i"), el("s", "", r.n || ""), t); return li; })); d.append(s, ol);
  d.mark = (ns, k) => ol.querySelectorAll("li").forEach((li, i) => { li.style.transitionDelay = Math.min(i, 24) * 22 + "ms"; setTimeout(() => li.style.transitionDelay = "", 900); if (li.dataset.n && ns.includes(+li.dataset.n) && !(li.classList.contains("done") && k === "seen")) { li.classList.remove("new", "seen", "done"); li.classList.add(k); } });
  d.show = n => { const li = ol.querySelector(`[data-n="${n}"]`); if (li) ol.scrollTop = li.offsetTop - ol.offsetTop - 40; };
  d.rows = rows; d.file = name; return d;
}
const rowsOf = f => f.code.split("\n").slice(f.from - 1, f.to).map((t, i) => ({ n: f.from + i, text: t, kind: "" }));
function words(p, t) { t.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).forEach(s => p.append(/^`.+`$/.test(s) ? el("code", "", s.slice(1, -1)) : /^\*\*.+\*\*$/.test(s) ? el("strong", "", s.slice(2, -2)) : s)); return p; }
function sentences(t) { // split after . ! ? … but never inside `code`
  const out = []; let a = 0, code = false;
  for (let i = 0; i < t.length; i++) { if (t[i] === "`") code = !code; else if (!code && /[.!?…]/.test(t[i])) { const m = t.slice(i + 1).match(/^["”“»)*]*\s+(?=[\p{Lu}\d`"„“«(*])/u); if (m && !/(^|\s)\d+$/.test(t.slice(a, i))) { i += m[0].length; out.push(t.slice(a, i + 1)); a = i + 1; } } }
  if (a < t.length) out.push(t.slice(a)); return out;
}
function inline(p, t) { sentences(t).forEach(x => { const gap = x.match(/\s*$/)[0]; p.append(words(el("span", "s"), x.trimEnd()), gap); }); return p; }
function prose(t) {
  const out = []; t.split(/(```[\s\S]*?(?:```|$))/).forEach(b => {
    if (b.startsWith("```")) { const p = el("pre"); p.append(el("code", "", b.replace(/^```\w*\n?/, "").replace(/\n?```$/, ""))); return out.push(p); }
    let list = null; b.split("\n").forEach(l => { if (!l.trim()) return; const m = l.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)/);
      if (m) { const k = m[1] ? "UL" : "OL"; if (!list || list.tagName !== k) { list = el(k.toLowerCase()); if (m[2]) list.start = +m[2]; out.push(list); } list.append(inline(el("li"), m[3])); }
      else { list = null; out.push(inline(el("p"), l.replace(/^#+\s*/, ""))); } });
  }); return out;
}
function flow(d) { const ol = el("ol", "flow"), a = d.split(/\s*-->\s*/).filter(Boolean); a.forEach((x, i) => { const li = el("li"); li.append(el("b", "s", x.replace(/^\[|\]$/g, ""))); if (i < a.length - 1) li.append(svg("M3 10h13M11 5l5 5-5 5")); ol.append(li); }); return ol; }
const box = $("scroll"); box.addEventListener("scroll", () => document.body.classList.toggle("scrolled", box.scrollTop > 4), { passive: true });
const near = () => box.scrollHeight - box.scrollTop - box.clientHeight < 120, down = () => { const w = S.study && S.study.side.parentNode; if (w && w !== $("log").lastChild) S.study.side.lastChild?.scrollIntoView({ block: "end" }); else box.scrollTop = box.scrollHeight; };
function say(cls) { const e = el("div", cls); (S.study ? S.study.side : $("log")).append(e); down(); return e; }
function ui() {
  document.body.classList.toggle("busy", !!S.stop); document.body.classList.toggle("think", S.busy || S.work > 0); const has = $("msg").value.trim() || S.files.length;
  $("send").disabled = S.stop ? false : S.busy || !S.ready || !has; $("send").setAttribute("aria-label", S.stop ? "Stop" : "Send"); $("send").title = S.stop ? "Stop" : "Send";
}
// the model is working on something outside the main chat (a view, the popup): the owl flaps too
async function working(fn) { S.work++; ui(); try { return await fn(); } finally { S.work--; ui(); } }
// a waiting line: a small owl reads along, a soft light runs over the words
function waiting(text, hint) {
  const p = el("p", "wait"), owl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  owl.setAttribute("viewBox", "5 4 54 56"); owl.setAttribute("class", "read"); owl.setAttribute("aria-hidden", "true");
  owl.innerHTML = '<path fill="#fff" d="M32 5C48 5 58 15 58 30C58 46 46 57 32 59C18 57 6 46 6 30C6 15 16 5 32 5Z"/><path fill="none" stroke="#000" stroke-width="2.8" stroke-linejoin="round" d="M32 18.8C27.2 12.2 12.2 13.4 12.2 27.8C12.2 38.6 22.4 45.8 32 50C41.6 45.8 51.8 38.6 51.8 27.8C51.8 13.4 36.8 12.2 32 18.8Z"/><path fill="#000" d="M32 32L34.8 38 32 43.5 29.2 38Z"/><g class="lid"><g class="look" fill="#000"><circle cx="23" cy="28.5" r="5.8"/><circle cx="41" cy="28.5" r="5.8"/><circle fill="#fff" cx="24.8" cy="26.6" r="1.8"/><circle fill="#fff" cx="42.8" cy="26.6" r="1.8"/></g></g>';
  // one line; with a hint it takes turns: "Thinking…", then what Clareal is doing, every few seconds
  const sh = el("span", "shine"), say = t => sh.replaceChildren(...[...t].map((c, i) => { const x = el("i", "", c); x.style.animationDelay = (i * .07) + "s"; return x; }));
  say(text); p.append(owl, sh);
  if (hint) {
    const all = [text, hint.replace(/[.…]*$/, "…")], calm = matchMedia("(prefers-reduced-motion: reduce)").matches; let n = 0;
    const tick = setInterval(() => {
      if (!p.isConnected) return clearInterval(tick);
      n = (n + 1) % all.length; if (calm) return say(all[n]);
      sh.animate([{ opacity: 1, filter: "blur(0)", transform: "none" }, { opacity: 0, filter: "blur(3px)", transform: "translateY(-4px)" }], { duration: 240, easing: "cubic-bezier(.23,1,.32,1)" }).onfinish = () => {
        say(all[n]); sh.animate([{ opacity: 0, filter: "blur(3px)", transform: "translateY(4px)" }, { opacity: 1, filter: "blur(0)", transform: "none" }], { duration: 420, easing: "cubic-bezier(.23,1,.32,1)" });
      };
    }, 10000);
  }
  return p;
}
function lock(b, stop) { S.busy = b; S.stop = b ? stop || null : null; ui(); }
const opts = () => ({ level: $("level").value, lang: $("lang").value }), say2 = (en, bg) => $("lang").value === "bg" ? bg : en;

/* ---------- code window beside the talk, linked both ways ---------- */
function study(views) {
  const w = el("section", "study"), codes = el("div", "codes"), side = el("div", "side"), st = { side, codes, rows: new Map(), links: [], pin: null, sel: new Set(), anchor: 0 }; codes.style.setProperty("--n", views.length);
  const plain = views.length === 1 && views[0].rows.every(r => r.n && !r.kind); let k = 0; // one ordinary file keeps its real line numbers
  views.forEach(v => v.rows.forEach(r => { k++; r.view = v; if (r.text === "…" && !r.n) return; r.id = plain ? r.n : k; r.li.dataset.id = r.id; r.li.setAttribute("role", "option"); r.li.setAttribute("aria-selected", "false"); r.li.tabIndex = st.rows.size ? -1 : 0; st.rows.set(r.id, r); }));
  views.forEach(v => { const ol = v.querySelector("ol"); ol.setAttribute("role", "listbox"); ol.setAttribute("aria-multiselectable", "true"); ol.setAttribute("aria-label", "Lines of code, " + v.file); });
  st.hint = el("p", "hint"); st.hint.hidden = true; const pick = el("div", "pick"), which = el("span"), go = el("button", "plain"), none = el("button", "later", "Clear"); go.type = none.type = "button"; pick.hidden = true; pick.append(which, go, none); codes.append(...views, st.hint, pick); w.append(codes, side); $("log").append(w);
  const light = h => {
    w.classList.toggle("lit", !!h);
    w.querySelectorAll(".hot").forEach(e => e.classList.remove("hot")); if (!h) return;
    h.ids.forEach(i => st.rows.get(i).li.classList.add("hot")); h.spans.forEach(e => e.classList.add("hot"));
  };
  const order = [...st.rows.keys()], spansOf = ids => st.links.filter(l => l.span.isConnected && l.ids.some(i => ids.includes(i))).map(l => l.span);
  const choose = ids => { // the chosen lines stay lit, together with the sentences about them
    st.sel = new Set(order.filter(i => ids.includes(i))); const a = [...st.sel], n = a.length; st.rows.forEach((r, i) => { r.li.classList.toggle("sel", st.sel.has(i)); r.li.setAttribute("aria-selected", st.sel.has(i)); });
    st.pin = n ? { ids: a, spans: spansOf(a) } : null; light(st.pin); pick.hidden = !n; st.hint.hidden = !!n || !st.links.length; if (!n) return;
    const t = place(st, a); which.textContent = n === 1 ? t[0].toUpperCase() + t.slice(1) : `${n} lines chosen`; go.textContent = n === 1 ? "Explain this line" : "Explain these lines";
  };
  const range = (a, b) => { const x = order.indexOf(a), y = order.indexOf(b); return order.slice(Math.min(x, y), Math.max(x, y) + 1); };
  st.choose = choose; none.onclick = () => choose([]);
  go.onclick = () => { const ids = [...st.sel], t = place(st, ids); zoom(st, ids.length === 1 ? `What does ${t} do?` : `What do ${t} do?`, ids, go, true); };
  const open = id => { st.anchor = id; choose([id]); zoom(st, `What does ${place(st, [id])} do?`, [id], st.rows.get(id).li, true); $("zoom").addEventListener("close", () => choose([]), { once: true }); }; // a plain click on a line
  const target = e => { const hk = e.target.closest?.(".side .hooked"); if (hk) return { ids: hk.lineIds, spans: [hk], from: "text" }; const a = e.target.closest?.(".codes li[data-id],.side .linked"); if (!a) return null;
    if (a.dataset.id) { const id = +a.dataset.id; return { ids: [id], spans: spansOf([id]), from: "code" }; }
    const l = st.links.find(l => l.span === a); return l && { ids: l.ids, spans: [a], from: "text" }; };
  const reach = h => { // bring the matching code into view inside its own window
    const li = h.ids.map(i => st.rows.get(i).li), ol = li[0].parentNode, d = ol.closest("details"); d.open = true; const o = ol.getBoundingClientRect(), a = li[0].getBoundingClientRect();
    if (a.top < o.top || a.bottom > o.bottom) ol.scrollTop += a.top - o.top - Math.max(0, (o.height - a.height * li.length) / 2);
    const c = codes.getBoundingClientRect(), b = li[0].getBoundingClientRect(); if (b.top < c.top || b.bottom > c.bottom) codes.scrollTop += b.top - c.top - c.height / 3;
  };
  w.addEventListener("pointerover", e => { if (e.pointerType === "touch") return; const h = target(e); light(h || st.pin); if (h && h.from === "text") reach(h); });
  w.addEventListener("pointerleave", () => light(st.pin));
  w.addEventListener("focusin", e => { const h = target(e); if (h && e.target.matches(":focus-visible")) { light(h); reach(h); } });
  w.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches(".side .s")) { e.preventDefault(); zoom(st, e.target.textContent.trim(), (st.links.find(l => l.span === e.target) || { ids: [] }).ids, e.target); } });
  w.addEventListener("focusout", () => light(st.pin));
  w.addEventListener("click", e => {
    const sel = getSelection(), drag = !sel.isCollapsed && String(sel), hit = e.target.closest(".side .s"); if (e.target.closest(".side .hooked,.vtabs")) return; if (hit) return drag ? null : zoom(st, hit.textContent.trim(), (st.links.find(l => l.span === hit) || { ids: [] }).ids, hit);
    if (drag && !e.shiftKey) { const ids = order.filter(i => sel.containsNode(st.rows.get(i).li, true)); if (ids.length && codes.contains(e.target)) { st.anchor = ids[0]; choose(ids); } return; } // dragged over: those lines, the text stays selected for copying
    const li = e.target.closest(".codes li[data-id]"); if (!li) return; const id = +li.dataset.id, has = st.sel.has(id);
    if (e.shiftKey && st.anchor) { sel.removeAllRanges(); choose(range(st.anchor, id)); }
    else if (e.metaKey || e.ctrlKey) { st.anchor = id; choose(has ? [...st.sel].filter(i => i !== id) : [...st.sel, id]); }
    else return open(id);
    if (!st.pin) return; const b = box.getBoundingClientRect(), top = b.top + (wide() ? 0 : codes.offsetHeight), at = st.pin.spans.map(x => x.getBoundingClientRect());
    if (at.length && !at.some(x => x.top >= top && x.bottom <= b.bottom)) box.scrollTop += at[at.length - 1].top - top - 32;
  });
  codes.addEventListener("mousedown", e => { if (e.shiftKey && e.target.closest("li[data-id]")) e.preventDefault(); });
  codes.addEventListener("keydown", e => {
    const li = e.target.closest("li[data-id]"); if (!li) return; const id = +li.dataset.id, d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); const n = order[order.indexOf(id) + d]; if (n == null) return; const x = st.rows.get(n).li; li.tabIndex = -1; x.tabIndex = 0; x.focus(); if (e.shiftKey) { if (!st.sel.size) st.anchor = id; choose(range(st.anchor, n)); } }
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (e.key === "Enter") return st.sel.size > 1 && st.sel.has(id) ? go.click() : open(id); st.anchor = id; choose(st.sel.has(id) ? [] : [id]); }
    else if (e.key === "Escape") choose([]);
  });
  st.add = (spans, ids) => { spans.forEach((span, i) => {
      st.links = st.links.filter(l => l.span !== span); span.classList.toggle("linked", !!ids[i].length); if (!ids[i].length) return span.removeAttribute("tabindex");
      span.tabIndex = 0; st.links.push({ span, ids: ids[i] }); });
    const on = new Set(st.links.flatMap(l => l.ids)); st.rows.forEach((r, id) => r.li.classList.toggle("linked", on.has(id)));
    if (st.sel.size) choose([...st.sel]); else st.hint.hidden = !st.links.length; st.hint.textContent = matchMedia("(hover:none)").matches ? "Tap a sentence or a line of code for a closer look." : "Click a sentence or a line of code for a closer look. Drag across lines to explain them together."; };
  views.forEach(v => { v.study = st; }); return st;
}
/* a sentence grows into a window: its lines of code and a longer explanation */
function place(st, ids) { // "line 4", "lines 2–5, 8", with the file when there are several
  const rows = ids.map(i => st.rows.get(i)), views = new Set(rows.map(r => r.view)), ns = rows.map(r => r.n), runs = [];
  if (views.size > 1 || ns.includes(null) || ns.includes(undefined)) return ids.length === 1 ? "the removed line" : "the chosen lines";
  ns.forEach(n => { const a = runs[runs.length - 1]; if (a && a[1] === n - 1) a[1] = n; else runs.push([n, n]); });
  return (ns.length === 1 ? "line " : "lines ") + runs.map(a => a[0] === a[1] ? a[0] : a[0] + "–" + a[1]).join(", ") + (st.codes.querySelectorAll(".file").length > 1 ? " in " + rows[0].view.file : "");
}
const ROLE = { bg: "\nАко редът е празен или е само скоба, кажи накратко каква роля има и кое затваря или разделя, без пример.", en: "\nIf the line is empty or only a bracket, say briefly what role it has and what it closes or separates, without an example." };
const ZOOM = {
  bg: (q, n) => `Обясни ми по-подробно това: „${q}“\n${n ? `Става дума за ${n}.\n` : ""}Обясни стъпка по стъпка какво точно прави кодът там: какво значи всяко име и всеки знак, който е важен, какво влиза и какво излиза. Дай един кратък пример с конкретни стойности. Накрая кажи защо това е нужно точно на това място. Опирай се само на показания код. Пиши на български, до 200 думи, в кратки абзаци, без заглавия.`,
  en: (q, n) => `Explain this in more detail: "${q}"\n${n ? `It is about ${n}.\n` : ""}Go step by step through what the code does there: what each important name and symbol means, what goes in and what comes out. Give one short example with concrete values. End with why it is needed at exactly this place. Rely only on the code shown. Write in English, up to 200 words, in short paragraphs, without headings.`
};
function zoom(st, q, ids, span, chosen) {
  const d = $("zoom"), body = $("zoombody"), run = S.run, lang = $("lang").value, all = [...st.rows.values()];
  const rows = ids.map(i => st.rows.get(i)), views = [...new Set(rows.map(r => r.view))], ol = el("ol", "lines"), shown = [], label = r => r.n ? "ред " + r.n : "махнатия ред";
  views.forEach(v => { let last = -1; v.rows.forEach((r, i) => { // the lines themselves, with two around them for context
    if (!v.rows.slice(Math.max(0, i - 2), i + 3).some(x => rows.includes(x))) return;
    if (last >= 0 && last !== i - 1) { const g = el("li", "gap"); g.append(el("i"), el("s"), el("span", "", "…")); ol.append(g); } last = i;
    const li = r.li.cloneNode(true); shown.push({ id: r.id, n: r.n, text: (r.kind === "new" ? "+ " : r.kind === "old" ? "- " : "") + r.text, clone: li }); li.className = (r.kind === "old" ? "old " : "") + (rows.includes(r) ? "hot" : ""); ["data-id", "role", "aria-selected", "tabindex"].forEach(k => li.removeAttribute(k)); ol.append(li); }); });
  $("zoomfile").textContent = views.length ? views.map(v => v.file).join(", ") : "Explanation"; $("zoomwhere").textContent = ids.length ? place(st, ids).replace(/ in .*$/, "") : "";
  $("zoomcode").replaceChildren(...(rows.length ? [ol] : [])); $("zoomtitle").textContent = q;
  if (!d.open) { d.showModal(); const hot = ol.querySelector(".hot"); if (hot) ol.scrollTop = Math.max(0, hot.offsetTop - ol.offsetTop - 50);
    if (!matchMedia("(prefers-reduced-motion:reduce)").matches) { const a = span.getBoundingClientRect(), b = d.getBoundingClientRect(), x = a.left + a.width / 2 - b.left - b.width / 2, y = a.top + a.height / 2 - b.top - b.height / 2;
      d.animate([{ transform: `translate(${x}px,${y}px) scale(${Math.max(.3, Math.min(.9, a.width / b.width))})`, opacity: 0 }, { opacity: 1, offset: .4 }, { transform: "none", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,0,0,1)" }); } }
  $("zoomscroll").scrollTop = 0; st.deep ||= new Map(); const key = q + "|" + ids + "|" + lang + "|" + $("level").value, det = el("div", "det");
  const code = (views.length ? views : [...new Set(all.map(r => r.view))]).map(v => "FILE: " + v.file + "\n" + v.rows.map(r => `${String(r.n || "").padStart(3)} | ${r.kind === "new" ? "+ " : r.kind === "old" ? "- " : ""}${r.text}`).join("\n")).join("\n\n");
  const hook = (e, n) => { const lis = shown.filter(x => x.n === n).map(x => x.clone); e.classList.add("hooked"); e.lis = lis; };
  body.replaceChildren(viewAs({ code, focus: q + (ids.length ? " (" + place(st, ids) + ")" : ""), base: () => [det], hook, after: (box, style) => { if (style === "simpler" && !box.firstChild.traced) { box.firstChild.traced = true; trace(box, ol, shown, st); } } }));
  if (st.deep.has(key)) { det.replaceChildren(...prose(st.deep.get(key))); return trace(det, ol, shown, st); }
  const ctl = new AbortController(); d.addEventListener("close", () => ctl.abort(), { once: true });
  const load = () => working(async () => {
    det.replaceChildren(waiting("Thinking…", "Writing a closer explanation")); let t = "";
    const exact = rows.slice(0, 12).map(r => (lang === "en" ? (r.n ? "line " + r.n : "the removed line") : label(r)) + ": `" + r.text.trim() + "`").join("; ");
    try {
      const res = await post("/api/chat", { ...opts(), messages: [{ role: "user", text: code + "\n\n" + ZOOM[lang](q, exact + (rows.length > 12 ? "; …" : "")) + (chosen ? ROLE[lang] : "") }] }, ctl.signal), rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value, { stream: true }); if (ctl.signal.aborted || run !== S.run) return; det.replaceChildren(...prose(t)); }
      if (!t) throw new Error("The answer was cut off."); st.deep.set(key, t); trace(det, ol, shown, st);
    } catch (e) { if (ctl.signal.aborted) return; const b = el("button", "plain", "Try again"); b.onclick = load; det.replaceChildren(el("p", "fail", e.message), b); }
  });
  load();
}
function shut() { const d = $("zoom"); if (!d.open || d.leaving) return; if (matchMedia("(prefers-reduced-motion:reduce)").matches) return d.close();
  d.leaving = true; d.classList.add("leaving"); d.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.97)" }], { duration: 140, easing: "cubic-bezier(.4,0,1,1)" }).finished.then(() => { d.leaving = false; d.classList.remove("leaving"); d.close(); }); }
$("zoom").addEventListener("cancel", e => { e.preventDefault(); shut(); });
$("zoom").addEventListener("click", e => { if (e.target === $("zoom")) shut(); }); $("zoomclose").onclick = shut;
/* ---------- inside the popup: every word that names something in the code lights it up, and the other way round ---------- */
const STOP = new Set("a an and or not in of for is to at by on as with this new type default use match go select do from case break delete void yield static public private interface enum package it its be are was were that the then than so but".split(" "));
const parts = t => t.replace(/([a-z\d])([A-Z])/g, "$1 $2").split(/[\s_$.-]+/).map(x => x.toLowerCase()).filter(x => x.length >= 3);
function trace(zone, ol, rows, st) {
  const toks = [...ol.querySelectorAll("li > span b:not(.tc)")], key = new Map(), add = (k, b) => { if (!k) return; if (!key.has(k)) key.set(k, new Set()); key.get(k).add(b); };
  toks.forEach(b => { const t = b.textContent, low = t.toLowerCase(); b.words = []; if (b.classList.contains("ts")) return add(t.replace(/^["'`]+|["'`]+$/g, "").toLowerCase(), b); add(low, b); parts(t).forEach(p => p !== low && add("~" + p, b)); });
  const find = (w, strict) => { const l = w.toLowerCase(); if (key.has(l)) return key.get(l); if (strict) return null; for (const k of [l.replace(/(es|s)$/, ""), l + "s"]) if (key.has(k)) return key.get(k); return l.length >= 4 ? key.get("~" + l) || key.get("~" + l.replace(/(es|s)$/, "")) : null; };
  const link = (node, set) => { node.classList.add("w"); node.toks = [...set]; node.toks.forEach(b => b.words.push(node)); };
  zone.querySelectorAll("code").forEach(c => { const set = new Set(); for (const m of c.textContent.matchAll(/[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|"[^"]*"|'[^']*'/g)) (find(m[0].replace(/^["']|["']$/g, ""), true) || []).forEach(b => set.add(b)); if (set.size) link(c, set); });
  const walk = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest("code,.w,button") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT }), texts = [];
  while (walk.nextNode()) texts.push(walk.currentNode);
  texts.forEach(n => {
    const bits = n.textContent.split(/([A-Za-z_$][\w$]*|\d+(?:\.\d+)?)/); if (bits.length < 2) return; let hit = false;
    const out = bits.map((x, i) => { if (!(i % 2) || STOP.has(x.toLowerCase()) || x.length < 2 && !/\d/.test(x)) return x; const set = find(x); if (!set) return x; hit = true; const w = el("span", "", x); link(w, set); return w; });
    if (hit) n.replaceWith(...out);
  });
  // sentences reach their lines too (asked of the model, as in the chat)
  const spans = [...zone.querySelectorAll(".s")].filter(x => /\p{L}{2}/u.test(x.textContent)).slice(0, 40);
  if (spans.length && rows.length) post("/api/link", { lines: rows.map(r => ({ id: r.id, text: r.text })), parts: spans.map(x => x.textContent) }).then(r => r.json()).then(r => {
    r.links.forEach((ids, i) => { const lis = ids.map(id => rows.find(x => x.id === id)).filter(Boolean).map(x => x.clone); if (lis.length) { spans[i].lines = lis; spans[i].classList.add("linked"); } });
  }).catch(() => {});
  zone.classList.add("ready");
}
function glow(on) { // light what belongs together inside the popup
  const d = $("zoom"); d.querySelectorAll(".on").forEach(e => e.classList.remove("on")); d.classList.toggle("tracing", !!on); if (!on) return;
  on.forEach(e => e.classList.add("on"));
}
$("zoom").addEventListener("pointerover", e => {
  if (e.pointerType === "touch") return; const w = e.target.closest("#zoombody .w"), b = e.target.closest("#zoomcode b"), s = e.target.closest("#zoombody .s.linked");
  const hk = e.target.closest("#zoombody .hooked"); if (hk) return glow([hk, ...hk.lis]);
  if (w) return glow([w, ...w.toks, ...new Set(w.toks.map(t => t.closest("li")))]);
  if (b && b.words && b.words.length) return glow([b, ...b.words, b.closest("li")]);
  if (s) return glow([s, ...s.lines]);
  glow(null);
});
$("zoom").addEventListener("pointerleave", () => glow(null));
$("zoom").addEventListener("click", e => { const w = e.target.closest("#zoombody .w,#zoombody .s.linked"); if (!w) return; const t = (w.toks || w.lines)[0]; if (t) t.scrollIntoView({ block: "nearest", inline: "nearest" }); glow(w.toks ? [w, ...w.toks, ...new Set(w.toks.map(x => x.closest("li")))] : [w, ...w.lines]); });

/* ---------- "View as": the same explanation in another form, switched at any moment ---------- */
const STYLES = [["explain", "Explain"], ["simpler", "Simpler"], ["steps", "Steps"], ["flow", "Flowchart"], ["values", "Values"], ["analogy", "Analogy"]];
const SIMPLER = { en: "Explain this again in the simplest possible words: short sentences, no jargon, and one everyday picture if it helps. Up to 120 words. Plain text, no headings.", bg: "Обясни това отново с възможно най-прости думи: кратки изречения, без термини и с една картина от ежедневието, ако помага. До 120 думи. Обикновен текст, без заглавия." };
const WAIT = { simpler: "Putting it in simpler words…", steps: "Laying out the steps…", flow: "Drawing the flowchart…", values: "Running it with real values…", analogy: "Finding an everyday comparison…" };
function lineChip(n, hook) { const b = el("button", "ln", "Line " + n); b.type = "button"; b.dataset.line = n; hook(b, n); return b; }
function vSteps(o, hook) { const ol = el("ol", "vsteps"); o.steps.forEach(s => { const li = el("li"); li.append(lineChip(s.line, hook), inline(el("p"), s.text)); ol.append(li); }); return [ol]; }
function vFlow(o, hook) {
  const box = el("div", "vflow"), start = el("div", "fnode fstart", "Start"); box.append(start);
  o.steps.forEach((s, i) => {
    box.append(el("i", "farrow"));
    const row = el("div", "frow"), node = el("div", "fnode f" + s.kind); node.append(el("span", "", s.label.replace(/\?*$/, s.kind === "decision" ? "?" : ""))); node.append(lineChip(s.line, hook)); row.append(node);
    if (s.kind === "decision" && s.branch) { const br = el("div", "fbranch"); br.append(el("i"), el("span", "", s.branch)); row.append(br); }
    box.append(row);
  });
  return [box];
}
function vValues(o, hook) {
  const out = [], ex = el("p", "vexample"); ex.append(el("b", "", "Example "), o.example); out.push(ex);
  const tl = el("ol", "vtrace"), seen = new Map();
  o.steps.forEach((s, i) => {
    const li = el("li"), vs = el("div", "vvars"); li.append(lineChip(s.line, hook), inline(el("p"), s.note));
    s.vars.forEach(v => { const c = el("span", "vvar" + (seen.has(v.name) && seen.get(v.name) !== v.value ? " changed" : seen.has(v.name) ? "" : " new")); c.append(el("b", "", v.name), el("code", "", v.value)); vs.append(c); seen.set(v.name, v.value); });
    if (s.vars.length) li.append(vs); tl.append(li);
  });
  out.push(tl);
  // a variable that takes two or more numbers along the way gets a small column chart
  const series = new Map(); o.steps.forEach((s, i) => s.vars.forEach(v => { const m = String(v.value).trim().match(/^['"]?(-?\d+(?:\.\d+)?)['"]?(?:\s*(?:\(.*\)|\/\/.*|#.*))?$/); if (m) { if (!series.has(v.name)) series.set(v.name, []); series.get(v.name).push({ n: +m[1], line: s.line, step: i + 1 }); } }));
  const best = [...series].filter(([, a]) => a.length >= 2).sort((a, b) => b[1].length - a[1].length)[0];
  if (best) out.push(chart(best[0], best[1], hook));
  const res = el("p", "vresult"); res.append(el("b", "", "Result "), el("code", "", o.result)); out.push(res, el("p", "vnote", "Values worked out by Clareal for this example. Check them against a real run."));
  return out;
}
function chart(name, pts, hook) {
  const fig = el("figure", "vchart"), cap = el("figcaption"); cap.append(el("code", "", name), " along the steps"); fig.append(cap);
  const W = 520, H = 170, top = 22, bottom = 28, max = Math.max(...pts.map(p => p.n), 0), min = Math.min(...pts.map(p => p.n), 0), span = max - min || 1, band = W / pts.length, bw = Math.min(24, band * .5);
  const y = v => top + (H - top - bottom) * (1 - (v - min) / span), base = y(0), ns = "http://www.w3.org/2000/svg", S2 = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const s = S2("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${name}: ` + pts.map(p => `line ${p.line} ${p.n}`).join(", ") }); s.classList.add("vchart-svg");
  s.append(S2("line", { x1: 0, x2: W, y1: base, y2: base, class: "axis" }));
  const tip = el("div", "vtip"); tip.hidden = true;
  const peak = pts.reduce((a, p) => Math.abs(p.n) > Math.abs(a.n) ? p : a, pts[0]);
  pts.forEach((p, i) => {
    const cx = band * i + band / 2, y1 = Math.min(y(p.n), base), h = Math.max(1, Math.abs(y(p.n) - base)), up = p.n >= 0, r = Math.min(4, h);
    const d = up ? `M${cx - bw / 2},${base}V${y1 + r}Q${cx - bw / 2},${y1} ${cx - bw / 2 + r},${y1}H${cx + bw / 2 - r}Q${cx + bw / 2},${y1} ${cx + bw / 2},${y1 + r}V${base}Z` : `M${cx - bw / 2},${base}V${base + h - r}Q${cx - bw / 2},${base + h} ${cx - bw / 2 + r},${base + h}H${cx + bw / 2 - r}Q${cx + bw / 2},${base + h} ${cx + bw / 2},${base + h - r}V${base}Z`;
    const g = S2("g", { class: "bar", tabindex: "0" }), hit = S2("rect", { x: band * i, y: 0, width: band, height: H, fill: "transparent" });
    g.append(hit, S2("path", { d })); g.append(S2("text", { x: cx, y: H - 8, class: "tick" })); g.lastChild.textContent = "L" + p.line;
    if (p === peak || i === pts.length - 1) { const t = S2("text", { x: cx, y: up ? y1 - 7 : base - 7, class: "val" }); t.textContent = p.n; g.append(t); }
    const show = () => { tip.hidden = false; tip.textContent = `Step ${p.step}, line ${p.line}: ${name} = ${p.n}`; tip.style.left = Math.min(85, Math.max(15, cx / W * 100)) + "%"; tip.style.top = Math.max(0, (up ? y1 - 22 : y1) / H * 100) + "%"; g.classList.add("on"); };
    const hide = () => { tip.hidden = true; g.classList.remove("on"); };
    g.addEventListener("pointerenter", show); g.addEventListener("pointerleave", hide); g.addEventListener("focus", show); g.addEventListener("blur", hide);
    hook(g, p.line); s.append(g);
  });
  const wrap = el("div", "vchart-wrap"); wrap.append(s, tip); fig.append(wrap); return fig;
}
function vAnalogy(o, hook) {
  const story = el("blockquote", "vstory"); inline(story, o.story);
  const grid = el("div", "vpairs"); o.pairs.forEach(p => { const row = el("div", "vpair"), c = el("code", "", p.code), e = el("span", "", p.everyday); row.append(c, el("i"), e); hook(row, p.line); grid.append(row); });
  return [story, grid];
}
const DRAW = { steps: vSteps, flow: vFlow, values: vValues, analogy: vAnalogy };
// tabs above an explanation; ctx: { code, focus, base() -> nodes for "Explain", hook(el, line), after(box, style) }
function viewAs(ctx) {
  const wrap = el("div", "viewas"), tabs = el("div", "vtabs"), box = el("div", "vbox"), cache = new Map(); let ctl = null, now = "explain";
  tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "View as");
  const pill = el("i", "vpill"); tabs.append(pill);
  const move = b => { pill.style.width = b.offsetWidth + "px"; pill.style.transform = `translateX(${b.offsetLeft}px)`; };
  const show = async (style, b) => {
    now = style; tabs.querySelectorAll("button").forEach(x => x.setAttribute("aria-selected", x === b)); move(b); b.scrollIntoView({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); if (ctl) ctl.abort(); ctl = null;
    const put = nodes => { box.classList.remove("swap"); void box.offsetWidth; box.replaceChildren(...nodes); box.classList.add("swap"); ctx.after && ctx.after(box, style); };
    if (style === "explain") return put(ctx.base());
    if (cache.has(style)) return put(cache.get(style));
    const c = ctl = new AbortController(), wait = waiting("Thinking…", WAIT[style].replace(/…$/, "")); box.replaceChildren(wait);
    S.work++; ui();
    try {
      let nodes;
      if (style === "simpler") {
        const r = await post("/api/chat", { ...opts(), messages: [{ role: "user", text: ctx.code + "\n\n" + (ctx.focus ? (opts().lang === "bg" ? "Става дума за: " : "It is about: ") + ctx.focus + "\n" : "") + SIMPLER[opts().lang] }] }, c.signal), rd = r.body.getReader(), dec = new TextDecoder(); let t = "";
        for (;;) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value, { stream: true }); if (now === style && ctl === c) box.replaceChildren(...prose(t)); }
        if (!t) throw new Error("The answer was cut off."); nodes = prose(t);
      } else {
        const o = await (await post("/api/visual", { ...opts(), style, code: ctx.code, focus: ctx.focus || "" }, c.signal)).json();
        nodes = DRAW[style](o, ctx.hook);
      }
      cache.set(style, nodes); if (now === style) put(nodes);
    } catch (e) { if (e.name === "AbortError" || now !== style) return; const again = el("button", "plain", "Try again"); again.onclick = () => show(style, b); box.replaceChildren(el("p", "fail", e.message), again); } finally { S.work--; ui(); }
  };
  STYLES.forEach(([k, label], i) => { const b = el("button", "", label); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", i === 0); b.onclick = () => now !== k && show(k, b); tabs.append(b); });
  tabs.addEventListener("keydown", e => { const bs = [...tabs.querySelectorAll("button")], i = bs.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && i >= 0) { e.preventDefault(); const n = bs[(i + d + bs.length) % bs.length]; n.focus(); n.click(); } });
  wrap.append(tabs, box); box.append(...ctx.base());
  requestAnimationFrame(() => move(tabs.querySelector("button"))); new ResizeObserver(() => { const b = tabs.querySelector('[aria-selected="true"]'); if (b) { pill.style.transition = "none"; move(b); requestAnimationFrame(() => pill.style.transition = ""); } }).observe(tabs);
  wrap.box = box; return wrap;
}
const codeOf = views => views.map(v => "FILE: " + v.file + "\n" + v.rows.filter(r => r.text !== "…" || r.n).map(r => `${String(r.n || "").padStart(3)} | ${r.kind === "new" ? "+ " : r.kind === "old" ? "- " : ""}${r.text}`).join("\n")).join("\n\n");

const wide = () => matchMedia("(min-width:1000px)").matches;
function guess(st, span) { // names and line numbers the sentence mentions itself
  const t = span.textContent, out = new Set(), real = new Map([...st.rows].filter(([, r]) => r.n && r.kind !== "old").map(([id, r]) => [r.n, id])), one = st.codes.querySelectorAll(".file").length === 1;
  if (one) for (const m of t.matchAll(/(?:^|[^\p{L}])(?:ред|редове|реда|lines?)\s+(\d+)(?:\s*(?:-|–|до|to)\s*(\d+))?/giu)) for (let i = +m[1]; i <= Math.min(+(m[2] || m[1]), +m[1] + MAX); i++) if (real.has(i)) out.add(real.get(i));
  if (out.size) return { sure: true, ids: [...out] };
  span.querySelectorAll("code").forEach(c => { const q = c.textContent.trim(); if (q.length < 2) return; const hit = [...st.rows].filter(([, r]) => r.text.includes(q)).map(([id]) => id); if (hit.length <= 4) hit.forEach(i => out.add(i)); });
  return { sure: false, ids: [...out].sort((a, b) => a - b) };
}
async function connect(a) {
  const st = S.study, run = S.run; if (!st) return; const spans = [...a.querySelectorAll(".s")].filter(x => /[\p{L}]{2}/u.test(x.textContent)).slice(0, 40); if (!spans.length) return;
  const own = spans.map(x => guess(st, x)); st.add(spans, own.map(g => g.ids)); // at once, then the model's better answer
  try {
    const r = await (await post("/api/link", { lines: [...st.rows].map(([id, r]) => ({ id, text: (r.kind === "new" ? "+ " : r.kind === "old" ? "- " : "") + r.text })), parts: spans.map(x => x.textContent) })).json();
    if (run === S.run) st.add(spans, r.links.map((l, i) => own[i].sure || !l.length ? own[i].ids : l));
  } catch { /* the quick guess stays */ }
}

/* ---------- answers ---------- */
function failed(a, e, again) { const b = el("button", "plain", "Try again"); b.onclick = () => { a.remove(); again(); }; a.replaceChildren(el("p", "fail", e.message), b); }
async function chat(quiz) {
  const run = S.run, a = say("ai"), ctl = new AbortController(); a.append(waiting("Thinking…")); lock(true, ctl); let t = "", err;
  try {
    const r = await post("/api/chat", { ...opts(), messages: S.talk }, ctl.signal), rd = r.body.getReader(), dec = new TextDecoder();
    for (;;) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value, { stream: true }); if (run !== S.run) return; const n = near(); a.replaceChildren(...prose(t)); if (n) down(); }
  } catch (e) { if (e.name !== "AbortError") err = t ? new Error("The answer was cut off.") : e; }
  if (run !== S.run) return; lock(false);
  if (err) return failed(a, err, () => chat(quiz));
  if (!t) { a.replaceChildren(el("p", "angle", "Stopped.")); S.talk.push({ role: "assistant", text: "…" }); return; }
  S.talk.push({ role: "assistant", text: t }); connect(a);
  if (quiz) { const b = el("button", "plain", "Ask me a question about this code"); b.onclick = () => { if (S.busy) return; b.remove(); quiz(); }; a.append(b); if (near()) down(); }
}
function linesOf(part, sent) {
  const t = part.replace(/^.*\.\w+(?=[\s:,(]|$)/, ""), out = new Set();
  for (const m of t.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)) for (let i = +m[1]; i <= Math.min(+(m[2] || m[1]), +m[1] + MAX); i++) out.add(i);
  const ok = [...out].filter(i => sent.includes(i)); return ok.length ? ok : sent;
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
async function learn(req, view, sent, hist = []) {
  S.study = view.study; const run = S.run, a = say("ai"); a.append(waiting("Thinking…", hist.length ? "Let’s look at it from another side" : "Reading the code, this usually takes 20–30 seconds")); lock(true); let o;
  try { o = await (await post("/api/explain", { ...req, history: hist })).json(); }
  catch (e) { if (run !== S.run) return; lock(false); return failed(a, e, () => learn(req, view, sent, hist)); }
  if (run !== S.run) return; lock(false);
  const ns = linesOf(o.part, sent); view.mark(ns, "seen"); view.show(ns[0]);
  const base = [...prose(o.explanation)]; if (o.diagram) base.push(flow(o.diagram));
  if (o.confidence !== "high") base.push(el("p", "unsure", "Not everything is visible in this code, so I am not fully sure."));
  const st0 = view.study, hook = (e, n) => { const id = [...st0.rows].find(([, r]) => r.n === n && r.kind !== "old"); if (!id) return; e.classList.add("hooked"); e.lineIds = [id[0]]; };
  const va = viewAs({ code: codeOf(st0.codes ? [...st0.codes.querySelectorAll(".file")] : [view]), base: () => base, hook, after: (box, style) => { if (style === "simpler" && !box.firstChild.linked) { box.firstChild.linked = true; connect(box); } } });
  a.replaceChildren(...(hist.length ? [el("p", "angle", "Let’s look at it from another side.")] : []), va); a.classList.add("enter");
  const ops = el("div", "opts"), later = el("button", "later", "Later"); a.append(el("h2", "", o.question), ops, later);
  S.talk.push({ role: "assistant", text: o.explanation + "\n\n" + o.question });
  const close = () => { ops.querySelectorAll("button").forEach(b => b.disabled = true); later.remove(); }, rest = () => el("p", "angle", "Fine, the question stays for another time.");
  later.onclick = () => { close(); a.append(rest()); };
  shuffle(o.options).forEach(x => {
    const b = el("button", "", x.text); b.type = "button"; ops.append(b);
    b.onclick = () => {
      if (S.busy) return; close(); S.talk.push({ role: "user", text: x.text });
      if (x.correct) { b.className = "right"; view.mark(ns, "done"); const ok = el("p", "good"); ok.append(svg("M4 10.5l4 4 8-9"), "Exactly. This part has settled."); a.append(ok); S.talk.push({ role: "assistant", text: say2("Exactly.", "Точно така.") }); return down(); }
      b.className = "chosen"; const h = [...hist, { approach: o.approach, form: o.form, explanation: o.explanation, question: o.question, picked: x.text, misconception: x.misconception }], go = () => learn(req, view, sent, h);
      if (h.length % 3) return go();
      const c = el("div", "acts"), y = el("button", "plain", "Keep going"), n = el("button", "plain", "Later"); y.onclick = () => { c.remove(); go(); }; n.onclick = () => c.replaceWith(rest()); c.append(y, n); a.append(c); down();
    };
  });
  connect(a);
  const cover = S.study && !wide() ? S.study.codes.offsetHeight : 0, gap = a.getBoundingClientRect().top - box.getBoundingClientRect().top - cover - 16;
  if (a.offsetHeight > box.clientHeight - cover) box.scrollTop += gap; else down();
}
const lesson = (f, view) => learn({ ...opts(), file: f.name, code: f.code, from: f.from, to: f.to }, view, rowsOf(f).map(r => r.n));
async function quizImage(image) { // read the code from the picture, show it, then explain and ask
  const run = S.run, a = say("ai"); a.append(waiting("Thinking…", "Reading the code in the picture")); lock(true);
  try { const code = clean((await (await post("/api/read", { image })).json()).code); if (run !== S.run) return; lock(false); const n = code.split("\n").length, f = { name: "Code from the picture", code, n, from: 1, to: Math.min(n, MAX) }, v = card(f.name, rowsOf(f), true); a.remove(); S.study = study([v]); lesson(f, v); }
  catch (e) { if (run !== S.run) return; lock(false); failed(a, e, () => quizImage(image)); }
}

/* ---------- sending ---------- */
async function send(text) {
  if (S.busy || !S.ready) return; text = text.trim(); const files = S.files, codes = files.filter(f => f.code), pics = files.filter(f => f.image), cmp = $("compare").checked;
  if (!text && !files.length) return; note(); let diff;
  if (cmp && !text) { try { diff = (await (await post("/api/diff", { before: codes[0].code, code: codes[1].code })).json()).rows; } catch (e) { return note(e.message); } if (!diff.length) return note("The two files are the same."); }
  S.files = []; $("msg").value = ""; size(); document.body.classList.remove("fresh"); tray();
  const only = !text && codes.length === 1 && !pics.length; let views = codes.map(f => card(f.name, rowsOf(f), true)), v;
  if (diff) { const rows = diff.map(r => { if (!r.includes("|")) return { text: "…", kind: "" }; const i = r.indexOf("|"), g = r[i + 2]; return { n: parseInt(r) || null, text: r.slice(i + 4), kind: g === "+" ? "new" : g === "-" ? "old" : "" }; }); v = card(codes[0].name === codes[1].name ? codes[1].name : `${codes[0].name} and ${codes[1].name}`, rows, true); views = [v]; }
  if (views.length) S.study = study(views); else if (pics.length) S.study = null; // new code or a new picture starts a new window
  const me = text || pics.length ? say("me") : null;
  for (const p of pics) { const i = el("img"); i.src = p.image; i.alt = p.name; me.append(i); }
  if (diff) { const rows = v.rows; down(); S.talk.push({ role: "user", text: say2("Explain the change.", "Обясни промяната."), files: [{ ...codes[1] }] });
    let sent = rows.filter(r => r.kind === "new").map(r => r.n); if (!sent.length) sent = rows.filter(r => r.n).map(r => r.n);
    return learn({ ...opts(), file: codes[1].name, before: codes[0].code, code: codes[1].code }, v, sent); }
  if (text) me.append(el("p", "", text)); down();
  const ask = text || (pics.length && !codes.length ? say2("Explain what the picture shows.", "Обясни какво има на снимката.") : say2("Explain what these files do.", "Обясни какво правят тези файлове."));
  S.talk.push({ role: "user", text: ask, files: codes, images: pics.map(p => p.image) });
  if (only) return lesson(codes[0], views[0]);
  chat(codes.length ? () => lesson(codes[0], views[0]) : pics.length ? () => quizImage(pics[0].image) : null);
}
function size() { const m = $("msg"); m.style.height = "auto"; m.style.height = Math.min(m.scrollHeight, 192) + "px"; }
$("box").onsubmit = e => { e.preventDefault(); if (S.stop) return S.stop.abort(); send($("msg").value); };
$("msg").oninput = () => { size(); ui(); };
$("msg").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!S.stop) send($("msg").value); } };
addEventListener("paste", e => {
  const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); return add(fs); }
  const t = e.clipboardData.getData("text"); if (e.target.id === "msg" && isCode(t) && S.files.length < 5) { e.preventDefault(); note(); addCode("Pasted code", t); }
});
$("attach").onclick = () => $("picker").click(); $("picker").onchange = async e => { const f = [...e.target.files]; e.target.value = ""; await add(f); };
addEventListener("dragover", e => { e.preventDefault(); document.body.classList.add("drop"); });
addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("drop"); });
addEventListener("drop", e => { e.preventDefault(); document.body.classList.remove("drop"); add([...e.dataTransfer.files]); });
$("demo").onclick = async () => { if (S.busy || !S.ready) return; try { const x = await (await fetch("/api/example")).json(); S.files = []; addCode(x.file, x.code); send(""); } catch { note("Clareal has stopped. Run start.command again."); } };
document.querySelectorAll("[data-ask]").forEach(b => b.onclick = () => send(b.dataset.ask));
async function status() {
  try { const s = await (await fetch("/api/status")).json(); S.ready = s.ready; note(s.error ? "The model did not start. See server.log." : s.ready ? "" : "The model is loading, a few more seconds…"); if (!s.ready && !s.error) setTimeout(status, 1000); }
  catch { S.ready = false; note("Clareal has stopped. Run start.command again."); }
  ui();
}
const HELLO = [ // a different greeting on every visit, never the same one twice in a row
  ["Which code should we look at?", "Attach a file or a screenshot, paste some code, or just ask."],
  ["What are we reading today?", "Drop in a file or a screenshot and we'll go through it together."],
  ["Show me the code that puzzles you.", "Attach it, paste it, or tell me where you're stuck."],
  ["Let's make sense of your code.", "Start with a file, a screenshot or a pasted snippet."],
  ["Which part should we untangle?", "Paste a function, attach a file, or ask a question."],
  ["What would you like to understand?", "Bring a file, a screenshot, or a question about your project."],
  ["Where should we start?", "Paste code, attach a file or a screenshot, or ask anything."],
  ["Got code you didn't write yourself?", "Share it and we'll walk through it line by line."]
];
(() => { let last = -1; try { last = +localStorage.getItem("clareal-hello"); } catch {} let i = Math.floor(Math.random() * (HELLO.length - 1)); if (i >= last && last >= 0) i++;
  $("hi").textContent = HELLO[i][0]; $("hisub").textContent = HELLO[i][1]; try { localStorage.setItem("clareal-hello", i); } catch {} })();
tray(); status(); $("msg").focus();
