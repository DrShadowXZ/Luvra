"""Run inside the review cache. Bind each runtime source to its local input."""
from pathlib import Path
import json,tarfile,hashlib
load=lambda n:json.loads(Path(n+'.json').read_text())
modules={x['element'] for x in load('runtime-map') if x['element']}
archives={}
for prefix in ('freedesktop','kde'):
 name=prefix+'-recipes.tar.gz'
 with tarfile.open(name) as t:
  archives[name]={m.name.partition('/')[2] for m in t}
def digest(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
files={p:digest(p) for p in [*[p for p in Path('libraries').iterdir() if p.is_file()],*Path('.').glob('qt*.tar.xz'),*map(Path,['qtwebengine.tar.gz','cpython.tar.gz','glibc.tar.gz','pyside.tar.gz'])]}
rows=[]
for i in load('runtime-inputs'):
 mods=modules.intersection(i['modules'])
 if not mods:continue
 s=i['source'];k=s['type'];f=None
 if k in ('patch','dir'):
  f=next((name for name,paths in archives.items() if s['path'] in paths),None)
 elif k=='archive':
  f=next((p for p,h in files.items() if h==s['sha256']),None)
 elif k=='git':
  rev=s['commit'][-40:]
  for p in files:
   if rev in p.name or rev in tarfile.open(p).pax_headers.get('comment',''):f=p;break
 if not f:print('UNMATCHED',sorted(mods),s.get('path') or s.get('url'))
 rows.append(dict(modules=sorted(mods),source=s,local=str(f) if f else None,sha256=files.get(f)))
print(len(modules),'modules',len(rows),'inputs',sum(bool(x['local']) for x in rows),'mapped')
Path('runtime-correspondence.json').write_text(json.dumps(rows,indent=2))
