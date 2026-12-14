"""Sanitize a real Claude Code transcript (JSONL) into a test fixture.

Keeps structure, ids, timestamps, tool names, usage numbers and models.
Replaces every free-text string (prompts, outputs, file contents, commands)
with neutral placeholders so no personal content leaves the machine.

usage: python sanitize_transcript.py <in.jsonl> <out.jsonl> <project-name> [max_lines]
"""
import hashlib
import json
import re
import sys

KEEP = {
    "type", "subtype", "role", "model", "id", "uuid", "parentUuid", "sessionId", "agentId",
    "tool_use_id", "timestamp", "stop_reason", "version", "agentType", "messageId", "level",
    "service_tier", "operation", "permissionMode", "entrypoint", "subagent_type", "skill",
}
DROP_LINE_TYPES = {"api-request-blob", "api-request", "api-request-shape", "data-flow-records",
                   "file-history-snapshot", "file-history-delta", "bridge-session", "api-request-route"}

def h(s):
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:6]

def fake_cwd(project):
    return f"C:\\Users\\dev\\projects\\{project}"

def fake_path(p, project):
    m = re.search(r"[\\/]skills[\\/]([^\\/]+)[\\/]SKILL\.md$", p)
    if m:
        return f"C:\\Users\\dev\\.claude\\skills\\{m.group(1)}\\SKILL.md"
    ext = re.search(r"\.[A-Za-z0-9]{1,6}$", p)
    return f"{fake_cwd(project)}\\src\\file_{h(p)}{ext.group(0) if ext else ''}"

def fake_command(cmd):
    c = cmd.lower()
    if re.search(r"\b(vitest|jest|pytest|playwright|cargo test)\b|\btest\b", c):
        return "pnpm test"
    if re.match(r"\s*(cd [^&;]*(&&|;)\s*)?git\b", c):
        return "git status"
    if re.search(r"\b(npm|pnpm|pip|cargo)\b.*\b(install|add)\b", c):
        return "pnpm install"
    return "ls"

def scrub(v, project, key=None):
    if isinstance(v, dict):
        return {k: scrub(x, project, k) for k, x in v.items() if k not in ("signature", "thinking")}
    if isinstance(v, list):
        return [scrub(x, project) for x in v]
    if isinstance(v, str):
        if key in KEEP:
            return v
        if key in ("cwd",):
            return fake_cwd(project)
        return "<redacted>"
    return v

def sanitize_tool_input(name, inp, project):
    out = {}
    for k, v in (inp or {}).items():
        if not isinstance(v, str):
            out[k] = scrub(v, project, k)
        elif k == "command":
            out[k] = fake_command(v)
        elif k in ("file_path", "notebook_path", "path"):
            out[k] = fake_path(v, project)
        elif k in ("skill", "subagent_type"):
            out[k] = v
        elif k == "description":
            out[k] = "örnek açıklama"
        else:
            out[k] = "<redacted>"
    return out

def sanitize(o, project, n):
    t = o.get("type")
    o = dict(o)
    msg = o.get("message")
    o = {k: v for k, v in o.items() if k != "message"}
    o = scrub(o, project)
    if isinstance(msg, dict):
        m = {k: v for k, v in msg.items() if k in ("id", "role", "model", "type", "stop_reason", "usage")}
        if "usage" in m:
            m["usage"] = {k: v for k, v in m["usage"].items() if isinstance(v, (int, float))}
        c = msg.get("content")
        if isinstance(c, str):
            m["content"] = f"Örnek istek {n}: şu dosyayı düzelt"
        elif isinstance(c, list):
            blocks = []
            for b in c:
                if not isinstance(b, dict):
                    continue
                bt = b.get("type")
                if bt == "tool_use":
                    blocks.append({"type": "tool_use", "id": b.get("id"), "name": b.get("name"),
                                   "input": sanitize_tool_input(b.get("name"), b.get("input"), project)})
                elif bt == "tool_result":
                    blocks.append({"type": "tool_result", "tool_use_id": b.get("tool_use_id"),
                                   "is_error": bool(b.get("is_error")), "content": "<redacted>"})
                elif bt == "text":
                    blocks.append({"type": "text", "text": "<redacted>"})
                elif bt == "thinking":
                    blocks.append({"type": "thinking", "thinking": ""})
                else:
                    blocks.append({"type": bt})
            m["content"] = blocks
        o["message"] = m
    return o

def main():
    src, dst, project = sys.argv[1], sys.argv[2], sys.argv[3]
    limit = int(sys.argv[4]) if len(sys.argv) > 4 else 10**9
    n = 0
    with open(src, encoding="utf-8", errors="replace") as f, open(dst, "w", encoding="utf-8", newline="\n") as w:
        for line in f:
            try:
                o = json.loads(line)
            except Exception:
                continue
            if o.get("type") in DROP_LINE_TYPES:
                continue
            n += 1
            if n > limit:
                break
            w.write(json.dumps(sanitize(o, project, n), ensure_ascii=False) + "\n")

if __name__ == "__main__":
    main()
