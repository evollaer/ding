"""盯盘看板本地服务：静态托管 + 行情代理 + 自选持久化 + 分析任务队列。"""
import os
import json
import uuid
import subprocess
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(BASE, "data")
WEB = os.path.join(BASE, "web")
WESTOCK = r"C:\Users\Evollaer666\.local\bin\westock.exe"

FIELDS = [
    ("code", "代码"), ("name", "名称"), ("price", "现价"), ("prev_close", "昨收"),
    ("open", "今开"), ("high", "最高"), ("low", "最低"), ("change", "涨跌"),
    ("change_percent", "涨跌幅%"), ("turnover_rate", "换手率%"), ("volume_ratio", "量比"),
    ("amount", "成交额"), ("pe_ratio", "PE(TTM)"), ("pb_ratio", "PB"),
    ("dividend_ratio_ttm", "股息率%"), ("total_market_cap", "总市值(亿)"),
    ("chg_5d", "5日%"), ("chg_20d", "20日%"), ("chg_60d", "60日%"), ("chg_ytd", "年内%"),
    ("high_52week", "52周高"), ("low_52week", "52周低"), ("time", "时间"),
]


def jpath(name):
    return os.path.join(DATA, name)


def load(name, default):
    p = jpath(name)
    if not os.path.exists(p):
        return default
    try:
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save(name, obj):
    with open(jpath(name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


def get_quotes(codes):
    if not codes:
        return []
    try:
        r = subprocess.run([WESTOCK, "quote", codes], capture_output=True, timeout=40)
        out = r.stdout
        if isinstance(out, bytes):
            out = out.decode("utf-8", "replace")
        lines = [l.strip() for l in out.splitlines() if l.strip().startswith("|")]
        if len(lines) < 3:
            return []
        header = [c.strip() for c in lines[0].strip("|").split("|")]
        rows = []
        for line in lines[2:]:
            cells = [c.strip() for c in line.strip("|").split("|")]
            if len(cells) != len(header):
                continue
            d = dict(zip(header, cells))
            rows.append({k: d.get(k, "") for k, _ in FIELDS})
        return rows
    except Exception as e:
        return [{"error": str(e)}]


DEFAULT_WATCHLIST = {
    "groups": [
        {"id": "core", "name": "核心持仓"},
        {"id": "watch", "name": "重点关注"},
    ],
    "stocks": [
        {"code": "sz002594", "name": "比亚迪", "group": "core"},
        {"code": "sz300124", "name": "汇川技术", "group": "core"},
        {"code": "sz002050", "name": "三花智控", "group": "core"},
        {"code": "sh600989", "name": "宝丰能源", "group": "core"},
        {"code": "sh603986", "name": "兆易创新", "group": "watch"},
        {"code": "sh688111", "name": "金山办公", "group": "watch"},
    ],
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        path = u.path
        qs = parse_qs(u.query)
        if path in ("/", "/index.html"):
            return self._send(200, open(os.path.join(WEB, "index.html"), "r", encoding="utf-8").read(), "text/html; charset=utf-8")
        if path in ("/app.js", "/style.css"):
            ctype = "application/javascript; charset=utf-8" if path.endswith(".js") else "text/css; charset=utf-8"
            return self._send(200, open(os.path.join(WEB, path.lstrip("/")), "r", encoding="utf-8").read(), ctype)
        if path == "/api/quote":
            codes = qs.get("codes", [""])[0]
            return self._send(200, {"rows": get_quotes(codes), "fields": FIELDS})
        if path == "/api/watchlist":
            return self._send(200, load("watchlist.json", DEFAULT_WATCHLIST))
        if path == "/api/pending":
            return self._send(200, load("pending.json", []))
        if path == "/api/history":
            return self._send(200, load("history.json", []))
        return self._send(404, {"error": "not found"})

    def do_POST(self):
        u = urlparse(self.path)
        path = u.path
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            body = {}
        if path == "/api/watchlist":
            save("watchlist.json", body)
            return self._send(200, {"ok": True})
        if path == "/api/analyze":
            pending = load("pending.json", [])
            task = {
                "id": uuid.uuid4().hex[:8],
                "code": body.get("code", ""),
                "name": body.get("name", ""),
                "quote": body.get("quote", {}),
                "requirement": body.get("requirement", ""),
                "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "status": "pending",
            }
            pending.append(task)
            save("pending.json", pending)
            return self._send(200, {"ok": True, "task_id": task["id"]})
        if path == "/api/result":
            task_id = body.get("task_id", "")
            content = body.get("content", "")
            pending = load("pending.json", [])
            target = next((t for t in pending if t.get("id") == task_id), None)
            if not target:
                return self._send(404, {"error": "task not found"})
            target["status"] = "done"
            target["result"] = content
            target["done_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            history = load("history.json", [])
            history.insert(0, target)
            save("history.json", history)
            save("pending.json", [t for t in pending if t.get("id") != task_id])
            return self._send(200, {"ok": True})
        return self._send(404, {"error": "not found"})


if __name__ == "__main__":
    os.makedirs(DATA, exist_ok=True)
    if not os.path.exists(jpath("watchlist.json")):
        save("watchlist.json", DEFAULT_WATCHLIST)
    for n in ("pending.json", "history.json"):
        if not os.path.exists(jpath(n)):
            save(n, [])
    srv = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    print("stock-monitor running at http://127.0.0.1:8765")
    srv.serve_forever()
