"""Keep an active login's lighting in sync with logind sleep transitions."""
import shutil,json,sys,os,subprocess as sp,time,tempfile
from pathlib import Path
from PySide6.QtCore import QCoreApplication,QObject,Slot,QTimer,QLockFile
from PySide6.QtDBus import QDBusConnection,QDBusInterface,QDBusMessage
sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import last_state
base=Path.home()/'.config/luma'
profiles=base/'OpenRGB/profiles'
appdir=Path.home()/'.local/share/luma/current'
flag=base/'sleeping'
def last():
    path=last_state(profiles)
    return path if path.exists() else None
def dark(p):
    items=[]
    for d in p['controllers']:
        if d['type'] not in (0,1):continue
        mode=next((i for i,m in enumerate(d['modes']) if m['name']=='Direct' and m['flags']&32 and not m['flags']&512),None)
        if mode is not None:
            zones=[dict(z,active_mode=-1) if z.get('modes') else z for z in d['zones']]
            items.append(dict(d,active_mode=mode,zones=zones,colors=[0]*len(d['colors'])))
    return dict(p,controllers=items)
def busy():
    return sp.run(['pgrep','-u',str(os.getuid()),'-x','openrgb'],stdout=sp.DEVNULL).returncode==0
def identity(d):
    return (d['type'],d['name'],d.get('serial',''),d.get('location','').split(', ')[-1] if d['type']==1 else '')
def load(name,timeout):
    expected=json.loads((profiles/(name+'.json')).read_text())['controllers']
    key='Luma-check-'+os.urandom(8).hex()
    receipt=profiles/(key+'.json')
    try:
        res=sp.run([str(appdir/'AppRun'),'--rgb','--noautoconnect','--profile',name,'--save-profile',key],timeout=timeout,stdout=sp.PIPE,stderr=sp.STDOUT)
        if res.returncode or b'Profile loaded successfully' not in res.stdout:raise RuntimeError('Profile restore failed')
        actual=json.loads(receipt.read_text())['controllers']
        for d in expected:
            if d['type'] not in (0,1):continue
            found=next((f for f in actual if identity(f)==identity(d)),None)
            if not found or found['active_mode']!=d['active_mode']:
                raise RuntimeError('Missing controller or mode mismatch on '+d['name'])
            if d['active_mode']>=0 and d['modes'][d['active_mode']]['name']=='Direct' and found['colors']!=d['colors']:
                raise RuntimeError('Direct color mismatch on '+d['name'])
    finally:receipt.unlink(missing_ok=True)
def blackout():
    path=last()
    if not path:return
    p=dark(json.loads(path.read_text()))
    if not p['controllers']:return
    with tempfile.NamedTemporaryFile(mode='w',dir=profiles,prefix='Luma-',suffix='.json') as f:
        key=Path(f.name).stem
        json.dump(dict(p,profile_name=key),f)
        f.flush()
        for _ in range(10):
            if not busy():break
            time.sleep(.05)
        else:raise RuntimeError('Lighting controller occupied')
        load(key,3.6)

def login():
    # Use the same checked restore as wake. Never wait for an unrelated mouse
    # or a hard-coded bus address before restoring available devices.
    for delay in (0,.5,1,2,4,6,8,10):
        time.sleep(delay)
        path=last()
        if not path or flag.exists():return
        if busy():
            if shutil.which('systemctl') and sp.run(['systemctl','--user','is-active','--quiet','luma-motion.service']).returncode==0:return
            continue
        try:
            load(path.stem,12)
        except Exception as e:
            print('Login restore pending',e,flush=True)
            continue
        if shutil.which('systemctl'):
            sp.run(['systemctl','--user','start','luma-motion.service'],check=True)
        print('Login lighting restored',flush=True)
        return
    raise RuntimeError('Lighting unavailable at login. Check permissions and rescan devices.')

class Watch(QObject):
    lock=None
    def __init__(self):
        super().__init__()
        self.bus=QDBusConnection.systemBus()
        args=('org.freedesktop.login1','/org/freedesktop/login1','org.freedesktop.login1.Manager')
        self.manager=QDBusInterface(*args,self.bus)
        if not self.bus.connect(*args,'PrepareForSleep',self,'1transition(bool)'):raise RuntimeError('No sleep notifications')
        self.hold()
        self.timer=QTimer(self)
        self.timer.setSingleShot(True)
        self.timer.timeout.connect(self.restore)
    def hold(self):
        reply=self.manager.call('Inhibit','sleep','Luvra','Blank memory and motherboard lighting before suspend','delay')
        if reply.type()==QDBusMessage.ErrorMessage:print(reply.errorMessage(),flush=True)
        else:self.lock=reply.arguments()[0]
    @Slot(bool)
    def transition(self,asleep):
        self.timer.stop()
        if asleep:
            try:
                flag.touch()
                sp.run(['systemctl','--user','stop','luma-motion.service'])
                self.fan_was_active=sp.run(['systemctl','--user','is-active','--quiet','luma-cooling.service']).returncode==0
                if self.fan_was_active:sp.run(['systemctl','--user','stop','--no-block','luma-cooling.service'])
                blackout()
                print('Sleep lighting applied',flush=True)
            except Exception as e:print(e,flush=True)
            finally:self.lock=None
        else:
            flag.unlink(missing_ok=True)
            self.hold()
            if getattr(self,'fan_was_active',False):
                sp.run(['systemctl','--user','start','--no-block','luma-cooling.service'])
            self.attempt=0
            self.timer.start(0)
    @Slot()
    def restore(self):
        path=last()
        if not path:return
        try:
            if busy():raise RuntimeError('RGB device busy')
            expected=json.loads(path.read_text())['controllers']
            if any(d['name']=='X870 EAGLE WIFI7' for d in expected):
                if not any('048D:00005711' in p.read_text().upper() and os.access('/dev/'+p.parent.parent.name,os.W_OK)
                           for p in Path('/sys/class/hidraw').glob('hidraw*/device/uevent')) and self.attempt<3:
                    raise RuntimeError('Waiting for the motherboard USB controller')
            load(path.stem,12)
            sp.run(['systemctl','--user','start','--no-block','luma-motion.service'])
            print('Wake lighting restored',flush=True)
        except Exception as e:
            print(e,flush=True)
            self.attempt+=1
            if self.attempt<8:self.timer.start(min(4000,250*2**(self.attempt-1)))
if __name__=='__main__':
    if '--login' in sys.argv:
        login()
        sys.exit(0)
    app=QCoreApplication(sys.argv)
    lock=QLockFile(str(base/'sleep.lock'))
    if not lock.tryLock(0):sys.exit(0)
    flag.unlink(missing_ok=True)
    w=Watch()
    print('Luvra sleep monitor ready',bool(w.lock and w.lock.isValid()),flush=True)
    if '--check' not in sys.argv:app.exec()
