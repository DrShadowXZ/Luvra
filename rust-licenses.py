"""Run from the audit workspace after rust-target.py and notice collection."""
import json
from pathlib import Path
t={(s[0],s[1][1:]) for s in map(str.split,open('rust-target.txt'))}
rows=[]
for a in json.load(open('rust-attribution.json')):
 if (a['name'],a['version']) not in t:continue
 h=a['sha256']
 files=[str(p) for d in ('crate-notices','additional','candidate-notices') for p in sorted((Path(d)/h).glob('*')) if p.is_file()]
 if a['name']=='hexf-parse':files.append('org.kde.Platform/licenses/flatpak-kde-runtime/qtwebengine/LICENSES/CC0-1.0.txt')
 assert files,a['name']
 term=a['terms']
 choice=('Apache-2.0 AND Unicode-3.0' if 'AND Unicode' in term else 'Apache-2.0' if 'Apache-2.0' in term else 'MIT' if 'Unlicense' in term else term)
 rows.append(dict(name=a['name'],version=a['version'],sha256=h,declared=term,proposed=choice,files=files))
print(len(rows))
Path('rust-licenses.json').write_text(json.dumps(rows,indent=2))
