text = open(r"D:/WebApp/SuperApp PERMISSION_NEXT/.data/audit-2026-12-01/test-sessions.md", encoding="utf-8").read()
for i, line in enumerate(text.splitlines(), 1):
    if "@local.invalid" in line:
        print(i, repr(line))
