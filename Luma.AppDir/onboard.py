"""Explicit one-shot Static save for a single, verified X870 controller."""
from pathlib import Path
import json,struct,sys,time
sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import last_state,Stream,pack,rgb

def request(stream,idx,cmd,data=b''):
    stream.send(idx,cmd,data)
    def read(n):
        result=bytearray()
        while len(result)<n:
            chunk=stream.sock.recv(n-len(result))
            if not chunk:raise RuntimeError('Controller disconnected')
            result.extend(chunk)
        return result
    for _ in range(10):
        magic,i,c,n=struct.unpack('<4sIII',read(16))
        if magic!=b'ORGB' or n>2**22:raise ValueError('Unexpected SDK response')
        reply=read(n)
        if c==cmd and i==idx:return reply
    raise RuntimeError('No SDK response')

def static(stream,i,d):
    data=request(stream,i,1,struct.pack('<I',3))
    n,kind=struct.unpack_from('<II',data)
    if kind!=0 or n!=len(data):raise ValueError('Invalid motherboard response')
    pos=8
    def string():
        nonlocal pos
        size=struct.unpack_from('<H',data,pos)[0]
        pos+=size+2
        return data[pos-size:pos].rstrip(b'\0').decode()
    fields=[string() for _ in range(6)]
    if fields[0]!=d['name'] or fields[4]!=d['serial']:raise ValueError('Board changed')
    count,active=struct.unpack_from('<Hi',data,pos)
    pos+=6
    for j in range(count):
        start=pos
        name=string()
        flags=struct.unpack_from('<I',data,pos+4)[0]
        pos+=48
        size=struct.unpack_from('<H',data,pos)[0]
        pos+=2+size*4
        if name=='Static' and flags&256 and size==1 and pos<=len(data):
            return j,active,bytes(data[start:pos])
    raise ValueError('No manual Static storage on this board')

def boot_color(i,d,p):
    if d['modes'][d['active_mode']]['name']=='Direct' and len(set(d['colors']))==1:
        if not any(z.get('active_mode',-1)>=0 for z in d['zones']):return d['colors'][0]
    keys={f'z{i}_0',f'z{i}_1'}
    edits={a['target']:a for a in p.get('luma_editor',[]) if a['target'] in keys}
    colors=set()
    for a in edits.values():
        level=a.get('brightness',100)
        if a.get('led') or a.get('pattern') or a.get('random') or a['effect']=='Off' or not 0<level<=100:break
        colors.add(pack(rgb(a['color']),level))
    else:
        if set(edits)==keys and len(colors)==1 and 0 not in colors:return colors.pop()
    raise ValueError('Apply the same base color to both fan headers or one Direct color to the entire motherboard.')

def save(p,profiles,launcher,commit=False):
    i,d=next((i,d) for i,d in enumerate(p['controllers']) if d['type']==0 and d['name']=='X870 EAGLE WIFI7' and d['serial']=='0x5711C000')
    color=boot_color(i,d,p)
    s=Stream()
    try:
        s.start(launcher,profiles,p)
        request(s,0,40,struct.pack('<I',3))
        j,_,raw=static(s,i,d)
        selected=raw[:-4]+struct.pack('<I',color)
        msg=struct.pack('<II',8+len(selected),j)+selected
        s.send(i,1101,msg)
        time.sleep(.5)
        mode,active,now=static(s,i,d)
        if active!=j or mode!=j or selected!=now:raise RuntimeError('Board did not accept Static')
        if commit:
            s.send(i,1102,msg)
            time.sleep(.6)
            if static(s,i,d)!=(j,j,selected):raise RuntimeError("Static mode changed during save. Check at cold boot.")
    finally:s.close()

if __name__=='__main__':
    import subprocess
    if subprocess.run(['pgrep','-x','openrgb'],stdout=subprocess.DEVNULL).returncode==0:sys.exit('Close RGB editor')
    profiles=Path.home()/'.config/luma/OpenRGB/profiles'
    save(json.loads(last_state(profiles).read_text()),profiles,str(Path.cwd()/'AppRun'),sys.argv[1:]==['--save'])
    print('Static accepted',sys.argv[1:])
