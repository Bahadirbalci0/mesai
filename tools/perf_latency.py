"""Hook → app latency (§12): POST Claude Code-style hook events, time the HTTP answer and the time
until the event is stored (the same moment it is emitted to the window)."""
import json, os, sqlite3, statistics, time, urllib.request, winreg

tok = winreg.QueryValueEx(winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment"), "AJAN_OFISI_TOKEN")[0]
db = os.path.expandvars(r"%APPDATA%\com.bahadirbalci0.mesai\ajan-ofisi.db")
cwd = os.getcwd()  # run from the project folder: the probe session lands in its room
sid = "olcum-faz11-0001"

def post(body):
    req = urllib.request.Request("http://127.0.0.1:47821/hook", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "X-Ajan-Ofisi": tok})
    t = time.perf_counter(); urllib.request.urlopen(req, timeout=2).read(); return (time.perf_counter() - t) * 1000

con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
def count():
    return con.execute("select count(*) from events where session_id=?", (sid,)).fetchone()[0]

post({"hook_event_name": "SessionStart", "session_id": sid, "cwd": cwd, "source": "startup"})
time.sleep(0.5)
rtt, stored = [], []
for i in range(20):
    n = count()
    t0 = time.perf_counter()
    rtt.append(post({"hook_event_name": "PreToolUse", "session_id": sid, "cwd": cwd, "tool_name": "Read",
                     "tool_input": {"file_path": f"olcum{i}.txt"}, "tool_use_id": f"olcum-{i}"}))
    while count() == n and time.perf_counter() - t0 < 2:
        time.sleep(0.002)
    stored.append((time.perf_counter() - t0) * 1000)
    post({"hook_event_name": "PostToolUse", "session_id": sid, "cwd": cwd, "tool_name": "Read", "tool_use_id": f"olcum-{i}"})
    time.sleep(0.1)
post({"hook_event_name": "SessionEnd", "session_id": sid, "cwd": cwd, "reason": "other"})
q = lambda v: f"median {statistics.median(v):.1f} ms, max {max(v):.1f} ms"
print("HTTP answer:", q(rtt)); print("stored + emitted:", q(stored))
