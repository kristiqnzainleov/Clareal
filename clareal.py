#!/usr/bin/env python3
"""Clareal локално: обяснява код, задава въпрос и при нужда показва същото от друг ъгъл.

  ./clareal.py файл.ts                        обясни файла
  ./clareal.py файл.ts --lines 10-40          само тези редове
  ./clareal.py файл.ts --diff                 обясни незаписаната промяна в git
  ./clareal.py --chat                         обикновен разговор
Настройки: --level never|beginner|advanced|expert   --lang bg|en   --project "за какво е проектът"
"""
import argparse, atexit, json, os, random, re, subprocess, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, "scripts"))
from common import APPROACHES, FORMS, LEVELS, SYSTEM, check, number, parse, user_message
# Model: Clareal v3 (2026-12-21). v1 was model/Clareal-12B-Q4_K_M.gguf
MODEL = os.path.join(HERE, "model", "Clareal-12B-v3-Q4_K_M.gguf"); EYES = os.path.join(HERE, "model", "mmproj-gemma-4-12B-it-BF16.gguf"); PORT = 8899; URL = f"http://127.0.0.1:{PORT}"
S = {"type": "string"}
def opt(k, v): return {"type": "object", "properties": {"text": S, k: v}, "required": ["text", k], "additionalProperties": False}
ANSWER = {"type": "object", "additionalProperties": False, "required": ["part", "approach", "form", "explanation", "diagram", "question", "options", "confidence"], "properties": {
    "part": S, "approach": {"enum": APPROACHES}, "form": {"enum": FORMS}, "explanation": S, "diagram": {"anyOf": [S, {"type": "null"}]}, "question": S,
    "options": {"type": "array", "minItems": 3, "maxItems": 3, "items": {"anyOf": [opt("correct", {"const": True}), opt("misconception", S)]}}, "confidence": {"enum": ["high", "medium", "low"]}}}

def up():
    try: return urllib.request.urlopen(URL + "/health", timeout=2).status == 200
    except Exception: return False

def start():
    if up(): return
    if not os.path.exists(MODEL): sys.exit("Липсва моделът: " + MODEL)
    print("Зареждам Clareal…", flush=True)
    eyes = ["--mmproj", EYES] if os.path.exists(EYES) else []  # the vision file, for pictures
    p = subprocess.Popen(["llama-server", "-m", MODEL, *eyes, "--host", "127.0.0.1", "--port", str(PORT), "-c", "8192", "-np", "1", "-ngl", "99", "--jinja"], stdout=subprocess.DEVNULL, stderr=open(os.path.join(HERE, "server.log"), "w"))
    atexit.register(p.terminate)
    for _ in range(240):
        if up(): return
        if p.poll() is not None: sys.exit("llama-server спря, виж server.log")
        time.sleep(.5)
    sys.exit("llama-server не отговаря, виж server.log")

def ask(messages, schema=None, temp=0.3):
    b = {"messages": messages, "temperature": temp, "max_tokens": 1100, "chat_template_kwargs": {"enable_thinking": False}}
    if schema: b["response_format"] = {"type": "json_schema", "json_schema": {"name": "clareal", "schema": schema}}
    r = urllib.request.Request(URL + "/v1/chat/completions", json.dumps(b).encode(), {"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(r, timeout=300).read())["choices"][0]["message"]["content"]

# The model sometimes drops a line number ("Ред - 4", "На ред  и 4", "Line - 4"): such an answer gets another try.
LOST_LINE = re.compile(r"\b(ред|редове|редовете|line|lines)\s*(-|–|—|и\s*\d|and\s*\d)|\b(ред|редове|line|lines) {2,}", re.I)
def lost_line(o): return bool(LOST_LINE.search(" ".join([o.get("explanation", ""), o.get("question", "")] + [x.get("text", "") for x in o.get("options", [])])))

_REF = re.compile(r"\b(ред|редове|редовете|line|lines)(\s*)(?:(\d+)(?:\s*[-–]\s*(\d+))?|([-–—])\s*(\d+)|(и|and)(\s*)(\d+))", re.I)
def mend_lines(text):
    """Put back a dropped line number when the text around it makes it certain: "Ред 2: ... Ред - 4:" -> "Ред 3-4:"."""
    last, out, pos = 0, [], 0
    for m in _REF.finditer(text):
        if m.group(3):                                   # a normal reference: remember where we are
            last = int(m.group(4) or m.group(3)); continue
        n = int(m.group(6) or m.group(9)); start = last + 1
        if not last or not start < n: continue          # not certain (no earlier line, or no gap), leave it alone
        word = m.group(1)
        fix = f"{word} {start}-{n}" if m.group(5) else f"{word} {start} {m.group(7)} {n}"
        out.append(text[pos:m.start()] + fix); pos = m.end(); last = n
    return "".join(out) + text[pos:]

def mend(o):
    for k in ("explanation", "question"): o[k] = mend_lines(o.get(k) or "")
    for x in o.get("options", []): x["text"] = mend_lines(x.get("text") or "")
    return o

def explain(req):
    """Ask up to 3 times; take the first answer that follows the standard, has every line number and does not repeat an old question."""
    best, old = None, [set(re.findall(r"\w{4,}", h["question"].lower())) for h in req.get("history") or []]
    for t in range(3):
        try: o = parse(ask([{"role": "system", "content": SYSTEM}, {"role": "user", "content": user_message(req)}], ANSWER, .3 + .2 * t))
        except ValueError: continue
        if sum(x.get("correct") is True for x in o["options"]) != 1 or len({x["text"].strip().lower() for x in o["options"]}) != 3: continue
        if best is None or (lost_line(best) and not lost_line(o)): best = o
        q = set(re.findall(r"\w{4,}", o["question"].lower()))
        if not check(o, req) and not lost_line(o) and not any(len(q & p) > .6 * max(1, min(len(q), len(p))) for p in old): return o
    return mend(best) if best else sys.exit("Не успях да подготвя обяснение. Опитай с по-малка част: --lines")

T = {"bg": dict(pick="Избери 1, 2 или 3 (Enter = по-късно): ", ok="Точно така. Тази част е затвърдена.", again="Да погледнем от друга страна…", more="Продължаваме ли? (Enter = да, п = по-късно): ", later="Добре, ще се върнем към това по-късно.", unsure="(Не всичко се вижда в този код, затова не съм напълно сигурен.)"),
     "en": dict(pick="Pick 1, 2 or 3 (Enter = later): ", ok="Exactly. This part has settled.", again="Let's look at it from another side…", more="Keep going? (Enter = yes, l = later): ", later="Fine, we'll come back to this later.", unsure="(Not everything is visible in this code, so I am not fully sure.)")}

def session(req):
    t, hist = T[req["lang"]], []
    while True:
        o = explain(req); R = o["options"]; random.shuffle(R)
        print(f"\n\033[2m{o['part']} · {o['approach']} · {o['form']}\033[0m\n\n{o['explanation']}")
        if o["diagram"]: print("\n   " + o["diagram"].replace("-->", "→"))
        if o["confidence"] != "high": print("\n" + t["unsure"])
        print("\n\033[1m" + o["question"] + "\033[0m"); [print(f"  {i}) {x['text']}") for i, x in enumerate(R, 1)]
        a = input("\n" + t["pick"]).strip()
        if a not in ("1", "2", "3"): return print(t["later"])
        x = R[int(a) - 1]
        if x.get("correct"): return print("\033[32m" + t["ok"] + "\033[0m")
        print("\n" + t["again"])
        hist.append(dict(approach=o["approach"], form=o["form"], explanation=o["explanation"], question=o["question"], picked=x["text"], misconception=x["misconception"]))
        if len(hist) % 3 == 0 and input(t["more"]).strip(): return print(t["later"])
        req = {**req, "is_diff": req["task"] == "explain_change" or req.get("is_diff"), "task": "explain_again", "history": hist[-2:]}

def git_diff(path):
    d = subprocess.run(["git", "-C", os.path.dirname(os.path.abspath(path)), "diff", "HEAD", "--", os.path.abspath(path)], capture_output=True, text=True).stdout
    out, n = [], 0
    for l in d.split("\n"):
        m = re.match(r"@@ -\S+ \+(\d+)", l)
        if m: n = int(m[1]); out += ["    ..."] if out else []; continue
        if not n or l.startswith("\\") or not l: continue
        if l[0] == "-": out.append(f"    | - {l[1:]}")
        else: out.append(f"{n:>3} | {l[0]} {l[1:]}"); n += 1
    return "\n".join(out)

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("file", nargs="?"); p.add_argument("--lines"); p.add_argument("--diff", action="store_true"); p.add_argument("--chat", action="store_true")
    p.add_argument("--level", choices=LEVELS, default="beginner"); p.add_argument("--lang", choices=["bg", "en"], default="bg"); p.add_argument("--project")
    a = p.parse_args()
    if not a.file and not a.chat: return p.print_help()
    if a.chat:
        start(); m = [{"role": "system", "content": SYSTEM}]
        while True:
            q = input("\nТи: ").strip()
            if not q: return
            m.append({"role": "user", "content": q}); r = ask(m); m.append({"role": "assistant", "content": r}); print("Clareal: " + r)
    r = dict(lang=a.lang, level=a.level, file=os.path.relpath(a.file), project=a.project)
    if a.diff:
        r.update(task="explain_change", code=git_diff(a.file))
        if not r["code"]: sys.exit("Няма незаписана промяна в този файл.")
    else:
        L = open(a.file, encoding="utf8").read().split("\n"); s, e = 1, len(L)
        if a.lines: s, _, e2 = a.lines.partition("-"); s, e = int(s), int(e2 or s)
        if e - s > 119: e = s + 119; print(f"Файлът е дълъг, обяснявам редове {s}-{e}. За друга част: --lines")
        r.update(task="explain", code=number("\n".join(L[s - 1:e]), s))
    start(); session(r)
if __name__ == "__main__":
    try: main()
    except (KeyboardInterrupt, EOFError): print()
