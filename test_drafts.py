"""From Luma.AppDir run xvfb-run -a python3 -B ../test_drafts.py --self-test with a test profile."""
import sys,os,json
from pathlib import Path
sys.path.insert(0,os.getcwd())
assert '--self-test' in sys.argv
script="""(()=>{
 let result=[]
 if(mouseRegions({vendor:'Anko KM43243952'},-1,1)[0]!='Honeycomb')throw Error('Strip mapping')
 if(mouseRegions({leds:[{name:'wheel'},{name:'logo'}]},-1,2).join()!= 'Wheel,Logo')throw Error('Mouse mapping')
 send=(op,args)=>result.push({op,args})
 for(let [key] of targets()){
  selected=key;go(1)
  if(!capacity())continue
  editPixels();quarters()
  for(let name of ['', 'incomplete!', 'Named']){
   design.name=name
   for(let motion of ['Still','Spin','Ripple','Pulse','Reverse','Bounce','Sparkle']){
    design.motion=motion
    submitLight('preview');submitLight('apply')
   }
  }
 }
 for(let [key] of targets()){
  selected=key;go(1)
  if(!capacity())continue
  editPixels()
  let original=design.shape
  design.shape='Speakers';refreshLayout();drawPixels();submitLight('preview')
  design.shape=original;refreshLayout()
  changeFrame('add')
  $('ink').value='#ffaabb';paintPart(0)
  if(inks()[0]!='#ffaabb'||design.frames.length!=1)throw Error('Editing failed')
  submitLight('preview')
  changeFrame('pause')
  for(let m of ['Meet','Split','Sweep','Return','Blend']){
   design.motion=m;motionFields();sample(0,.25);submitLight('preview');submitLight('apply')
  }
  if(canTravel()){
   newTravel(2);drawRoute(0)
   drawRoute(0,{effect:'Rainbow wave',elapsed:6,time:20,since:19,received:performance.now(),age:0,direction:1,brightness:1,speed:.6})
   if(!$('playhead').textContent.startsWith('Step 2')||!$('routeStatus').textContent.startsWith('Following'))throw Error('Sequence clock mismatch')
   submitLight('preview');submitLight('apply')
   changeFrame('add');updateStep($('stepdirection'));submitLight('preview')
  }
 }
 selected='z3_0';go(1);editPixels()
 window.framesSent=result
 $('ink0').value=193
 $('ink0').dispatchEvent(new Event('input'))
 return true
})()"""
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
  assert rows[-1]['op']=='preview'
  assert rows[-1]['args']['pattern']['pixels'][0].startswith('#c1')
  print(len(rows),'draft checks',sorted(set(r['args']['target'] for r in rows)))
  success=True
 except Exception:
  import traceback
  if 'a' in locals():print(a['target'],len(a['pattern']['pixels']))
  traceback.print_exc()
 finally:app.quit()
success=False
s=Path('main.py').read_text().replace('if i==6:app.quit()', '''if i==0:view.page().runJavaScript(script);QTimer.singleShot(700,lambda:view.page().runJavaScript("JSON.stringify(window.framesSent)",check))''')
__file__=str(Path('main.py').resolve())
exec(compile(s,'main.py','exec'))
assert success
