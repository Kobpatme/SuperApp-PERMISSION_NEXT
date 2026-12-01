text = open(r"D:/WebApp/SuperApp PERMISSION_NEXT/.data/audit-2026-12-01/test-sessions.md", encoding="utf-8").read()
import re
for i, line in enumerate(text.splitlines(), 1):
    if line.startswith("||"):
        m = re.match(r'^\|\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\|\s*$', line)
        print(i, "MATCH" if m else "NOMATCH", "|", repr(line))
