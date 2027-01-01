"""Collect candidate upstream notices at the same commits as packaged crates."""
import concurrent.futures as cf,json,re,subprocess
from pathlib import Path
rows=json.load(open('rust-attribution.json'))
targets={}
for r in rows:
 if r['notice_files'] or not r['revision']:continue
 m=re.match('https?://github.com/([\\w.-]+/[\\w.-]+)',r['repository'])
 if m:targets.setdefault((m[1],r['revision']),[]).append(r)
def fetch(url):
 return subprocess.run(['curl','--proto','=https','-fsSL','--max-time','35',url],capture_output=True,check=True).stdout
def task(key):
 repo,rev=key
 try:
  items=json.loads(fetch(f'https://api.github.com/repos/{repo}/git/trees/{rev}'))['tree']
  for i in items:
   n=i['path']
   if i['type']!='blob' or not re.fullmatch('(?:LICENSE|LICENCE|COPYING|NOTICE)[.a-zA-Z0-9_-]*',n,re.I):continue
   url=f'https://raw.githubusercontent.com/{repo}/{rev}/{n}'
   data=fetch(url)
   for r in targets[key]:
    p=Path('candidate-notices')/r['sha256'];p.mkdir(exist_ok=True,parents=True)
    (p/n).write_bytes(data)
    (p/(n+'.url')).write_text(url+'\n')
   print(repo,n,flush=True)
 except Exception as e:print(repo,e,flush=True)
with cf.ThreadPoolExecutor(3) as pool:list(pool.map(task,targets))
