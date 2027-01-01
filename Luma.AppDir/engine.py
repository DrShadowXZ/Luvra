"""OpenRGB JSON profiles and volatile SDK output. No bus or flash commands."""
import colorsys, copy, math, re, socket, struct, time, threading, subprocess as sp
from pathlib import Path

ALIASES={'Direct':['Direct'],'Breathing':['Breathing','Color Pulse','Breath','Pulsing'],
         'Color Cycle':['Color Cycle','Spectrum cycle','Rainbow','Spectrum Cycling'],
         'Rainbow Wave':['Rainbow Wave','Wave 1','Rainbow wave'],'Off':['Direct','Off']}
def resolve(obj,effect):
    if effect=='Hardware loop' and obj.get('description')=='Instant USB Gaming Mouse':
        effect='Loop'
    for name in ALIASES.get(effect,[effect]):
        for j,m in enumerate(obj['modes']):
            if m['name'].casefold()==name.casefold():return j
    return None

def ordered(modes):
    priority={'off':1,'random':2}
    return sorted(modes,key=lambda m:priority.get(m['name'].casefold(),0))

def extended(d,modes,count):
    j=resolve(d,'Direct')
    if d['type'] not in (0,1,6,12) or not count or j is None:return modes
    flags=d['modes'][j]['flags']
    if not flags&32 or flags&512:return modes
    modes=[m for m in modes if m['name'].casefold()!='random']
    choices=['Color Shift','Heartbeat','Candle','Aurora','Ocean','Sunset','Twinkle','Random']
    if not any(m['name'].lower()=='off' for m in modes):
        modes=modes+[dict(name='Off',flags=0)]
    if count>1:choices+=['Comet','Rain','Marquee','Visor','Sequential','Color Wave','Rainbow Wave']
    return modes+[dict(name=n,flags=17 if n in choices[:8] else 19,software=True,
                       colors_max=2 if n=='Color Shift' else 1) for n in choices
                  if not any(m['name'].casefold()==n.casefold() for m in modes)]

def validate_pattern(x):
    if not isinstance(x,dict) or set(x)-{'width','floor','accent','frames','transition','steps','rate','mouseLayout'}!={'version','name','shape','pixels','motion'} or x['version']!=1:
        raise ValueError('Expected a version 1 LED effect')
    if not isinstance(x['name'],str) or not re.fullmatch(r'[\w -]{1,40}',x['name']) or not x['name'].strip():
        raise ValueError('Use 1–40 letters, numbers, spaces, underscores or dashes')
    if x['shape'] not in ('Fan','Memory','Mouse','Strip','Keyboard','Panel','Headset','Speakers') or x['motion'] not in ('Still','Spin','Reverse','Pulse','Bounce','Ripple','Sparkle','Meet','Split','Sweep','Return','Blend','Travel'):
        raise ValueError('Invalid shape or motion')
    if not isinstance(x['pixels'],list) or not 1<=len(x['pixels'])<=512:raise ValueError('Use 1–512 LEDs')
    if x.get('mouseLayout','Auto') not in ('Auto','Honeycomb','Side strip','Logo','Wheel','Wheel + logo','Left','Right'):
        raise ValueError('Unknown mouse layout')
    frames=x.get('frames',[])
    if not isinstance(frames,list) or len(frames)>31 or any(not isinstance(row,list) or len(row)!=len(x['pixels']) for row in frames):
        raise ValueError('Use up to 32 matching frames')
    if x.get('transition','Smooth') not in ('Smooth','Cut','Linear'):
        raise ValueError('Unknown transition')
    if x['motion']=='Travel':
        steps=x.get('steps')
        if x['shape']!='Mouse' or len(x['pixels'])!=1 or frames or not isinstance(steps,list) or not 1<=len(steps)<=32:
            raise ValueError('Use 1–32 mouse steps')
        for z in steps:
            if (not isinstance(z,dict) or set(z)!={'effect','speed','brightness','direction','seconds'} or
                z['effect'] not in ('Fill','Rainbow wave','Hardware loop') or
                any(type(z[k]) is not int or not lo<=z[k]<=hi for k,lo,hi in
                    [('seconds',2,60),('speed',0,100),('brightness',0,100),('direction',0,1)])):
                raise ValueError('Invalid hardware step')
    elif 'steps' in x:raise ValueError('Unexpected hardware steps')
    for key,minimum in [('width',5),('floor',0),('rate',0)]:
        if key in x and (type(x[key]) is not int or not minimum<=x[key]<=100):
            raise ValueError('Invalid motion slider')
    for c in [*x['pixels'],x.get('accent','#ffffff'),*(c for row in frames for c in row)]:
        if not isinstance(c,str):raise ValueError('Invalid LED')
        rgb(c)
    return x

def animated(a):
    if not a.get('pattern'):return False
    item=validate_pattern(a['pattern'])
    return bool(item.get('frames') or item['motion']!='Still')

def clock_phase(a,elapsed):
    if a.get('pattern',{}).get('motion')=='Travel':return elapsed
    return elapsed*(.08+a['speed']*.006)

def frame_color(pattern,i,t):
    frames=pattern.get('frames')
    if not frames:return rgb(pattern['pixels'][i])
    rows=[pattern['pixels'],*frames]
    pos=(t%1)*len(rows)
    k=int(pos)
    w=pos-k
    transition=pattern.get('transition','Smooth')
    if transition=='Cut':w=0
    if transition=='Smooth':w=.5-.5*math.cos(w*math.pi)
    return tuple(a+(b-a)*w for a,b in zip(rgb(rows[k][i]),rgb(rows[(k+1)%len(rows)][i])))

def pixel(pattern,i,t):
    colors=pattern['pixels']
    n=len(colors)
    m=pattern['motion']
    if m=='Blend':
        w=.5-.5*math.cos(t*math.tau)
        return tuple(v+(z-v)*w for v,z in zip(frame_color(pattern,i,t),rgb(pattern.get('accent','#ffffff')))),1
    if m in ('Meet','Split','Sweep','Return'):
        pos=i/max(1,n-1)
        if m in ('Meet','Split'):pos=abs(2*pos-1)
        if m in ('Meet','Return'):pos=1-pos
        width=pattern.get('width',45)/100
        floor=pattern.get('floor',12)/100
        head=(t%1)*(1+width)-width/2
        return frame_color(pattern,i,t),floor+(1-floor)*max(0,1-abs(head-pos)/width)
    shift=math.floor(t*n) if m in ('Spin','Reverse') else round((n-1)*(.5-.5*math.cos(t*math.tau))) if m=='Bounce' else 0
    level=1
    if m in ('Pulse','Ripple','Sparkle'):
        angle=t-(i/n if m=='Ripple' else i*.382 if m=='Sparkle' else 0)
        level=.13+.87*(.5+.5*math.cos(angle*math.tau))**(6 if m=='Sparkle' else 1)
    return frame_color(pattern,(i+(shift if m=='Reverse' else -shift))%n,t),level

def pattern_parts(targets,t):
    if t.startswith('z'):return [t]
    parts=[]
    for i in targets[t]['ids']:
        parts.extend([k for k in targets if k.startswith(f'z{i}_')] or [str(i)])
    return parts

def adapt(a,key,n):
    pixels=a['pattern']['pixels']
    def scale(row):return [row[i*len(row)//n] for i in range(n)]
    item=dict(a['pattern'],pixels=scale(pixels))
    if 'frames' in item:item['frames']=[scale(row) for row in item['frames']]
    return dict(a,target=key,pattern=item)

def last_state(profiles):
    """The most recent lighting state. Early installs used the first name."""
    old=profiles/'Eagle Last.json'
    return old if old.exists() else profiles/'Luma Last.json'
def saved(p,a):
    targets={k:g for k,_,g in groups(p['controllers'])}
    t=a['target']
    software=animated(a) or any(m.get('software') and m['name']==a['effect'] for m in targets[t]['modes'])
    out=paint(p,a,.18 if software else None)
    def retain(old):
        k=old['target']
        return k in targets and (set(targets[k]['ids']).isdisjoint(targets[t]['ids']) or
               (k!=t and (software or a['effect'] in ('Direct','Off')) and k.startswith('z') and t.startswith('z')))
    pending=[x for x in p.get('luma_motion',[]) if retain(x)]
    if software:
        keys=[t]
        if a.get('pattern'):
            pending.extend(adapt(a,k,targets[k]['leds_count']) for k in pattern_parts(targets,t))
            keys=[]
        elif t in ('ram','all'):keys=list(map(str,targets[t]['ids']))
        for key in keys:
            zones=[k for k,g in targets.items() if k.startswith('z'+key+'_')]
            if zones and all(any(m.get('software') and m['name']==a['effect'] for m in targets[z]['modes']) for z in zones):
                pending.extend(dict(a,target=z,led=0) for z in zones)
            else:pending.append(dict(a,target=key,led=0))
    if pending:out['luma_motion']=pending
    else:out.pop('luma_motion',None)
    # Expand a group edit so later individual edits retain siblings' exact sliders.
    edits={x['target']:x for x in p.get('luma_editor',[]) if x['target'] in targets}
    for k in list(edits):
        if k==t or not set(targets[k]['ids']).isdisjoint(targets[t]['ids']):
            if k.startswith('z') and t.startswith('z') and k!=t and (software or a['effect'] in ('Direct','Off')):continue
            del edits[k]
    for k,g in targets.items():
        if k==t or (not t.startswith('z') and k not in ('all','ram') and set(g['ids']).issubset(targets[t]['ids'])):
            if k.startswith('z') and k!=t and a.get('led'):continue
            effect=a['effect']
            if k!=t and not any(m['name']==effect for m in g['modes']):
                ix=resolve(g,effect)
                if ix is None:continue
                effect=g['modes'][ix]['name']
            edits[k]=adapt(a,k,g['pattern_count']) if a.get('pattern') else dict(a,target=k,effect=effect)
    out['luma_orders']=a.get('orders',p.get('luma_orders',{}))
    out['luma_editor']=list(edits.values())
    return out

def instant_loop(d):
    j=resolve(d,'Direct')
    return (d['type']==6 and d.get('description')=='Instant USB Gaming Mouse'
            and len(d['colors'])==1 and j is not None and d['modes'][j]['flags']==48)

def memory_effects(p):
    # Render only known modes on volatile Direct hardware. Never loop on flash modes.
    from recall import native
    actions=[]
    for i,d in enumerate(p['controllers']):
        if instant_loop(d):
            a=native(d,d,d['colors'])
            if a.get('effect')=='Loop' and a['brightness']>0:
                edit=next((x for x in p.get('luma_editor',[]) if x['target']==str(i)),{})
                if edit.get('effect')=='Hardware loop' or edit.get('pattern',{}).get('motion')=='Travel':continue
                actions.append(dict(a,target=str(i),speed=edit.get('speed',a['speed'])))
            continue
        if d['type']!=1 or d['name']!='Corsair Vengeance RGB DDR5':continue
        j=resolve(d,'Direct')
        if j is None or d['modes'][j]['flags']!=32:continue
        a=native(d,d,d['colors'])
        if a.get('effect') in ('Rain','Marquee','Sequential','Visor','Color Shift','Color Wave',
                               'Color Pulse','Rainbow Wave','Rainbow'):
            actions.append(dict(a,target=str(i)))
    return actions

def direct_memory(p):
    return [i for i,d in enumerate(p['controllers']) if any(d['colors']) and
            d['active_mode']>=0 and resolve(d,'Direct')==d['active_mode'] and
            ((d['type']==1 and d['name']=='Corsair Vengeance RGB DDR5' and d['modes'][d['active_mode']]['flags']==32)
             or (d['type']==6 and d.get('description')=='Instant USB Gaming Mouse' and
                 d['modes'][d['active_mode']]['flags']==48 and d['modes'][d['active_mode']].get('brightness',0)>0))]

def groups(devices):
    result=[]
    def group(key,label,ids):
        if not ids:return
        modes=[]
        for name in ALIASES:
            if all(resolve(devices[i],name)!=None for i in ids):
                modes.append(dict(name=name,flags={'Direct':32,'Breathing':81,'Color Cycle':1,'Rainbow Wave':3,'Off':0}[name]))
        result.append([key,label,dict(modes=modes,leds_count=min(len(devices[i]['colors']) for i in ids),ids=ids)])
    group('all','All lights',list(range(len(devices))))
    ram=[i for i,d in enumerate(devices) if d['type']==1]
    if len(ram)>1:group('ram','All memory',ram)
    for i,d in enumerate(devices):
        label=d.get('display_name') or d['name'] or {12:'Speakers',6:'Mouse',0:'Motherboard',1:'Memory'}.get(d['type'],'Device')
        if d['type']==1:label='RAM '+str(ram.index(i)+1)+' · '+label
        available=extended(d,d['modes'],len(d['colors']))
        if instant_loop(d) and (ix:=resolve(d,'Loop')) is not None:
            available=available+[dict(d['modes'][ix],name='Hardware loop')]
        if d['type']==6 and (not d.get('name') or label=='Mouse') and d.get('vendor'):
            label='Mouse · '+d['vendor']
        result.append([str(i),label,dict(modes=available,leds_count=len(d['colors']),ids=[i])])
        for j,z in enumerate(d['zones']):
            if not z['leds_count'] or (len(d['zones'])==1 and not z.get('modes')):continue
            modes=z.get('modes') or [m for m in d['modes'] if m['name']=='Direct' and m['flags']&32]
            result.append([f'z{i}_{j}',z.get('display_name') or z['name'],dict(modes=extended(d,modes,z['leds_count']),leds_count=z['leds_count'],ids=[i])])
    result_device={int(k):g for k,_,g in result if k.isdigit()}
    for key,_,target in result:
        modes=target['modes']
        if key in ('all','ram'):
            for name in ('Ocean','Sunset','Twinkle','Comet','Random','Heartbeat','Candle','Aurora','Color Shift'):
                if all(any(m.get('software') and m['name']==name for m in result_device[i]['modes']) for i in target['ids']):
                    modes.append(next(m for m in result_device[target['ids'][0]]['modes'] if m['name']==name))
        target['modes']=ordered(modes)
    targets={k:g for k,_,g in result}
    for k,g in targets.items():
        parts=pattern_parts(targets,k)
        g['pattern_count']=max((targets[z]['leds_count'] for z in parts),default=0)
    return result

def layout(p):
    return [(d['type'],d['name'],d.get('serial',''),d.get('location',''),len(d['colors']),
             [(z['name'],z['leds_count']) for z in d['zones']]) for d in p['controllers']]

def rgb(c):
    if not re.fullmatch('#[0-9a-fA-F]{6}',c):raise ValueError('Invalid color')
    return tuple(int(c[i:i+2],16) for i in (1,3,5))

def pack(values,brightness,order='RGB'):
    return sum(round(values['RGB'.index(k)]*brightness/100)<<(8*j) for j,k in enumerate(order))

def paint(p,a,phase=None):
    p=copy.deepcopy(p)
    t=a['target']
    targets={k:g for k,_,g in groups(p['controllers'])}
    group=targets.get(t)
    if not group:raise ValueError('Select a detected device')
    if any(not 0<=a[k]<=100 for k in ('brightness','speed')):raise ValueError('Invalid slider')
    if a.get('pattern'):
        validate_pattern(a['pattern'])
        if len(a['pattern']['pixels'])!=group['pattern_count']:
            raise ValueError('This effect needs a different LED count')
        if a['pattern']['motion']=='Travel':
            if not t.isdigit() or not instant_loop(p['controllers'][int(t)]):
                raise ValueError('Select a compatible mouse for hardware motion')
            d=p['controllers'][int(t)]
            steps=a['pattern']['steps']
            elapsed=(phase or 0)%sum(z['seconds'] for z in steps)
            for z in steps:
                ix=resolve(d,z['effect'])
                if ix is None or d['modes'][ix]['flags'] not in (3,19):
                    raise ValueError('Mouse does not support this motion')
            for z in steps:
                if elapsed<z['seconds']:break
                elapsed-=z['seconds']
            return paint(p,dict(a,pattern=None,**z))
        parts=pattern_parts(targets,t)
        if parts!=[t]:
            for key in parts:
                p=paint(p,adapt(a,key,targets[key]['leds_count']),phase)
            return p
    for i in group['ids']:
        d=p['controllers'][i]
        obj=d
        start,end=0,len(d['colors'])
        if t.startswith('z'):
            z=int(t.split('_')[1])
            zone=d['zones'][z]
            if zone.get('modes') and phase is None and resolve(zone,a['effect']) is not None:obj=zone
            start=sum(x['leds_count'] for x in d['zones'][:z])
            end=start+zone['leds_count']
        if obj is d:
            for zone in d['zones']:
                if zone.get('modes'):zone['active_mode']=-1
        effect=a['effect']
        ix=resolve(obj,'Direct' if phase is not None else effect)
        if ix is None:raise ValueError('Unsupported effect. Select an individual device.')
        obj['active_mode']=ix
        m=obj['modes'][ix]
        flags=m['flags']
        pattern=a.get('pattern')
        if pattern:
            validate_pattern(pattern)
            if (effect!='Direct' or not flags&32 or flags&512 or a['led'] or len(pattern['pixels'])!=end-start
                or t in ('all','ram') or (t.isdigit() and any(k.startswith('z'+t+'_') for k,_,_ in groups(p['controllers'])))):
                raise ValueError('Choose a single compatible zone with the same LED count')
        b=0 if effect=='Off' else a['brightness']
        for bit,k,v in [(1,'speed',a['speed']),(16,'brightness',100 if flags&32 else b)]:
            if flags&bit:m[k]=round(m[k+'_min']+(m[k+'_max']-m[k+'_min'])*v/100)
        if flags&14:
            dirs=[j for j in range(6) if flags&(2<<(j//2))]
            m['direction']=a['direction'] if a['direction'] in dirs else dirs[a['direction']%2]
        if flags&32:
            if a['led']:
                start+=a['led']-1
                if start>=end or a['led']<1:raise ValueError('LED outside this zone')
                end=start+1
            if end>len(d['colors']) or end<=start:raise ValueError('Set LED counts in Lighting studio first.')
            orders=[]
            for j,z in enumerate(d['zones']):
                orders.extend([a.get('orders',{}).get(f'z{i}_{j}','RGB')]*z['leds_count'])
            for k in range(start,end):
                values=rgb(a['color'])
                level=b
                if pattern:
                    values,scale=pixel(pattern,k-start,phase or 0)
                    level*=scale
                elif phase is not None:
                    frac=(k-start)/(end-start)
                    if effect in ('Ocean','Sunset','Random'):
                        if effect=='Random':
                            def hue(n):return (math.sin(n*12.9898+1.5)*43758.5453)%1
                            n=math.floor(phase)
                            h=hue(n)+((hue(n+1)-hue(n)+.5)%1-.5)*(.5-.5*math.cos(math.pi*(phase%1)))
                        else:
                            h=(.52 if effect=='Ocean' else .99)+.075*math.sin(phase*math.tau)
                        values=[255*v for v in colorsys.hsv_to_rgb(h%1,1,1)]
                    elif effect=='Twinkle':
                        level*=.14+.86*(.5+.5*math.sin(phase*math.tau+(k-start)*2.4))**5
                    elif effect=='Comet':
                        pos=(end-1-k)/(end-start) if a['direction']%2 else frac
                        level*=.06+.94*math.exp(-6*((phase-pos)%1))
                    elif effect=='Heartbeat':
                        x=phase%1
                        level*=.08+.92*max(0,1-abs(x-.2)*10,.72-abs(x-.41)*8)
                    elif effect=='Candle':
                        level*=.7+.18*math.sin(phase*41)+.12*math.sin(phase*73)
                    elif effect=='Aurora':
                        values=[255*v for v in colorsys.hsv_to_rgb(.5+.16*math.sin(phase*math.tau),.84,1)]
                    elif effect in ('Rain','Marquee','Visor','Sequential','Color Wave','Color Shift','Color Pulse'):
                        pos=(end-1-k)/(end-start) if a['direction']%2 else frac
                        x=phase%1
                        if a.get('random'):values=[255*v for v in colorsys.hsv_to_rgb((int(phase)*.382)%1,1,1)]
                        if effect=='Rain':level*=max(0,1-((x-pos)%1)*3.5)**2
                        if effect=='Marquee':level*=1 if (k-start-int(phase*9)*(-1 if a['direction']%2 else 1))%3==0 else .08
                        if effect=='Visor':level*=max(0,1-abs(pos-abs(2*x-1))*4)
                        if effect=='Sequential':level*=int(pos<=x)
                        if effect=='Color Wave':level*=.5+.5*math.cos((x-pos)*math.tau)
                        if effect=='Color Pulse':level*=.52+.48*math.cos(phase*math.tau)
                        if effect=='Color Shift':
                            w=.5-.5*math.cos(phase*math.tau)
                            values=[(1-w)*v+w*z for v,z in zip(values,rgb(a.get('second','#ffffff')))]
                    elif effect=='Loop' and instant_loop(d):
                        hue=(-phase if a['direction']%2 else phase)%1
                        values=[255*x for x in colorsys.hsv_to_rgb(hue,1,1)]
                    elif effect in ('Breathing','Breath','Pulsing'):
                        level*=.52+.48*math.cos(phase*math.tau)
                    elif effect in ('Color Cycle','Rainbow','Spectrum cycle','Rainbow Wave','Rainbow wave','Wave 1'):
                        wave=frac if effect in ('Rainbow Wave','Rainbow wave','Wave 1') else 0
                        values=[255*x for x in colorsys.hsv_to_rgb((phase+wave*(-1 if a['direction']%2 else 1))%1,1,1)]
                d['colors'][k]=pack(values,level,orders[k] if k<len(orders) else 'RGB')
        elif flags&64:
            m['color_mode']=3 if a['random'] and flags&128 else 2
            colors=[a['color'],a['second']]
            m['colors']=[pack(rgb(colors[j%2]),100 if flags&16 else b) for j in range(min(m['colors_max'],max(2,m.get('colors_min',0))))]
    return p

class Stream:
    """The bundled server's legacy SDK uses controller indices and uint16 LED counts."""
    proc=None
    sock=None
    worker=None
    error=None
    def close(self):
        if self.worker:
            self.stop.set()
            self.worker.join()
            self.worker=None
        if self.sock:self.sock.close();self.sock=None
        if self.proc:
            self.proc.terminate()
            try:self.proc.wait(timeout=3)
            except sp.TimeoutExpired:self.proc.kill();self.proc.wait()
            self.proc=None

    def __init__(self):
        self.last_modes={}
        self.mouse_frames={}
        self.mode_since={}

    def send(self,i,cmd,data=b''):
        self.sock.sendall(struct.pack('<4sIII',b'ORGB',i,cmd,len(data))+data)

    def start(self,launcher,profiles,p):
        import json,os
        with socket.socket() as s:
            s.bind(('127.0.0.1',0))
            port=s.getsockname()[1]
        key='Luma-'+os.urandom(8).hex()
        path=profiles/(key+'.json')
        self.proc=sp.Popen([launcher,'--rgb','--noautoconnect','--server-host','127.0.0.1','--server-port',str(port),'--save-profile',key],stdout=sp.DEVNULL,stderr=sp.DEVNULL)
        try:
            for _ in range(160):
                if self.proc.poll()!=None:raise ValueError('Preview engine stopped')
                time.sleep(.075)
                if path.exists():
                    try:
                        found=json.loads(path.read_text())
                        if layout(found)!=layout(p):raise ValueError('Hardware changed. Rescan in System before previewing.')
                        self.sock=socket.create_connection(('127.0.0.1',port),timeout=1)
                        self.last_modes.clear()
                        self.send(0,40,struct.pack('<I',3))
                        break
                    except (OSError,json.JSONDecodeError):continue
            else:raise ValueError('Preview engine timed out')
        except Exception:
            self.close()
            raise
        finally:path.unlink(missing_ok=True)

    def hardware_step(self,i,d):
        # SDK v3 supports brightness and still uses the verified controller indices.
        # Send only volatile UpdateMode, and only when the step changes.
        ix=d['active_mode']
        m=d['modes'][ix]
        name=m['name'].encode()+bytes(1)
        values=[m.get(k,0) for k in ('flags','speed_min','speed_max','brightness_min','brightness_max',
                'colors_min','colors_max','speed','brightness','direction','color_mode')]
        data=struct.pack('<IH',ix,len(name))+name+struct.pack('<12IH',0,*values,0)
        if self.last_modes.get(i)!=data:
            self.send(i,1101,struct.pack('<I',len(data)+4)+data)
            self.last_modes[i]=data
            self.mode_since[i]=time.monotonic()

    def output(self,out,ids,elapsed=0):
        for i in ids:
            d=out['controllers'][i]
            if (instant_loop(d) and d['active_mode']>=0 and
                d['modes'][d['active_mode']]['name'] in ('Fill','Rainbow wave','Loop')):
                self.hardware_step(i,d)
                m=d['modes'][d['active_mode']]
                self.mouse_frames[i]=dict(time=time.monotonic(),elapsed=elapsed,since=self.mode_since[i],
                    effect='Hardware loop' if m['name']=='Loop' else m['name'],direction=m.get('direction',0),
                    speed=m['speed']/max(1,m['speed_max']),brightness=m['brightness']/max(1,m['brightness_max']) if m['flags']&16 else 1)
                continue
            c=d['colors']
            self.send(i,1050,struct.pack('<IH'+str(len(c))+'I',6+len(c)*4,len(c),*c))
            if instant_loop(d):
                self.mouse_frames[i]=dict(time=time.monotonic(),elapsed=elapsed,rgb=c[0])

    def preview(self,p,a,ids):
        if self.worker:self.stop.set();self.worker.join();self.worker=None
        if self.error:
            err=self.error;self.error=None
            raise err
        # Keep other DIMMs lit while the background service yields to live preview.
        steady=set(direct_memory(p))-set(ids)
        running=[x for x in memory_effects(p) if int(x['target']) not in ids]
        other=[x for x in p.get('luma_motion',[]) if x['target'].isdigit() or x['target'].startswith('z')]
        def controller(x):
            return int(x['target'].lstrip('z').split('_')[0])
        other=[x for x in other if controller(x) not in ids or
               (a['target'].startswith('z') and x['target'].startswith('z') and x['target']!=a['target'])]
        extra={controller(x) for x in other}-set(ids)
        steady-=extra
        moving=animated(a) or bool(other) or a['effect'] not in ('Direct','Off')
        native={controller(x) for x in [a,*other] if x.get('pattern',{}).get('motion')=='Travel'}
        for i in [*ids,*extra,*steady,*(int(x['target']) for x in running)]:
            if i not in native:
                self.last_modes.pop(i,None)
                self.send(i,1100)
        self.mouse_frames.clear()
        def frame(elapsed,refresh):
            if refresh and steady:self.output(p,steady)
            for x in running:
                self.output(paint(p,x,clock_phase(x,elapsed)),[int(x['target'])])
            if moving or refresh:
                base=p
                for x in other:base=paint(base,x,clock_phase(x,elapsed))
                self.output(paint(base,a,clock_phase(a,elapsed)),[*ids,*extra],elapsed)
        frame(0,True)
        if not (moving or steady or running or any(i in direct_memory(p) for i in ids)):return
        self.stop=threading.Event()
        def animate():
            start=time.monotonic()
            refresh=2
            try:
                while not self.stop.wait(.1 if running or moving else .25):
                    elapsed=time.monotonic()-start
                    frame(elapsed,elapsed>=refresh)
                    if elapsed>=refresh:refresh=elapsed+2
            except Exception as e:self.error=e
        self.worker=threading.Thread(target=animate,daemon=True)
        self.worker.start()
