from pathlib import Path
import tarfile,re,json,hashlib
root=Path('library-credits');root.mkdir(exist_ok=True)
results={}
for p in sorted(Path('libraries').iterdir()):
 if not p.is_file():continue
 try:
  with tarfile.open(p) as t:
   d=root/p.name
   count=0
   if (d/"index.txt").exists():(d/"index.txt").write_text("")
   for f in t:
    if f.isfile() and f.size<=1500000 and re.fullmatch(r'(copying|copyright|licen[sc]es?|notice|authors|patents|legal)([._-].*)?',Path(f.name).name,re.I):
     d.mkdir(exist_ok=True)
     name=hashlib.sha256(f.name.encode()).hexdigest()[:12]+'-'+Path(f.name).name
     (d/name).write_bytes(t.extractfile(f).read());count+=1
     with (d/'index.txt').open('a') as out:print(name,f.name,file=out)
   results[p.name]=dict(sha256=hashlib.sha256(p.read_bytes()).hexdigest(),revision=t.pax_headers.get('comment'),credits=count)
 except Exception as e:print(p,e)
Path('library-index.json').write_text(json.dumps(results,indent=2))
