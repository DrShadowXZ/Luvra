"""Restartable extraction of the WebEngine gitlink, verified against upstream Git tree IDs."""
import os,json,subprocess,tarfile,hashlib,io,urllib.parse,concurrent.futures,tempfile,shutil
from pathlib import Path
rev='06cf2ce6911406bf2326090592d4e17b444f5070'
base='https://invent.kde.org/api/v4/projects/qt%2Fqt%2Fqtwebengine-chromium/repository/'
root=Path('chromium-parts');root.mkdir(exist_ok=True)
def fetch(url,p):
 t=p.with_suffix('.tmp')
 subprocess.run(['curl','--proto','=https','-fsSL','--retry','2','--retry-all-errors','--max-time','900','-o',t,base+url],check=True)
 t.replace(p)
def entries(path):
 for page in range(1,100):
  dest=root/((path or 'root').replace('/','_')+f'.{page}.json')
  if not dest.exists():fetch('tree?'+urllib.parse.urlencode(dict(ref=rev,path=path,per_page=100,page=page)),dest)
  data=json.loads(dest.read_text())
  yield from data
  if len(data)<100:return
def oid(kind,data):
 return hashlib.sha1(kind.encode()+b' '+str(len(data)).encode()+b'\0'+data).digest()
def tree_id(folder):
 data=b''
 for f in sorted(folder.iterdir(),key=lambda f:os.fsencode(f.name)+(b'/' if not f.is_symlink() and f.is_dir() else b'')):
  if f.is_symlink():mode=b'120000';h=oid('blob',os.fsencode(os.readlink(f)))
  elif f.is_dir():mode=b'40000';h=tree_id(f)
  else:mode=b'100755' if f.stat().st_mode&0o111 else b'100644';h=oid('blob',f.read_bytes())
  data+=mode+b' '+os.fsencode(f.name)+b'\0'+h
 return oid('tree',data)
def download(e):
 path=e['path'];dest=root/(e['id']+'.tar.gz')
 try:
  if (root/(e['id']+'.ok')).exists() and dest.exists():return True
  if not dest.exists():fetch('archive.tar.gz?'+urllib.parse.urlencode(dict(sha=rev,path=path)),dest)
  with tempfile.TemporaryDirectory(dir=root) as d:
   with tarfile.open(dest) as t:t.extractall(d,filter='data')
   f=next(Path(d).iterdir())/path
   actual=tree_id(f) if e['type']=='tree' else oid('blob',f.read_bytes())
   if actual.hex()!=e['id']:raise ValueError(actual.hex())
  (root/(e['id']+'.ok')).write_text(path)
  print('verified',path,flush=True);return True
 except Exception as ex:print('incomplete',path,ex,flush=True);return False
def walk(path):
 for e in entries(path):
  if e['path'] in ('chromium','chromium/third_party','chromium/third_party/blink','chromium/third_party/blink/renderer'):yield from walk(e['path'])
  else:yield e
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(2) as pool:
  tasks=list(walk(''))
  (root/'index.json').write_text(json.dumps(tasks,indent=2))
  results=list(pool.map(download,sorted(tasks,key=lambda x:x['type']!='tree')))
  print(sum(results),'of',len(results),'verified')
  if not all(results):raise SystemExit(1)
