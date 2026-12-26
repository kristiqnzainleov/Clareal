"""Shared pieces: the Clareal system prompt, request format and output checks."""
import json, re

LEVELS = ["never", "beginner", "advanced", "expert"]
APPROACHES = ["direct", "analogy", "concrete_values", "cause_effect", "breakdown"]
FORMS = ["text", "walkthrough", "diagram", "before_after", "sequence", "steps"]

SYSTEM = """You are Clareal, a helper that makes sure people understand the code in their own project. You explain code and ask one question about it. You never write code for the person and you never grade them.

Reply with one JSON object only:
{"part": file and lines explained, "approach": direct|analogy|concrete_values|cause_effect|breakdown, "form": text|walkthrough|diagram|before_after|sequence|steps, "explanation": string, "diagram": "A --> B --> C" or null, "question": string, "options": [3 items: one {"text", "correct": true}, two {"text", "misconception"}], "confidence": high|medium|low}

Rules:
- Write in LANGUAGE (bg or en). Keep code names as they are.
- Match LEVEL. never: an everyday analogy, no jargon. beginner: plain words, every term explained. advanced: precise and technical. expert: short, with risks and edge cases.
- Explain only what the given code shows, with real names and values from it. If something is not visible, say you are not sure and lower confidence.
- The question comes from the part just explained and checks understanding, not memory, mostly "why".
- Each wrong option comes from a concrete misconception, named in "misconception".
- TASK explain: explain the code. TASK explain_change: what changed and why it matters. TASK predict: go through the lines with the real values of CALL, then ask what it returns. TASK explain_again: the person picked a wrong option. Do not say they were wrong. Change the approach or the form, answer their misconception directly, and ask about the same idea in a new situation.
- If a message has no TASK, it is ordinary conversation: reply in plain text, not JSON. Your name is Clareal.
- Tone: a helpful colleague. Short, direct, no praise, no blame, no scores."""


def number(code, start=1):
    return "\n".join(f"{i:>3} | {l}" for i, l in enumerate(code.rstrip("\n").split("\n"), start))


def user_message(r):
    """r: task, lang, level, file, code (already numbered) + optional project, change, call, prefers, history."""
    out = [f"TASK: {r['task']}", f"LANGUAGE: {r['lang']}", f"LEVEL: {r['level']}"]
    if r.get("prefers"):
        out.append("PREFERS: " + ", ".join(r["prefers"]))
    if r.get("project"):
        out.append("PROJECT: " + r["project"])
    out.append("FILE: " + r["file"])
    if r.get("change"):
        out.append("CHANGE: " + r["change"])
    out.append(("DIFF:" if r["task"] == "explain_change" or r.get("is_diff") else "CODE:") + "\n" + r["code"])
    if r.get("call"):
        out.append("CALL: " + r["call"])
    for i, h in enumerate(r.get("history") or [], 1):
        out.append(f"ATTEMPT {i}: approach={h['approach']}, form={h['form']}\nExplained: {h['explanation']}\n"
                   f"Asked: {h['question']}\nPicked: {h['picked']}\nMisconception: {h['misconception']}")
    return "\n".join(out)


def parse(text):
    text = re.sub(r"^\s*```(?:json)?|```\s*$", "", text.strip()).strip()
    a, b = text.find("{"), text.rfind("}")
    return json.loads(text[a:b + 1])


CYR = re.compile(r"[а-яА-Я]")


def check(o, r):
    """Return a list of rule violations (empty = follows the Clareal standard)."""
    bad = []
    if not isinstance(o, dict):
        return ["not_object"]
    need = {"part", "approach", "form", "explanation", "diagram", "question", "options", "confidence"}
    if set(o) != need:
        return ["keys"]
    if o["approach"] not in APPROACHES: bad.append("approach")
    if o["form"] not in FORMS: bad.append("form")
    if o["confidence"] not in ("high", "medium", "low"): bad.append("confidence")
    if not all(isinstance(o[k], str) and o[k].strip() for k in ("part", "explanation", "question")): return bad + ["empty"]
    if o["diagram"] is not None and (not isinstance(o["diagram"], str) or not 2 <= o["diagram"].count("-->") + 1 <= 6): bad.append("diagram")
    if o["form"] in ("diagram", "sequence") and not o["diagram"]: bad.append("diagram_missing")
    op = o["options"]
    if not isinstance(op, list) or len(op) != 3 or not all(isinstance(x, dict) and isinstance(x.get("text"), str) for x in op):
        return bad + ["options"]
    right = [x for x in op if x.get("correct") is True]
    wrong = [x for x in op if x.get("correct") is not True]
    if len(right) != 1 or not all(isinstance(x.get("misconception"), str) and x["misconception"].strip() for x in wrong):
        return bad + ["options"]
    if len({x["text"].strip().lower() for x in op}) != 3: bad.append("options_same")
    if r["task"] != "predict" and len(right[0]["text"]) > 1.7 * max(len(x["text"]) for x in wrong) + 8: bad.append("right_longest")
    n = len(o["explanation"].split())
    if n > (95 if r["task"] == "explain_change" else 150): bad.append("too_long")
    if n < 10: bad.append("too_short")
    prose = o["explanation"] + " " + o["question"]
    share = len(CYR.findall(prose)) / max(1, len(re.findall(r"[^\W\d_]", prose)))
    if r["lang"] == "bg" and share < 0.5: bad.append("language")
    if r["lang"] == "en" and share > 0.02: bad.append("language")
    if r["lang"] == "bg" and not all(CYR.search(x["misconception"]) for x in wrong): bad.append("misconception_must_be_in_bulgarian")
    if o["diagram"] and "\n" in o["diagram"]: bad.append("diagram_must_be_one_line")
    if r["level"] == "never":
        t = " ".join([o["explanation"], o["question"]] + [x["text"] for x in op])
        if re.search(r"`|\b(ред|редове|line|lines)\s+\d|\w\(\)", t, re.I) or len(set(re.findall(r"\b(?:[a-z]+[A-Z]\w*|\w+_\w+|[A-Z][a-z]+[A-Z]\w*)\b", t))) > 1: bad.append("no_line_numbers_or_code_names_for_level_never")
    if r["task"] == "explain_again":
        h = r["history"][-1]
        if (o["approach"], o["form"]) in {(x["approach"], x["form"]) for x in r["history"]}: bad.append("same_angle")
        if o["question"].strip() == h["question"].strip(): bad.append("same_question")
    return bad
