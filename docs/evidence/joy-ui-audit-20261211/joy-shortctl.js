const d = require("../docs/evidence/joy-ui-audit-20261211/joy-ui-audit.json");
for (const r of d.results) {
  if (!r.shortControls || !r.shortControls.length) continue;
  console.log(r.viewport, r.route);
  for (const s of r.shortControls) console.log("   " + s.h + "px", JSON.stringify(s.label), "|", s.cls);
}
