text = open(r"D:/WebApp/SuperApp PERMISSION_NEXT/.data/audit-2026-12-01/test-sessions.md", encoding="utf-8").read()
lines = text.splitlines()
print("TOTAL_LINES:", len(lines))
for i, line in enumerate(lines[:10], 1):
    print(i, repr(line))
print("---PIPE_LINES---")
for i, line in enumerate(lines, 1):
    if line.startswith("||"):
        print("PIPE_LINE", i, repr(line[:70]))
