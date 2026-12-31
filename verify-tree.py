"""Compare Git tar snapshots with independently retrieved Git tree metadata, without extracting."""
import tarfile,hashlib,os,json,sys
from pathlib import Path
def digest(kind,sz):
 return hashlib.sha1(kind+b' '+str(sz).encode()+b'\0')
def verify(path,strip=1):
 folders={'':{}}
 with tarfile.open(path,'r|gz') as tf:
  for m in tf:
   parts=m.name.split('/')[strip:]
   if not parts or m.isdir():continue
   if not all(x and x not in ('.','..') for x in parts):raise ValueError(m.name)
   key='/'.join(parts[:-1])
   if m.issym():
    data=os.fsencode(m.linkname);h=digest(b'blob',len(data));h.update(data);mode=b'120000'
   elif m.isfile():
    h=digest(b'blob',m.size);mode=b'100755' if m.mode & 0o111 else b'100644'
    with tf.extractfile(m) as f:
     for buf in iter(lambda:f.read(1024*512),b''):h.update(buf)
   else:raise ValueError(m.name)
   if key not in folders:
    for i in range(1,len(parts)):folders.setdefault('/'.join(parts[:i]),{})
   folders[key][os.fsencode(parts[-1])]=(mode,h.digest())
  rev=tf.pax_headers.get('comment')
 ids={}
 for k in sorted(folders,key=len,reverse=True):
  children=folders[k]
  data=b''.join(mode+b' '+name+b'\0'+oid for name,(mode,oid) in sorted(children.items(),key=lambda item:item[0]+(b'/' if item[1][0]==b'40000' else b'')))
  h=digest(b'tree',len(data));h.update(data);ids[k]=h.hexdigest()
  if k:
   parent,_,name=k.rpartition('/')
   folders[parent][os.fsencode(name)]=(b'40000',h.digest())
  else:
   for name,(_,oid) in children.items():ids[os.fsdecode(name)]=oid.hex()
 return rev,ids
if __name__=='__main__':
 rev,ids=verify(sys.argv[1])
 Path("trees.json").write_text(json.dumps(ids))
 assert rev=='06cf2ce6911406bf2326090592d4e17b444f5070',rev
 expected=json.loads(Path('chromium-parts/root.1.json').read_text())
 for e in expected:
  if ids.get(e['name'])!=e['id']:raise ValueError(e)
 assert set(e['name'] for e in expected)=={n for n in ids if n and '/' not in n}
 print('verified',rev,ids[''])
