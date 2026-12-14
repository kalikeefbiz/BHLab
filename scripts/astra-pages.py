"""Render project-owned Markdown for static delivery. Uses Markdown 3.9."""
import re
import html
from pathlib import Path
import markdown

root = Path(__file__).resolve().parents[1]
out = root/'public/astra'
style = """
:root{color-scheme:dark;--gold:#ffbc60;--muted:#aab6c0;--line:#30404e}
*{box-sizing:border-box}html{background:#0d1116;color:#e6edf4;font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
body{margin:0}main,nav,footer{width:min(100% - 40px,860px);margin:auto}
header{border-bottom:1px solid var(--line);background:#0b0f14}
nav{display:flex;gap:6px 20px;align-items:center;padding:18px 0;flex-wrap:wrap;font-size:.88rem}
nav strong{letter-spacing:.13em;color:#f8fbff;text-transform:uppercase;font-size:.81rem;margin-right:auto}
nav a,footer a{color:var(--muted);text-decoration:none}
a{color:var(--gold);text-underline-offset:.23em;text-decoration-thickness:1px}a:hover,a[aria-current]{color:#fff}
main{padding-top:clamp(34px,7vw,80px);padding-bottom:54px}
small{font:600 .78rem/1.35 ui-monospace,monospace;letter-spacing:.18em;color:var(--gold);text-transform:uppercase}
h1,h2,h3{line-height:1.17;letter-spacing:-.026em;text-wrap:balance;color:#fafbfd}h1{font-size:clamp(2rem,5.3vw,3.5rem);margin:.35em 0 .5em}h2{font-size:clamp(1.35rem,3vw,1.67rem);border-top:1px solid var(--line);margin-top:1.7em;padding-top:1.3em}
p,li,td{color:#c1cbd4;overflow-wrap:anywhere}strong,b{color:#fff}li+li{margin-top:.66em}li::marker{color:var(--gold)}
pre,code{font: .89rem/1.65 ui-monospace,SFMono-Regular,Consolas,monospace;color:#b9efd9}
pre,.frame{overflow:auto;margin:1.6em 0;border:1px solid var(--line);background:#141b23;border-radius:10px}
pre{padding:16px}table{border-collapse:collapse;width:100%;font-size:.93rem}
td,th{text-align:left;padding:11px 16px;vertical-align:top}td{border-top:1px solid #283744}td:first-child{color:white}
th{font-weight:600;background:#1c2631}footer{padding:22px 0 42px;border-top:1px solid var(--line);font-size:.92rem;color:var(--muted)}
@media(max-width:560px){html{font-size:15px}td,th{padding:9px}nav{gap:8px 13px}nav strong{width:100%}ul,ol{padding-left:1.25em}}
"""
for source, name, title in [
    (root/'docs/MOTION-III-MILESTONES.md','index.html','Milestones'),
    (root/'docs/MOTION-III.md','guide.html','Integration'),
    (out/'REPORT.md','report.html','Validation'),
]:
    text = source.read_text()
    if name!='index.html':
        text=re.sub(r'^\[Open the showroom\].*\n','',text,flags=re.M)
    body = markdown.markdown(text,extensions=['tables','fenced_code','sane_lists'])
    body = body.replace('<table>', '<div class="frame"><table>').replace('</table>','</table></div>')
    navigation = ''.join(
        f'<a href="{url}"'+(' aria-current="page"' if label == title else '')+f'>{html.escape(label)}</a>'
        for url,label in [('../character/3/','Showroom'),('index.html','Milestones'),('guide.html','Integration'),('report.html','Validation'),('Astra.zip','Source kit')])
    document = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · Motion Lab III · Black House Lab</title><style>{style}</style></head>
<body><header><nav><strong>Black House Lab</strong>{navigation}</nav></header>
<main><small>Astra A01 &nbsp; / &nbsp; {title}</small>{body}</main>
<footer><a href="../character/3/">Open the interactive showroom →</a></footer></body></html>
"""
    (out/name).write_text(document)
