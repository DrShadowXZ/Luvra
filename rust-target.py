"""Materialize the pinned fan dependency graph. No package build scripts run."""
import tarfile,subprocess as sp,json,os,shlex,sys,hashlib,tempfile
from pathlib import Path
root=Path(sys.argv[1]).resolve()
src=json.load(open('io.github.wiiznokes.fan-control.manifest.json'))['modules'][0]['sources']
repos={r['commit']:r['repo'] for r in json.load(open('source-check.json')) if r['kind']=='git'}
nested=json.load(open('nested.json'))
def checkout(name,rev,path):
 path.mkdir(exist_ok=True,parents=True)
 with sp.Popen(['git','-C',str(root/'git'/name),'archive',rev],stdout=sp.PIPE) as proc:
  with tarfile.open(fileobj=proc.stdout,mode='r|') as t:t.extractall(path,filter='data')
  assert not proc.wait()
 for x in nested:
  if x['parent']==name:checkout(x['repo'],x['pin'],path/x['path'])
with tempfile.TemporaryDirectory() as tmp:
 wd=Path(tmp)
 for s in src:
  d=wd/s.get('dest','')
  assert d.resolve().is_relative_to(wd)
  d.mkdir(exist_ok=True,parents=True)
  if s['type']=='git':checkout(repos[s['commit']],s['commit'],d)
  elif s['type']=='archive':
   f=next((root/'downloads'/s['sha256']).glob('*.crate'))
   assert hashlib.sha256(f.read_bytes()).hexdigest()==s['sha256']
   with tarfile.open(f) as t:t.extractall(d.parent,filter='data')
  elif s['type']=='inline':
   p=d/s['dest-filename'];assert p.resolve().is_relative_to(wd);p.write_text(s['contents'])
  elif s['type']=='shell':
   for c in s['commands']:
    args=shlex.split(c);assert args[:3]==['cp','-r','--reflink=auto'] and len(args)==5
    assert all((wd/x).resolve().is_relative_to(wd) and not x.startswith('-') for x in args[3:])
    sp.run(args,cwd=wd,check=True)
 r=sp.check_output(['cargo','tree','--locked','--offline','--target','x86_64-unknown-linux-gnu','--edges','normal,build','--prefix','none','--format','{p} {l}'],cwd=wd,env=dict(os.environ,CARGO_HOME=str(wd/'cargo')))
 Path('rust-target.txt').write_text('\n'.join(sorted(set(r.decode().replace(tmp,'<build>').replace(' (*)','').splitlines())))+'\n')
