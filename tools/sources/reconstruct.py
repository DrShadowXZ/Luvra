"""Repair mismatched Chromium trees and repack them as chromium-complete.tar.gz."""
import os,json,tarfile
from pathlib import Path
from chromium import root,rev,fetch,entries,oid,tree_id
ids=json.load(open('trees.json'))
import runpy
verify=runpy.run_path(str(Path(__file__).with_name('verify-tree.py')))['verify']
def fix(e,f):
 path=e['path']
 if e['type']=='tree':
  f.mkdir(exist_ok=True,parents=True)
  for x in entries(path):
   a=f/x['name']
   if x['type']=='tree' and a.exists() and tree_id(a).hex()==x['id']:continue
   fix(x,a)
  assert tree_id(f).hex()==e['id'],path
 else:
  if f.is_symlink():assert oid('blob',os.fsencode(os.readlink(f))).hex()==e['id'];return
  if not f.exists() or oid('blob',f.read_bytes()).hex()!=e['id']:
   print('fetch',path,flush=True)
   fetch('blobs/'+e['id']+'/raw',f)
   assert oid('blob',f.read_bytes()).hex()==e['id']
  f.chmod(int(e['mode'],8)&511)
dest=Path('fixed');dest.mkdir(exist_ok=True)
bad=[]
for e in entries(""):
 if e["type"]=="blob":fix(e,dest/e["path"]);bad.append(e["path"])
for e in json.load(open(root/'index.json')):
 if e['type']=='tree' and ids.get(e['path'])!=e['id']:
  bad.append(e['path'])
  if (dest/e["path"]).exists() and tree_id(dest/e["path"]).hex()==e["id"]:continue
  with tarfile.open(root/(e['id']+'.tar.gz')) as t:
   top=t.next().name.split('/')[0]
   t.extractall(dest,filter='data')
  p=dest/top/e['path']
  fix(e,p)
  out=dest/e['path'];out.parent.mkdir(exist_ok=True,parents=True);p.replace(out)
with tarfile.open('chromium-github.tar.gz','r|gz') as src,tarfile.open('chromium-complete.tar.gz','w|gz',compresslevel=2) as out:
 for m in src:
  top,_,name=m.name.partition('/')
  if any(name==b or name.startswith(b+'/') for b in bad):continue
  out.addfile(m,src.extractfile(m) if m.isfile() else None)
 for b in bad:out.add(dest/b,arcname=top+'/'+b)
_,got=verify('chromium-complete.tar.gz')
for e in entries(''):assert got.get(e['name'])==e['id'],e
assert set(e['name'] for e in entries(''))=={n for n in got if n and '/' not in n}
print('verified',rev,got[''])
