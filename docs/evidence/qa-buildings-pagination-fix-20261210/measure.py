"""Measure authenticated building pagination without recording the session cookie."""
import html.parser
import json
import pathlib
import re
import sys
import urllib.request
from urllib.parse import urljoin

ROOT = "http://127.0.0.1:3000"
TOKEN = pathlib.Path(".data/qa-token-buildings.txt").read_text().strip()


class BuildingsHTML(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.cards = 0
        self.links = []
        self.ids = []
        self.map_markers = 0
        self.in_pagination = False
        self.pagination_depth = 0

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        classes = attributes.get("class", "").split()
        if "permission-overview-card" in classes:
            self.cards += 1
        if "permission-pagination" in classes:
            self.in_pagination = True
            self.pagination_depth = 1
        elif self.in_pagination and tag == "nav":
            self.pagination_depth += 1
        if self.in_pagination and tag == "a":
            self.links.append(attributes.get("href", ""))
        if tag == "a" and attributes.get("href", "").startswith("/buildings/"):
            self.ids.append(attributes["href"])
        if "permission-view-toggle" in classes:
            self.map_markers += 1

    def handle_endtag(self, tag):
        if self.in_pagination and tag == "nav":
            self.pagination_depth -= 1
            if self.pagination_depth == 0:
                self.in_pagination = False


def fetch(path):
    request = urllib.request.Request(urljoin(ROOT, path), headers={"Cookie": f"pn_session={TOKEN}"})
    with urllib.request.urlopen(request, timeout=90) as response:
        body = response.read().decode("utf-8")
        status = response.status
    parser = BuildingsHTML()
    parser.feed(body)
    return {"url": path, "status": status, "cards": parser.cards,
            "pagination_hrefs": parser.links, "view_toggle_markers": parser.map_markers}, parser.ids


page1, ids = fetch("/buildings?view=list")
next_url = next((link for link in page1["pagination_hrefs"] if "page=2" in link), None)
page2, _ = fetch(next_url) if next_url else (None, [])
map_page, _ = fetch("/buildings")
no_view, _ = fetch(next_url.replace("view=list&", "").replace("&view=list", "")) if next_url else (None, [])
detail_id = next((id for id in ids if re.fullmatch(r"/buildings/[0-9a-f-]{36}", id)), None)
detail, _ = fetch(detail_id) if detail_id else (None, [])
result = {"page1": page1, "page2": page2, "page2_without_view": no_view,
          "default_map": map_page, "detail": detail}
output = pathlib.Path(__file__).with_name(f"{sys.argv[1]}.json")
output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result, ensure_ascii=False, indent=2))
