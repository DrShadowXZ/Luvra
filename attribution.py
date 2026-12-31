"""Index packaged Rust archives and look for notices at the recorded VCS commit."""
import json,sys,tarfile,tomllib,re,subprocess,concurrent.futures,hashlib
from pathlib import Path
root=Path(sys.argv[1])/'runtime'
out=Path('crate-notices')
def gather(r):
 if not r.get('crate'):return
 pin=r['pin'];folder=out/pin
 src=next(root.glob('*/x86_64/*/active/files/downloads/'+pin+'/*'))
 if hashlib.sha256(src.read_bytes()).hexdigest()!=pin:raise ValueError(pin)
 with tarfile.open(src) as t:
  def read(name):
   p=next((n for n in t.getnames() if n.count('/')==1 and n.endswith('/'+name)),None)
   return t.extractfile(p).read() if p else b'{}'
  meta=tomllib.loads(read('Cargo.toml').decode())['package']
  rev=json.loads(read('.cargo_vcs_info.json')).get('git',{}).get('sha1','')
 url=meta.get('repository','').removesuffix('.git').rstrip('/')
 row=dict(name=r['crate'],version=r['version'],terms=r['license'],authors=meta.get('authors',[]),repository=url,revision=rev,sha256=pin)
 if not folder.exists() and re.fullmatch('https://github.com/[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+',url) and re.fullmatch('[0-9a-f]{40}',rev):
  for name in ['LICENSE','LICENSE-MIT','LICENSE.md','COPYING','LICENSE-APACHE','LICENSE.txt']:
   link=url.replace('github.com','raw.githubusercontent.com')+'/'+rev+'/'+name
   p=subprocess.run(['curl','--proto','=https','-fsSL','--max-time','25',link],capture_output=True)
   if p.returncode or len(p.stdout)<70 or b'<html' in p.stdout.lower():continue
   folder.mkdir(exist_ok=True)
   (folder/name).write_bytes(p.stdout);(folder/'origin.txt').write_text(link+'\n')
   break
 row['notice_files']=[p.name for p in sorted(folder.glob('*'))]
 if not row['notice_files']:print('Review',row['name'],url,flush=True)
 return row
with concurrent.futures.ThreadPoolExecutor(4) as pool:rows=list(filter(bool,pool.map(gather,json.load(open('source-check.json')))))
Path('rust-attribution.json').write_text(json.dumps(rows,indent=2))
print(len(rows),'records,',sum(not r['notice_files'] for r in rows),'without separate notices')
