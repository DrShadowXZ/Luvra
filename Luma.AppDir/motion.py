"""Run saved Direct animations in one session, with one clock for all zones."""
import sys,json,time,signal,os,subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import clock_phase,animated,Stream,groups,paint,direct_memory,memory_effects
base=Path.home()/'.config/luma'
profiles=base/'OpenRGB/profiles'
def run():
    path=next((profiles/n for n in ('Eagle Last.json','Luma Last.json') if (profiles/n).exists()),None)
    if not path:return
    p=json.loads(path.read_text())
    actions=p.get('luma_motion',[])
    memory=direct_memory(p)
    ram=memory_effects(p)
    if not actions and not memory and not ram:return
    targets={k:g for k,_,g in groups(p['controllers'])}
    ids=set()
    for a in actions:
        target=targets[a['target']]
        if not animated(a) and not any(m.get('software') and m['name']==a['effect'] for m in target['modes']):raise ValueError('Invalid animation')
        ids.update(target['ids'])
    ids.update(int(a['target']) for a in ram)
    memory=set(memory)-ids
    actions=actions+ram
    if (base/'sleeping').exists() or subprocess.run(['pgrep','-u',str(os.getuid()),'-x','openrgb'],stdout=subprocess.DEVNULL).returncode==0:return
    stream=Stream()
    try:
        stream.start(str(Path.cwd()/'AppRun'),profiles,p)
        native={int(a['target']) for a in actions if a.get('pattern',{}).get('motion')=='Travel'}
        for i in ids.union(memory)-native:stream.send(i,1100)
        start=time.monotonic()
        refresh=0
        runtime=os.getenv('XDG_RUNTIME_DIR')
        monitor=Path(runtime)/'luvra-mouse.json' if runtime else None
        while not (base/'sleeping').exists():
            elapsed=time.monotonic()-start
            # Refresh volatile Direct data only. Never resave firmware effects.
            if memory and elapsed>=refresh:
                stream.output(p,memory)
                refresh=elapsed+2
            frame=p
            for a in actions:frame=paint(frame,a,clock_phase(a,elapsed))
            stream.output(frame,ids,elapsed)
            # Atomic snapshots in the private runtime directory, never the saved profile.
            if monitor and stream.mouse_frames:
                try:
                    tmp=monitor.with_suffix('.tmp')
                    tmp.write_text(json.dumps(stream.mouse_frames))
                    tmp.replace(monitor)
                except OSError:
                    monitor=None
            time.sleep(.1 if ram else .065 if actions else .25)
    finally:stream.close()
if __name__=='__main__':
    signal.signal(signal.SIGTERM,lambda *_:sys.exit())
    run()
