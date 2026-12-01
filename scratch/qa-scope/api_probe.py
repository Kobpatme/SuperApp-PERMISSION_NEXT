import sys, json, re, urllib.request, urllib.error, os

SESSIONS = r"D:/WebApp/SuperApp PERMISSION_NEXT/.data/audit-2026-12-01/test-sessions.md"
BASE = "http://127.0.0.1:3400"
SCRATCH = r"D:/WebApp/SuperApp PERMISSION_NEXT/scratch/qa-scope"

def load_tokens():
    text = open(SESSIONS, encoding="utf-8").read()
    tokens = {}
    for line in text.splitlines():
        m = re.match(r'^\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\s*$', line)
        if m:
            role = m.group(1).strip()
            tok = m.group(3).strip().strip('`')
            rl = role.lower()
            if 'admin' in rl: tokens['admin'] = tok
            elif 'manager' in rl: tokens['manager'] = tok
            elif 'staff' in rl: tokens['staff'] = tok
            elif 'selected' in rl: tokens['selected'] = tok
    return tokens

def fetch(role, path, method="GET", body=None):
    tokens = load_tokens()
    tok = tokens.get(role)
    if not tok:
        print("ROLES_LOADED:", sorted(tokens.keys()))
        sys.exit(2)
    req = urllib.request.Request(BASE + path, method=method,
                                 headers={"Cookie": f"pn_session={tok}"})
    data = None
    if body is not None:
        req.add_header("Content-Type", "application/json")
        data = json.dumps(body).encode() if not isinstance(body, bytes) else body
    try:
        with urllib.request.urlopen(req, data=data) as resp:
            return resp.status, resp.read().decode("utf-8", "replace"), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace"), dict(e.headers)

def save(name, result):
    os.makedirs(SCRATCH, exist_ok=True)
    with open(os.path.join(SCRATCH, name + ".json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)

if __name__ == "__main__":
    role = sys.argv[1]
    path = sys.argv[2]
    method = sys.argv[3] if len(sys.argv) > 3 else "GET"
    st, body, hdr = fetch(role, path, method)
    tag = f"{role}_{path.strip('/').replace('/', '_').replace('?', '_').replace('&', '_') or 'root'}"
    save(tag, {"status": st, "method": method, "path": path, "role": role, "body": body})
    print(f"HTTP {st}  {method} {path}  [{role}]  saved -> {tag}.json")
    print(body[:700])
    if len(body) > 700:
        print(f"... (body truncated, {len(body)} total chars) ...")
