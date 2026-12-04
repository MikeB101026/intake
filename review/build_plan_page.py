"""Build review/intake-v40-plan.html from review/plan.json + review/verified.json (static, complete at rest)."""
import html, json, pathlib
from collections import Counter

HERE = pathlib.Path(__file__).resolve().parent
plan = json.loads((HERE / "plan.json").read_text(encoding="utf-8"))
verified = json.loads((HERE / "verified.json").read_text(encoding="utf-8"))

def e(s):
    return html.escape(str(s).replace("�", "…"))

verdicts = Counter(x["verdict"] for a in verified for x in a["checked"])
missed = sum(len(a["missed"]) for a in verified)
items = [it for g in plan["groups"] for it in g["items"]]
sev = Counter(it["severity"] for it in items)
SEV = {"high": "High", "medium": "Medium", "low": "Low"}
EFF = {"S": "Small job", "M": "Medium job", "L": "Big job"}

def item_html(it):
    return f"""<li class="item sev-{it['severity']}">
  <div class="item-head"><span class="tag sev">{SEV[it['severity']]}</span><span class="tag eff">{EFF[it['effort']]}</span>
  <h3>{e(it['title'])}</h3></div>
  <p><b>Now:</b> {e(it['what_happens_now'])}</p>
  <p><b>Change:</b> {e(it['change'])}</p>
  <p class="ids">{' · '.join(e(i) for i in it['ids'])}</p>
</li>"""

groups = "\n".join(f"""<section class="group" id="g{n}">
  <h2>{e(g['name'])} <span class="count">{len(g['items'])}</span></h2>
  <p class="why">{e(g['why'])}</p>
  <ul class="items">{''.join(item_html(it) for it in g['items'])}</ul>
</section>""" for n, g in enumerate(plan["groups"], 1))

toc = "".join(f'<a href="#g{n}">{e(g["name"])} <span>{len(g["items"])}</span></a>' for n, g in enumerate(plan["groups"], 1))
order = "".join(f"<li>{e(s.split('. ', 1)[1] if s[:3].strip(' .').isdigit() else s)}</li>" for s in plan["v40_order"])
questions = "".join(f"<li>{e(q)}</li>" for q in plan["open_questions"])
rejected = "".join(f"<li><span class='mono'>{e(r['id'])}</span> {e(r['reason'])}</li>" for r in plan["rejected"])

page = f"""<title>Intake v40 Plan</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
/* Layout: one reading column; a sticky group index; each finding is a shipping-label-like slip with severity tape on its edge. */
:root {{
  --bg: #eef1f3; --surface: #ffffff; --ink: #1b2329; --muted: #5a6872; --line: #d3dade;
  --tape: #f2c230; --tape-ink: #2a2100;
  --high: #c2412d; --med: #b7791f; --low: #4b7a5e;
  --display: "Barlow Condensed", "Arial Narrow", sans-serif; --body: "Barlow", system-ui, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, Consolas, monospace;
}}
@media (prefers-color-scheme: dark) {{ :root:not([data-theme="light"]) {{
  --bg: #14191d; --surface: #1d252b; --ink: #e6ebee; --muted: #9aa8b1; --line: #2f3a42;
  --tape: #e5b822; --tape-ink: #1e1800; --high: #ef7a63; --med: #e0a54a; --low: #7fb894; color-scheme: dark }} }}
:root[data-theme="dark"] {{
  --bg: #14191d; --surface: #1d252b; --ink: #e6ebee; --muted: #9aa8b1; --line: #2f3a42;
  --tape: #e5b822; --tape-ink: #1e1800; --high: #ef7a63; --med: #e0a54a; --low: #7fb894; color-scheme: dark }}
body {{ background: var(--bg); color: var(--ink); font: 16px/1.5 var(--body); }}
.wrap {{ max-width: 46rem; margin: 0 auto; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 28px 56px; display: grid; gap: 28px; }}
header {{ display: grid; gap: 10px; }}
.eyebrow {{ font: 600 .8rem/1 var(--body); letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }}
h1 {{ font: 700 clamp(2.2rem, 8vw, 3.2rem)/1 var(--display); margin: 0; text-wrap: balance; }}
h1 mark {{ background: var(--tape); color: var(--tape-ink); padding: 0 .18em; }}
.lede {{ margin: 0; max-width: 65ch; }}
.stats {{ display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }}
.stats li {{ background: var(--surface); border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px; font-size: .9rem; color: var(--muted); }}
.stats b {{ color: var(--ink); font-variant-numeric: tabular-nums; }}
h2 {{ font: 700 1.6rem/1.1 var(--display); margin: 0; letter-spacing: .01em; text-wrap: balance; }}
.panel {{ background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 16px 18px; display: grid; gap: 10px; }}
.panel.ask {{ border-left: 6px solid var(--tape); }}
.panel ol, .panel ul {{ margin: 0; padding-left: 1.3em; display: grid; gap: 8px; }}
nav.toc {{ position: sticky; top: env(safe-area-inset-top, 0px); z-index: 5; background: var(--bg); padding-block: 8px; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--line); }}
body::before {{ content: ""; position: fixed; inset: 0 0 auto; height: env(safe-area-inset-top, 0px); z-index: 10; background: var(--bg); }}
nav.toc a {{ flex: none; text-decoration: none; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 999px; padding: 6px 12px; font-size: .88rem; font-weight: 500; }}
nav.toc a span {{ color: var(--muted); font-variant-numeric: tabular-nums; margin-left: 4px; }}
nav.toc a:focus-visible, a:focus-visible {{ outline: 2px solid var(--tape); outline-offset: 2px; }}
.group {{ display: grid; gap: 10px; scroll-margin-top: 64px; }}
.count {{ font: 500 .9rem var(--mono); color: var(--muted); vertical-align: middle; }}
.why {{ margin: 0; color: var(--muted); max-width: 65ch; }}
.items {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }}
.item {{ background: var(--surface); border: 1px solid var(--line); border-left: 6px solid var(--c); border-radius: 6px; padding: 12px 14px; display: grid; gap: 6px; min-width: 0; }}
.item.sev-high {{ --c: var(--high); }} .item.sev-medium {{ --c: var(--med); }} .item.sev-low {{ --c: var(--low); }}
.item-head {{ display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; }}
.item h3 {{ flex-basis: 100%; margin: 2px 0 0; font: 600 1.08rem/1.3 var(--body); text-wrap: balance; }}
.item p {{ margin: 0; }}
.tag {{ font: 600 .72rem/1 var(--body); letter-spacing: .08em; text-transform: uppercase; padding: 4px 7px; border-radius: 4px; }}
.tag.sev {{ background: var(--c); color: var(--surface); }}
.tag.eff {{ border: 1px solid var(--line); color: var(--muted); }}
.ids, .mono {{ font: .78rem var(--mono); color: var(--muted); overflow-wrap: anywhere; }}
footer {{ color: var(--muted); font-size: .9rem; display: grid; gap: 8px; }}
footer ul {{ margin: 0; padding-left: 1.2em; display: grid; gap: 6px; }}
@media (prefers-reduced-motion: no-preference) {{ html {{ scroll-behavior: smooth; }} }}
</style>
<div class="wrap">
<header>
  <span class="eyebrow">700 Islands Intake · phone app v39 + backend v10 · 4 Dec 2026</span>
  <h1>What to improve for <mark>v40</mark></h1>
  <p class="lede">{e(plan['headline'])}</p>
  <ul class="stats">
    <li><b>{len(items)}</b> improvements</li><li><b>{sev['high']}</b> high</li><li><b>{sev['medium']}</b> medium</li><li><b>{sev['low']}</b> low</li>
    <li>Astra found <b>{sum(verdicts.values())}</b>, Claude confirmed <b>{verdicts['confirmed']}</b>, corrected <b>{verdicts['partly']}</b>, threw out <b>{verdicts['wrong']}</b>, added <b>{missed}</b></li>
  </ul>
</header>
<section class="panel ask"><h2>Your decisions</h2><ul>{questions}</ul></section>
<section class="panel"><h2>Build order for v40</h2><ol>{order}</ol></section>
<nav class="toc" aria-label="Groups">{toc}</nav>
{groups}
<footer>
  <h2>Thrown out</h2><ul>{rejected}</ul>
  <p>How this was made: Astra 6 (OpenAI gpt-6-luna, high effort) reviewed the code in seven read-only passes: reliability, backend, the unmerged v38 branch, speed, layout, new buttons and cleanup. Seven Claude Opus 5.5 agents then checked every claim against the actual lines, and one more ranked the result. Nothing in the app or the sheet was changed. Not covered: the laptop's printer program, which is not on GitHub or in Drive.</p>
</footer>
</div>
"""
out = HERE / "intake-v40-plan.html"
out.write_text(page, encoding="utf-8")
print(out, len(page))
