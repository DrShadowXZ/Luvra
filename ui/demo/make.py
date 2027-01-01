#!/usr/bin/env python3
"""Writes the example computers that ui/demo/demo.js plays back, using the app's own backend code.

Development only: the released app talks to main.py instead."""
import json,sys
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[1]/'Luma.AppDir'))
import engine,recall,thermal

SPEED,LR,UD,HV,BRIGHT,LEDS,PICK,RANDOM,SAVE=1,2,4,8,16,32,64,128,256
def mode(name,flags,colors=0):
    return dict(name=name,flags=flags,colors=[0]*colors,colors_min=0,colors_max=colors,color_mode=1 if flags&LEDS else 2 if colors else 0,
                brightness=100,brightness_min=0,brightness_max=100,speed=50,speed_min=0,speed_max=100,direction=0)
DIRECT=mode('Direct',LEDS|BRIGHT)
PLAIN=[DIRECT,mode('Static',PICK|BRIGHT,1),mode('Breathing',SPEED|BRIGHT|PICK|RANDOM,2),mode('Color Cycle',SPEED|BRIGHT),mode('Rainbow Wave',SPEED|LR|BRIGHT)]
GAMING=PLAIN+[mode('Heartbeat',SPEED|BRIGHT|PICK,1),mode('Comet',SPEED|LR|BRIGHT|PICK,1),mode('Twinkle',SPEED|BRIGHT|PICK|RANDOM,2),mode('Ocean',SPEED|BRIGHT|SAVE)]

def device(kind,name,zones,modes=PLAIN,**more):
    return dict(type=kind,name=name,serial='',location='',vendor='',modes=json.loads(json.dumps(modes)),active_mode=0,
                zones=[dict(name=n,leds_count=c,leds_max=c or most,modes=[]) for n,c,most in [(*z,0)[:3] for z in zones]],
                colors=[0x302010]*sum(z[1] for z in zones),**more)

BOARD=[('CPU cooler',16),('Case fans',80),('Onboard',12),('ARGB header 3',0,256)]
def memory(n):return [device(1,'DDR5 RGB',[('DIMM',10)]) for _ in range(n)]
KEYBOARD=device(5,'Mechanical keyboard',[('Keys',87)],GAMING)
MOUSE=device(6,'Gaming mouse',[('Wheel',2),('Logo',2),('Side strip',10)])
TYPICAL=[device(0,'X870 EAGLE WIFI7',BOARD),*memory(4),device(2,'Radeon RX 9070 XT',[('GPU',22)]),device(4,'Case light strip',[('Strip',24)]),
         KEYBOARD,MOUSE,device(7,'Mouse mat',[('Edge',20)]),device(8,'Headset',[('Earcups',16)]),device(12,'Desk speakers',[('Left',8),('Right',8)])]
SMALL=[device(0,'B650M motherboard',[('CPU cooler',12),('ARGB header 2',0,256)]),*memory(2),KEYBOARD,MOUSE]

def act(target,effect,color='#ffffff',second='#000000',speed=45,brightness=100,direction=0,pattern=None):
    a=dict(target=target,effect=effect,color=color,second=second,speed=speed,brightness=brightness,direction=direction,random=False,led=0,order='RGB')
    if pattern:a.update(effect='Direct',pattern=dict(version=1,name='Custom mix',**pattern))
    return a
def ramp(n,*stops):
    out=[]
    for i in range(n):
        x=i/max(1,n-1)*(len(stops)-1)
        k=min(int(x),len(stops)-2)
        a,b=(engine.rgb(stops[k+j]) for j in (0,1))
        out.append('#'+''.join('%02x'%round(p+(q-p)*(x-k)) for p,q in zip(a,b)))
    return out
def ring(n,*stops):return ramp(n+1,*stops,stops[0])[:n]

def look(p,plan):
    p=json.loads(json.dumps(p))
    counts={k:g['pattern_count'] for k,_,g in engine.groups(p['controllers'])}
    for a in plan:
        if 'pattern' in a:a['pattern']['pixels']=ring(counts[a['target']],*a['pattern']['pixels'])
        p=engine.saved(p,dict(a,orders={}))
    return p

def looks(full):
    def scene(cooler,fans,board,ram,gpu,strip,keys,mouse,pad,head,speakers):
        if not full:return [cooler('z0_0'),ram('ram'),keys('3'),mouse('4')]
        return [cooler('z0_0'),fans('z0_1'),board('z0_2'),ram('ram'),gpu('5'),strip('6'),keys('7'),mouse('8'),pad('9'),head('10'),speakers('11')]
    def plain(color,brightness=100):return lambda t:act(t,'Direct',color,brightness=brightness)
    def paint(*stops,motion='Spin',shape='Fan',speed=40):
        return lambda t:act(t,'Direct',stops[0],speed=speed,pattern=dict(shape=shape,motion=motion,pixels=list(stops)))
    sea=('#00ffd0','#0090ff','#7a4dff')
    hot=('#ff2a6d','#ff8a00','#ffd166')
    return {
        'Northern lights':scene(paint(*sea),paint(*sea),plain('#00b7ff'),lambda t:act(t,'Aurora',speed=45),lambda t:act(t,'Rainbow Wave',speed=35),paint(*sea,shape='Strip'),
            lambda t:act(t,'Rainbow Wave',speed=40),paint(*sea,shape='Mouse'),lambda t:act(t,'Rainbow Wave',speed=40),plain('#25ffcf'),paint(*sea,shape='Speakers')),
        'Sunset drive':scene(paint(*hot),paint(*hot),plain('#ff5a1f'),lambda t:act(t,'Sunset'),plain('#ff4a5a'),paint(*hot,shape='Strip'),
            paint(*hot,shape='Keyboard',motion='Still'),plain('#ff7a3c'),paint(*hot,shape='Strip'),plain('#ff2a6d'),plain('#ff8a00')),
        'Focus':scene(*[plain('#ffd9b0',55)]*11),
        'Movie night':scene(*[lambda t:act(t,'Breathing' if t in '5679 10' else 'Heartbeat','#5a1fff',speed=15,brightness=45)]*11),
        'Candy shop':scene(*[paint('#ff4fd8','#4fd8ff')]*2,plain('#ff4fd8'),lambda t:act(t,'Comet','#ff4fd8'),plain('#4fd8ff'),paint('#ff4fd8','#4fd8ff',shape='Strip',motion='Blend'),
            paint('#ff4fd8','#4fd8ff','#fff27a',shape='Keyboard'),plain('#fff27a'),plain('#ff4fd8'),plain('#4fd8ff'),plain('#ff4fd8')),
    }

def state(devices,mapped,issues={},fans=(),scenes=(),error=None):
    s=dict(nativeFrame=False,patterns=[],libraryError='',issues=issues,topology=['demo'],test=False,fanLogin=False,orders={},mapped=mapped,running=mapped,selected='Balanced' if mapped else 'Default',
           theme='Aurora',scenes=[],graphs={'Default':[],**{n:thermal.graphs(n) for n in thermal.base}},version=(here.parents[1]/'Luma.AppDir/VERSION').read_text().strip(),cooler='auto')
    if error:s['error']=error
    looks_={}
    if devices:
        p=dict(controllers=devices)
        plans=looks(len(devices)>6)
        for name,plan in plans.items():
            q=look(p,plan)
            looks_[name]=recall.editor(q,engine.groups(q['controllers']),{})
        first=next(iter(plans))
        s.update(devices=devices,targets=engine.groups(devices),editor=looks_[first],scenes=list(scenes or plans))
        s['patterns']=[engine.validate_pattern(dict(version=1,name=n,shape='Fan',motion=m,pixels=ring(80,*c))) for n,m,c in [('Twin orbit','Spin',('#00ffd0','#7a4dff')),('Embers','Sparkle',('#ff5a1f','#ffd166'))]]
    s['report']='Help diagnose Luvra on an example computer.\nBoard '+(devices[0]['name'] if devices else 'unknown')+'\nObserved symptom and expected colors or missing RAM count [fill in].'
    s['notices']='Example notices.'
    return dict(state=s,looks=looks_,fans=list(fans))

BOARD_CHIP='it8696_a0060507'
out={
    'typical':state(TYPICAL,True,fans=[(BOARD_CHIP,'CPU_FAN'),(BOARD_CHIP,'SYS_FAN1'),(BOARD_CHIP,'SYS_FAN2'),('amdgpu','fan1')]),
    'small':state(SMALL,False,issues={'3':'USB connection unavailable. Reconnect the device or check access to /dev/hidraw3.'},fans=[('nct6799','CPUFANIN'),('nct6799','SYSFANIN')]),
    'empty':state([],False,error='No saved controllers. Try scanning again.'),
}
for name,data in out.items():
    (here/(name+'.json')).write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False)+'\n')
    s=data['state']
    print(name,len(s.get('devices',[])),'devices',len(s.get('targets',[])),'targets',(here/(name+'.json')).stat().st_size,'bytes')
