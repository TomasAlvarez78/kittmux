#!/usr/bin/env python3
"""Converts herdr's agent-detection TOML files into src/agents/rules/*.js.

Usage: port-rules.py <folder with the .toml files> <herdr commit>
Only needed when updating the rules; kittmux itself doesn't use Python.
"""
import json, pathlib, re, sys, tomllib

FILES = {"claude": "claude", "codex": "codex", "antigravity": "antigravity", "github-copilot": "copilot"}
OUT = pathlib.Path(__file__).resolve().parent.parent / "src/agents/rules"


def convert(pattern):
    """Rust regex syntax to a JavaScript literal."""
    flags = set("u")
    pattern = pattern.strip("\n") if "\n" in pattern else pattern
    m = re.match(r"\s*\(\?([imsx]+)\)", pattern)
    if m:
        flags |= set(m[1])
        pattern = pattern[m.end():]
    if "x" in flags:  # Verbose mode: unescaped whitespace means nothing.
        if "#" in pattern:
            raise ValueError("comments in verbose patterns aren't handled")
        pattern = re.sub(r"(?<!\\)\s+", "", pattern)
        flags.discard("x")
    if "(?" in re.sub(r"\\.|\(\?(?::|=|!|<)", "", pattern):
        raise ValueError(f"unsupported inline flags: {pattern}")
    pattern = re.sub(r"\\x\{([0-9A-Fa-f]+)\}", r"\\u{\1}", pattern)
    pattern = pattern.replace(r"\A", r"(?<![\s\S])").replace(r"\z", r"(?![\s\S])")
    pattern = pattern.replace("/", r"\/").replace("\n", r"\n")
    return f"/{pattern}/{''.join(sorted(flags))}"


def gate(g, pad):
    out = []
    if g.get("contains"):
        out.append(f"contains: {json.dumps([c.lower() for c in g['contains']], ensure_ascii=False)}")
    for key, name in (("regex", "regex"), ("line_regex", "lineRegex")):
        if g.get(key):
            out.append(f"{name}: [{', '.join(convert(p) for p in g[key])}]")
    for key in ("all", "any", "not"):
        if g.get(key):
            inner = "".join(f"\n{pad}  {{ {', '.join(gate(n, pad + '  '))} }}," for n in g[key])
            out.append(f"{key}: [{inner}\n{pad}]")
    return out


source, commit = pathlib.Path(sys.argv[1]), sys.argv[2]
for src, name in FILES.items():
    data = tomllib.loads((source / f"{src}.toml").read_text())
    lines = [
        f"// Adapted from herdr (Apache-2.0), distribution/agent-detection/{src}.toml",
        f"// at commit {commit}, version {data['version']}.",
        "// Converted to JavaScript by scripts/port-rules.py. See NOTICE.",
        "export default [",
    ]
    for r in data["rules"]:
        fields = [f"id: '{r['id']}'", f"state: '{r['state']}'", f"priority: {r['priority']}",
                  f"region: '{r.get('region', 'whole_recent')}'"]
        if r.get("skip_state_update"):
            fields.append("skip: true")
        fields += gate(r, "    ")
        lines += ["  {"] + [f"    {f}," for f in fields] + ["  },"]
    (OUT / f"{name}.js").write_text("\n".join(lines + ["];", ""]))
