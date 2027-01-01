"""Check referenced trees and collect Git license files without checking out projects."""
import json,sys,subprocess,re
from pathlib import Path
root=Path(sys.argv[1]).resolve()/'runtime'
out=Path(sys.argv[2]).resolve()
seen=set()
links=[]
def git(repo,*args):
    return subprocess.check_output(['git','-C',str(repo),*args])
def visit(repo,commit):
    if (repo,commit) in seen:return
    seen.add((repo,commit))
    for record in git(repo,'ls-tree','-rz',commit).split(b'\0'):
        if not record:continue
        attrs,name=record.split(b'\t',1)
        mode,kind,oid=attrs.decode().split()
        name=name.decode(errors='replace')
        if kind=='commit':
            match=next((p for p in repo.parent.iterdir() if subprocess.run(['git','-C',str(p),'cat-file','-e',oid+'^{commit}'],stderr=subprocess.DEVNULL).returncode==0),None)
            links.append(dict(parent=repo.name,path=name,pin=oid,repo=match.name if match else None))
            if match:visit(match,oid)
        elif kind=='blob' and re.match('^(license|copying|copyright|notice)([._-]|$)',Path(name).name,re.I):
            dst=out/'git-notices'/commit
            dst.mkdir(exist_ok=True,parents=True)
            (dst/(oid+'-'+Path(name).name)).write_bytes(git(repo,'cat-file','blob',oid))
for record in json.loads((out/'source-check.json').read_text()):
    if 'repo' not in record:continue
    app=record['app'].replace('fan-control','fan_control')
    repo,=root.glob(app+'.Sources/*/*/active/files/git/'+record['repo'])
    visit(repo,record['commit'])
(out/'nested.json').write_text(json.dumps(links,indent=2))
missing=[x for x in links if x['repo'] is None]
print(len(seen),'trees,',len(links),'gitlinks, missing',missing)
sys.exit(bool(missing))
