"""Every custom effect the page can make has to be accepted by the engine.

From Luma.AppDir run xvfb-run -a python3 -B ../tests/test_drafts.py --self-test with a test profile."""
import sys,os,json
from pathlib import Path
sys.path.insert(0,os.getcwd())
assert '--self-test' in sys.argv
script="""(()=>{
 const {app}=luvra,{painter}=app,sent=[]
 const need=(ok,what)=>{if(!ok)throw Error(what)}
 app.request=(op,args)=>sent.push({op,args})
 const both=()=>{app.submit('preview');app.submit('apply')}
 for(const [key] of app.targets){
  app.select(key)
  if(app.selected!==key||!app.capacity())continue
  painter.open(null);painter.fill('four')
  for(const name of ['','incomplete!','Named'])for(const motion of painter.motions){
   painter.set({name,motion});both()
  }
  painter.set({motion:'Still'})
  painter.change('add')
  painter.brush=0;painter.index=0;painter.setInk('#ffaabb')
  need(painter.inks[0]==='#ffaabb'&&app.light.pattern.frames.length===1,'Editing failed')
  app.submit('preview');painter.pause();both()
  if(app.canTravel()){
   painter.sequence(['Fill','Rainbow wave']);both()
   painter.change('add');painter.setStep({direction:1});app.submit('preview')
  }
 }
 app.select('0');painter.open(null);painter.setInk('#c1aabb');app.submit('preview')
 return JSON.stringify(sent)
})()"""
success=False
def check(raw):
 global success
 try:
  p=profile()
  rows=json.loads(raw)
  for row in rows:
   a=row['args']
   assert a['pattern']['name'] in ('Custom mix','Named')
   ids=next(g['ids'] for key,_,g in groups(p['controllers']) if key==a['target'])
   if row['op']=='preview':
    packets=[]
    s=Stream()
    s.send=lambda i,k,data=b'':packets.append((i,k,data))
    s.preview(p,a,ids)
    s.close()
    cmd=1101 if a['pattern']['motion']=='Travel' else 1050
    assert any(i in ids and k==cmd and data for i,k,data in packets)
   else:saved(p,a)
  assert rows[-1]['args']['pattern']['pixels'][0]=='#c1aabb'
  print(len(rows),'draft checks',sorted(set(r['args']['target'] for r in rows)))
  success=True
 except Exception:
  import traceback
  if 'a' in locals():print(a['target'],len(a['pattern']['pixels']))
  traceback.print_exc()
 finally:app.quit()
s=Path('main.py').read_text()
start="        def done(step):\n"
assert start in s
s=s.replace(start,start+"            return view.page().runJavaScript(script,check)\n")
__file__=str(Path('main.py').resolve())
exec(compile(s,'main.py','exec'))
assert success
