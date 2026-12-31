#!/usr/bin/python3
"""Keep an atomic copy of the lighting and fan settings outside Flatpak."""
import json, os, tomllib, tempfile, time
from pathlib import Path
home=Path.home()
rgb=home/'.config/luma/OpenRGB'
fan=home/'.config/luma/fan-control'
backup=home/'.local/share/luma/backups'
os.umask(0o077)
time.sleep(1)
def store(target,data):
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists() and target.read_bytes()==data:return
    with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as tmp:
        tmp.write(data)
    os.replace(tmp.name,target)
for f in [rgb/'OpenRGB.json',rgb/'Configuration.json',*list((rgb/'profiles').glob('*.json')),*list(fan.glob('*.toml'))]:
    if f.name.startswith("Luma-"):continue
    if not f.is_file() or f.is_symlink():continue
    content=f.read_bytes()
    if f.suffix=='.toml':
        tomllib.loads(content.decode())
    else:
        j=json.loads(content)
        if f.name=='Eagle Last.json' and len(j.get('controllers',[]))<4:continue
    dest=backup/'current'/f.relative_to(home/'.config/luma')
    if dest.exists() and dest.read_bytes()!=content:
        store(backup/'previous'/f.relative_to(home/'.config/luma'),dest.read_bytes())
    store(dest,content)
