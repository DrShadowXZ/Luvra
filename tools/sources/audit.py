"""Verify app source objects in an isolated Flatpak installation. Does not grant release clearance."""
from pathlib import Path
import sys, json, hashlib, subprocess, tarfile, tomllib, collections
root=Path(sys.argv[1]).resolve()/'runtime'
out=Path(sys.argv[2]).resolve()
out.mkdir(exist_ok=True,parents=True)
manifests=Path(__file__).resolve().parents[2]/'Luma.AppDir/third-party'
rows=[]
def modules(items):
    for item in items:
        yield item
        yield from modules(item.get('modules',[]))
for f in sorted(manifests.glob('*/manifest.json')):
    app=f.parent.name
    if app=='org.kde.Platform':continue
    files,=root.glob(app.replace('fan-control','fan_control')+'.Sources/*/*/active/files')
    repos=list((files/'git').iterdir())
    for m in modules(json.loads(f.read_text())['modules']):
        for a in m.get('sources',[]):
            kind=a['type']
            if kind not in ('git','archive'):continue
            url=a['url']
            pin=a['sha256' if kind=='archive' else 'commit']
            row=dict(app=app,module=m['name'],kind=kind,url=url,pin=pin,verified=False)
            rows.append(row)
            if kind=='git':
                for repo in repos:
                    if repo.name.removesuffix('.git').split('_')[-1]!=url.removesuffix('.git').split('/')[-1].split('_')[-1]:continue
                    cmd=['git','-C',str(repo),'rev-parse','--verify',pin+'^{commit}']
                    result=subprocess.run(cmd,capture_output=True,text=True)
                    if result.returncode==0:
                        row.update(verified=True,commit=result.stdout.strip(),repo=repo.name)
                        break
            else:
                for src in (files/'downloads'/pin).glob('*'):
                    if hashlib.sha256(src.read_bytes()).hexdigest()!=pin:continue
                    row.update(verified=True)
                    with tarfile.open(src) as t:
                        entries=t.getnames()
                        meta=next((x for x in entries if x.count('/')==1 and x.endswith('/Cargo.toml')),None)
                        if not meta:continue
                        pkg=tomllib.loads(t.extractfile(meta).read().decode())['package']
                        row.update(crate=pkg['name'],version=pkg['version'],license=pkg.get('license',pkg.get('license-file','unknown')))
                        for x in entries:
                            if Path(x).name.upper().startswith(('LICENSE','COPYING','NOTICE','COPYRIGHT')) and t.getmember(x).isfile():
                                dst=out/'crate-notices'/pin
                                dst.mkdir(exist_ok=True,parents=True)
                                (dst/x.replace('/','_')).write_bytes(t.extractfile(x).read())
                    break
(out/'source-check.json').write_text(json.dumps(rows,indent=2))
print(collections.Counter((r['app'],r['kind'],r['verified']) for r in rows))
for r in [r for r in rows if not r['verified']][:6]:print(r['url'],r['pin'])
print('KDE runtime, AppImage runtime, submodules and transitive licenses require separate verification.')
sys.exit(int(not rows or not all(r['verified'] for r in rows)))
