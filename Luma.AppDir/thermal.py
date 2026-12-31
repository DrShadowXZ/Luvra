"""Headless worker for the verified Eagle wiring. Never infer PWM ownership from an RPM label."""
import os, sys, time, signal, tomllib, math, socket
from pathlib import Path

cfg=Path.home()/'.config/luma/fan-control'
temps=[[0,50,60,70,78,84,100],[0,55,62,70,77,83,100]]
base={'Quiet':[[32,32,43,62,82],[32,32,42,58,78]],
      'Balanced':[[40,40,54,73,92],[38,38,52,70,90]],
      'Gaming':[[47,47,64,83,100],[48,48,65,82,100]]}
def graphs(name):
    return [[dict(temp=t,percent=p) for t,p in zip(ts,ps+[100,100])] for ts,ps in zip(temps,base[name])]

def duty(points,t):
    if not 0<t<=125:raise ValueError('Temperature outside valid range')
    for a,b in zip(points,points[1:]):
        if t<=b['temp']:
            return math.ceil(2.55*(a['percent']+(b['percent']-a['percent'])*(t-a['temp'])/(b['temp']-a['temp'])))
    return 255

def find(name):
    h,=[p for p in Path('/sys/class/hwmon').glob('hwmon*') if (p/'name').read_text().strip()==name]
    return h

def runtime():
    return Path(os.environ['XDG_RUNTIME_DIR'])

def heartbeat():
    # Only a complete cycle with verified readback counts as progress.
    address=os.environ.get('NOTIFY_SOCKET')
    if not address or not os.environ.get('WATCHDOG_USEC'):return
    if address.startswith('@'):address=chr(0)+address[1:]
    with socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM) as channel:
        channel.setblocking(False)
        channel.sendto(b'WATCHDOG=1',address)

def manual(mode,duty):
    # it87 can report 0 at full duty even after writing enable=1.
    return mode==1 or (mode==0 and duty==255)

def restore(h,marker):
    if not marker.exists():return
    pending=set('12')
    for attempt in range(9):
        for i in list(pending):
            p=h/f'pwm{i}_enable'
            try:
                if p.read_text().strip() in ('0','1') and attempt%4==0:p.write_text('2')
                if p.read_text().strip()=='2':pending.remove(i)
            except OSError:pass
        if not pending:
            marker.unlink(missing_ok=True)
            return
        time.sleep(.25)
    raise RuntimeError('Cannot confirm firmware control on PWM '+', '.join(sorted(pending)))

def config():
    settings=tomllib.loads((cfg/'settings.toml').read_text())
    name=settings.get('current_config','Default')
    token=settings.get('luvra_request','login')
    if name=='Default' or settings.get('inactive'):return 'Default',[],token
    if name not in [*base,'Max','Luma']:raise ValueError('Unrecognized preset')
    data=tomllib.loads((cfg/(name+'.toml')).read_text())
    if [c['id'] for c in data['Control']]!=[f'pwm{i}-it8696_a0060507-isa-0a40-pwm{i}' for i in '12']:raise ValueError('Mapping changed')
    curves=[x['coord'] for x in data.get('Graph',[])]
    if name!='Max':
        if [[p['temp'] for p in g] for g in curves]!=temps:raise ValueError('Unexpected curve')
        for g in curves:
            a=[p['percent'] for p in g]
            if a!=sorted(a) or a[0]<32 or a[-2:]!=[100,100] or any(type(x)!=int for x in a):raise ValueError('Invalid duty')
    return name,curves,token

def cycle(h,cpu,gpu,name,curves,previous,marker):
    t,u=[int((s/'temp1_input').read_text())/1000 for s in (cpu,gpu)]
    if not (0<t<=125 and 0<u<=125):raise ValueError('Temperature unavailable')
    speeds=[255,255] if name=='Max' else [duty(curves[0],t),duty(curves[1],max(t,u))]
    for k,i in enumerate('12'):
        if int((h/f'fan{i}_input').read_text())<=0:raise ValueError('Missing tachometer')
        mode=int((h/f'pwm{i}_enable').read_text())
        if previous is None:
            if mode!=2:raise ValueError('PWM '+i+' already controlled. Return it to automatic first.')
        elif not manual(mode,previous[k]):raise ValueError('PWM '+i+' control changed')
    if previous is None:marker.touch()
    for i,speed in enumerate(speeds,1):
        enable=h/f'pwm{i}_enable'
        if previous is None or (speed<255 and enable.read_text().strip()=='0'):enable.write_text('1')
        p=h/f'pwm{i}'
        if int(p.read_text())!=speed or previous is None:p.write_text(str(speed))
        if abs(int(p.read_text())-speed)>1 or not manual(int((h/f'pwm{i}_enable').read_text()),speed):
            raise RuntimeError('PWM '+str(i)+' did not accept speed')
    return speeds

def startup_devices(marker):
    # At login the sensor modules and device ACLs can arrive separately.
    # Wait before taking ownership. Retry only discovery, never a PWM write.
    for attempt in range(24):
        try:
            h=find('it8696_a0060507')
            if all(os.access(h/f'pwm{i}_enable',os.W_OK) and os.access(h/f'pwm{i}',os.W_OK) for i in '12'):
                if marker.exists():restore(h,marker)
                if config()[0]=='Default':return None
                cpu,gpu=find('k10temp'),find('amdgpu')
                if (all(0<int((s/'temp1_input').read_text())<=125000 for s in (cpu,gpu))
                    and all(int((h/f'fan{i}_input').read_text())>0 for i in '12')):
                    return h,cpu,gpu
        except (OSError,ValueError):pass
        time.sleep(.25)
    raise RuntimeError('Check fan controller access, both RPM readings and CPU/GPU sensors')

def run():
    if Path('/sys/class/dmi/id/board_name').read_text().strip()!='X870 EAGLE WIFI7':raise ValueError('Unknown board')
    marker=runtime()/'luvra-pwm-owned'
    ack=runtime()/'luvra-pwm-applied'
    ack.unlink(missing_ok=True)
    if sys.argv[1]=='restore':
        if marker.exists():restore(find('it8696_a0060507'),marker)
        return
    if config()[0]=='Default' and not marker.exists():return
    devices=startup_devices(marker)
    if devices is None:return
    h,cpu,gpu=devices
    def stop(*args):raise SystemExit
    signal.signal(signal.SIGTERM,stop)
    try:
        previous=None
        applied=None
        while True:
            name,curves,token=config()
            if name=='Default':return
            previous=cycle(h,cpu,gpu,name,curves,previous,marker)
            if applied!=(name,token):
                ack.write_text(name+' '+token)
                applied=(name,token)
            heartbeat()
            time.sleep(1)
    finally:
        try:restore(h,marker)
        finally:ack.unlink(missing_ok=True)

if __name__=='__main__':
    try:run()
    except Exception as error:
        (runtime()/'luvra-pwm-error').write_text(str(error))
        raise
