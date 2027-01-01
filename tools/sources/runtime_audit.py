"""List the source evidence still needed from a KDE Platform manifest."""
import hashlib, json, sys
from pathlib import Path
root=Path(sys.argv[1])
manifest=json.loads((root/'org.kde.Platform.manifest.json').read_text())
def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
by_sha={digest(p):p.name for p in root.glob('*.tar.xz')}
items={}
for mod in manifest['modules']:
    for src in mod.get('sources',[]):
        key=json.dumps(src,sort_keys=True)
        if key not in items:
            items[key]=dict(source=src,modules=[],archive_match=by_sha.get(src.get('sha256')))
        if mod['name'] not in items[key]['modules']:items[key]['modules'].append(mod['name'])
(root/'runtime-inputs.json').write_text(json.dumps(list(items.values()),indent=2))
print('Matching SHA-256 archives',sum(bool(v['archive_match']) for v in items.values()))
print('Manifest includes build-only dependencies. A file-level review is still required.')
