#!/usr/bin/env python3
"""Clareal web app, on this computer only: http://127.0.0.1:8898"""
import difflib, json, os, re, sys, threading, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import clareal as C
from common import APPROACHES, FORMS, LEVELS, SYSTEM, number
PORT, UI = 8898, os.path.join(C.HERE, "ui"); HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2"}
MAX = 120; BUSY = threading.Lock(); STATE = {"ready": False, "error": None}

class Bad(Exception): pass
def text(d, k, n, need=False):
    v = d.get(k) or ""
    if not isinstance(v, str) or len(v) > n: raise Bad("The text is too long.")
    if need and not v.strip(): raise Bad("Paste some code first.")
    return v.strip() if k != "code" else v

def diff_lines(a, b):
    """Rows for the UI and, joined, exactly the diff format the model was trained on."""
    a, b, out = a.rstrip().split("\n"), b.rstrip().split("\n"), []
    for g in difflib.SequenceMatcher(None, a, b, autojunk=False).get_grouped_opcodes(3):
        if out: out.append("    ...")
        for tag, i1, i2, j1, j2 in g:
            if tag == "equal": out += [f"{j:>3} |   {b[j-1]}" for j in range(j1 + 1, j2 + 1)]
            else: out += [f"    | - {l}" for l in a[i1:i2]] + [f"{j:>3} | + {b[j-1]}" for j in range(j1 + 1, j2 + 1)]
    return out

def history(h):
    out = []
    for x in (h or [])[-2:]:
        if x.get("approach") not in APPROACHES or x.get("form") not in FORMS: raise Bad("Invalid request.")
        out.append({k: str(x.get(k, ""))[:2000] for k in ("approach", "form", "explanation", "question", "picked", "misconception")})
    return out

def explain(d):
    if d.get("level") not in LEVELS or d.get("lang") not in ("bg", "en"): raise Bad("Invalid request.")
    r = dict(lang=d["lang"], level=d["level"], file=text(d, "file", 200) or "code", project=text(d, "project", 300)); code = text(d, "code", 200000, True)
    if d.get("before") is not None:
        rows = diff_lines(text(d, "before", 200000), code)
        if not rows: raise Bad("The two versions are the same, there is no change to explain.")
        if len(rows) > MAX: raise Bad(f"The change is {len(rows)} lines. The model takes up to {MAX} at once, paste a smaller part.")
        r.update(task="explain_change", code="\n".join(rows))
    else:
        L = code.split("\n"); s = max(1, int(d.get("from") or 1)); e = min(len(L), int(d.get("to") or len(L)))
        if e < s: raise Bad("Invalid choice of lines.")
        if e - s >= MAX: raise Bad(f"The model takes up to {MAX} lines at once. Choose a smaller part of the code.")
        r.update(task="explain", code=number("\n".join(L[s - 1:e]), s))
    if len(r["code"]) > 12000: raise Bad("The chosen code is too long for the model. Choose fewer lines.")
    h = history(d.get("history"))
    if h: r.update(is_diff=r["task"] == "explain_change", task="explain_again", history=h)
    return C.explain(r)

TALK = """

This is ordinary conversation, without TASK: answer in plain text, never JSON. Answer exactly what was asked, in the language of the person's message. Explain only what the code or picture really shows; if something is not visible, say so. The reader """
READER = {"never": "has never programmed: use everyday words, no jargon.", "beginner": "is a beginner: plain words, explain each term.", "advanced": "is a working developer: be precise and technical.", "expert": "is a senior engineer: be short, name risks and edge cases."}
IMG = re.compile(r"data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+")

def picture(u):
    if not isinstance(u, str) or not IMG.fullmatch(u): raise Bad("This picture cannot be read. Try a PNG or JPG.")
    return {"type": "image_url", "image_url": {"url": u}}

def talk(d):
    """Turn the browser's conversation into model messages, newest first, within the context window."""
    if d.get("level") not in LEVELS: raise Bad("Invalid request.")
    out, left, seen = [], 14000, False
    for x in reversed(d.get("messages") or []):
        if x.get("role") not in ("user", "assistant"): raise Bad("Invalid request.")
        t = str(x.get("text") or "")
        for f in x.get("files") or []:
            L = str(f.get("code") or "").split("\n"); a = max(1, int(f.get("from") or 1)); b = min(len(L), int(f.get("to") or len(L)))
            t = f"FILE: {str(f.get('name') or 'code')[:200]}\n" + number("\n".join(L[a - 1:b]), a) + "\n\n" + t
        pics = x.get("images") or []
        if len(t) > left:
            if not out: raise Bad("This is too long for the model. Choose fewer lines of the file.")
            break
        left -= len(t)
        if pics and not seen: t = [picture(u) for u in pics[:3]] + [{"type": "text", "text": t}]; seen = True; left -= 900 * len(pics[:3])  # only the latest pictures
        elif pics: t = "[picture]\n" + t
        out.append({"role": x["role"], "content": t})
    while out and out[-1]["role"] != "user": out.pop()
    if not out: raise Bad("Write a message.")
    return [{"role": "system", "content": SYSTEM + TALK + READER[d["level"]]}] + out[::-1]

def read_code(d):
    r = C.ask([{"role": "system", "content": "You transcribe images."}, {"role": "user", "content": [picture(d.get("image")), {"type": "text", "text": "Copy the source code in this image exactly, character by character. Reply with the code only. If the image does not show source code, reply NONE."}]}], temp=0)
    r = re.sub(r"^```\w*\n|\n?```\s*$", "", r.strip())
    if r.strip().upper().startswith("NONE") or len(r) < 8: raise Bad("I see no code in this picture to ask about.")
    return {"code": r}

LINK = """You connect an explanation to the code it explains. You get numbered code lines and numbered parts of the explanation. For every part, list the numbers of the code lines that this part talks about: the lines where the thing it describes really happens. Choose as few lines as possible, usually 1 to 3. List a whole block only when the part is about the whole block. If a part is not about particular lines (a greeting, a general remark, a question), give an empty list."""

def link(d):
    """Which code lines does each sentence talk about? {"links": [[line ids], ...]}, in the order of the sentences."""
    rows, parts = d.get("lines") or [], d.get("parts") or []
    if not rows or not parts or len(rows) > 600 or len(parts) > 40: raise Bad("Invalid request.")
    rows = [(int(r["id"]), str(r["text"])) for r in rows]; parts = [" ".join(str(p).split())[:800] for p in parts]
    body = "CODE:\n" + "\n".join(f"{i:>3} | {t}" for i, t in rows) + "\n\nEXPLANATION:\n" + "\n".join(f"part {i}: {p}" for i, p in enumerate(parts, 1))
    if len(body) > 18000: raise Bad("Too long.")
    keys = [f"part {i}" for i in range(1, len(parts) + 1)]
    schema = {"type": "object", "additionalProperties": False, "required": keys, "properties": {k: {"type": "array", "maxItems": 20, "items": {"type": "integer"}} for k in keys}}
    o = json.loads(C.ask([{"role": "system", "content": LINK}, {"role": "user", "content": body}], schema, 0)); ids = {i for i, _ in rows}
    return {"links": [sorted({n for n in o[k] if n in ids}) for k in keys]}

VISUAL = """You are Clareal. You help a person understand code. You reply with one JSON object only, exactly in the requested shape.
Use only what the given code shows, with its real names and values. Write every text in LANGUAGE. Keep code names as they are.
The reader: READER
Line numbers must be numbers that appear on the left of the code."""
S_ = {"type": "string"}
LINE = {"type": "integer"}
STYLES = {
    "steps": ("Go through the code in the order it runs, one short step per line or small group of lines. Each step says in plain words what happens and why. 3 to 8 steps.",
              {"type": "object", "additionalProperties": False, "required": ["steps"], "properties": {"steps": {"type": "array", "minItems": 2, "maxItems": 9, "items": {"type": "object", "additionalProperties": False, "required": ["line", "text"], "properties": {"line": LINE, "text": S_}}}}}),
    "flow": ("Draw the code as a flowchart, top to bottom, in the order it runs. Each box is very short (2 to 6 words). A check or condition is a decision; its branch says in a few words what happens on the other path (for example: empty cart: return null). The last box is the end. 3 to 8 boxes.",
             {"type": "object", "additionalProperties": False, "required": ["steps"], "properties": {"steps": {"type": "array", "minItems": 2, "maxItems": 9, "items": {"type": "object", "additionalProperties": False, "required": ["label", "line", "kind", "branch"], "properties": {"label": S_, "line": LINE, "kind": {"enum": ["action", "decision", "end"]}, "branch": {"anyOf": [S_, {"type": "null"}]}}}}}}),
    "values": ("Run the code in your head with one small, concrete example input. Pick simple numbers, and when there is a list, give it 2 or 3 items so that every round of a loop can be shown as its own step with the running value. A loop, or a call such as reduce, map or forEach, is never one step: give one step per item, on the loop's line, with the running value after that item (for example s = 20, then s = 25). For each line that runs, give the values of the variables right after it. Be exact: compute every number carefully. Then give the final result.",
               {"type": "object", "additionalProperties": False, "required": ["example", "steps", "result"], "properties": {"example": S_, "result": S_, "steps": {"type": "array", "minItems": 2, "maxItems": 10, "items": {"type": "object", "additionalProperties": False, "required": ["line", "note", "vars"], "properties": {"line": LINE, "note": S_, "vars": {"type": "array", "maxItems": 5, "items": {"type": "object", "additionalProperties": False, "required": ["name", "value"], "properties": {"name": S_, "value": S_}}}}}}}}),
    "analogy": ("Explain the code with one everyday comparison that a person without programming knows (a shop, a kitchen, a post office...). Tell it in 2 to 4 sentences. Then match 2 to 6 parts of the code to parts of the comparison.",
                {"type": "object", "additionalProperties": False, "required": ["story", "pairs"], "properties": {"story": S_, "pairs": {"type": "array", "minItems": 2, "maxItems": 6, "items": {"type": "object", "additionalProperties": False, "required": ["code", "everyday", "line"], "properties": {"code": S_, "everyday": S_, "line": LINE}}}}}),
}

def visual(d):
    """The same code, shown another way: steps, a flowchart, a run with real values, or an everyday comparison."""
    if d.get("style") not in STYLES or d.get("level") not in LEVELS or d.get("lang") not in ("bg", "en"): raise Bad("Invalid request.")
    code = text(d, "code", 16000, True); focus = text(d, "focus", 600)
    how, schema = STYLES[d["style"]]
    system = VISUAL.replace("LANGUAGE", "Bulgarian" if d["lang"] == "bg" else "English").replace("READER", READER[d["level"]])
    body = code + ("\n\nFOCUS: " + focus if focus else "") + "\n\nTASK: " + how
    out = None
    for t in range(2):
        try: out = json.loads(C.ask([{"role": "system", "content": system}, {"role": "user", "content": body}], schema, .2 + .2 * t)); break
        except ValueError: continue
    if out is None: raise SystemExit
    return out


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype="application/json; charset=utf-8"):
        if not isinstance(body, bytes): body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        for k, v in (("Content-Type", ctype), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"), ("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'")): self.send_header(k, v)
        self.end_headers()
        try: self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError): pass
    def ok(self):  # only this computer's own page may talk to the model
        if self.headers.get("Host") in HOSTS: return True
        self.send(403, {"error": "forbidden"}); return False
    def do_GET(self):
        if not self.ok(): return
        p = self.path.split("?")[0]
        if p == "/api/status": return self.send(200, STATE)
        if p == "/api/example": return self.send(200, {"file": "checkout.ts", "project": "Online shop", "code": open(os.path.join(C.HERE, "examples", "checkout.ts"), encoding="utf8").read()})
        f = os.path.realpath(os.path.join(UI, "index.html" if p == "/" else p.lstrip("/")))
        if not f.startswith(os.path.realpath(UI) + os.sep) or not os.path.isfile(f): return self.send(404, {"error": "not found"})
        self.send(200, open(f, "rb").read(), TYPES.get(os.path.splitext(f)[1], "application/octet-stream"))
    def stream(self, d):
        m = talk(d)
        with BUSY:
            b = {"messages": m, "temperature": .3, "max_tokens": 1100, "stream": True, "chat_template_kwargs": {"enable_thinking": False}}
            with urllib.request.urlopen(urllib.request.Request(C.URL + "/v1/chat/completions", json.dumps(b).encode(), {"Content-Type": "application/json"}), timeout=300) as r:
                self.send_response(200); self.send_header("Content-Type", "text/plain; charset=utf-8"); self.send_header("Cache-Control", "no-store"); self.send_header("Connection", "close"); self.end_headers(); self.close_connection = True
                try:
                    for l in r:
                        if l.startswith(b"data: {"):
                            c = json.loads(l[6:]).get("choices") or [{}]; t = (c[0].get("delta") or {}).get("content")
                            if t: self.wfile.write(t.encode()); self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError): pass  # the person pressed stop
                except Exception as e: print("answer cut off:", repr(e), flush=True)
    def do_POST(self):
        if not self.ok(): return
        fn = {"/api/explain": explain, "/api/chat": talk, "/api/read": read_code, "/api/link": link, "/api/visual": visual, "/api/diff": lambda d: {"rows": diff_lines(text(d, "before", 200000), text(d, "code", 200000, True))}}.get(self.path); n = int(self.headers.get("Content-Length") or 0)
        if not fn or n > 24000000 or self.headers.get_content_type() != "application/json": return self.send(400, {"error": "Invalid request."})
        try:
            d = json.loads(self.rfile.read(n))
            if self.path == "/api/diff": return self.send(200, fn(d))
            if not STATE["ready"]: raise Bad("The model is still loading. Try again in a few seconds.")
            if fn is talk: return self.stream(d)
            with BUSY: r = fn(d)
            self.send(200, r)
        except Bad as e: self.send(400, {"error": str(e)})
        except SystemExit: self.send(502, {"error": "I could not prepare a clear explanation. Try again or choose a smaller part of the code."})
        except (ValueError, TypeError, KeyError, AttributeError): self.send(400, {"error": "Invalid request."})
        except Exception as e: print("error:", repr(e), flush=True); self.send(502, {"error": "The model did not answer. Try again. If it happens again, restart Clareal."})

def load():
    try: C.start(); STATE["ready"] = True
    except SystemExit as e: STATE["error"] = str(e)
if __name__ == "__main__":
    try: s = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    except OSError: webbrowser.open(f"http://127.0.0.1:{PORT}"); sys.exit("Clareal is already running, opening it in the browser.")
    s.daemon_threads = True; threading.Thread(target=load, daemon=True).start()
    print(f"Clareal: http://127.0.0.1:{PORT}\nClose this window to stop it.", flush=True)
    if "--no-open" not in sys.argv: webbrowser.open(f"http://127.0.0.1:{PORT}")
    try: s.serve_forever()
    except KeyboardInterrupt: pass
