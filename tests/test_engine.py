"""Hardware-free profile and SDK frame checks."""
import sys
import unittest
import itertools
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Luma.AppDir'))
from engine import groups,pack,paint,Stream,layout

def controller(name,kind):
    return dict(type=kind,name=name,colors=[0]*6,active_mode=0,
        modes=[dict(name='Direct',flags=32),dict(name='Rainbow Wave',flags=512)],
        zones=[dict(name=z,leds_count=3,modes=[]) for z in ['a','b']])

class Tests(unittest.TestCase):
    def setUp(self):
        self.p=dict(controllers=[controller('keyboard',5),controller('board',0),controller('RAM',1),controller('RAM',1)])
        self.a=dict(effect='Direct',color='#112233',led=0,speed=50,brightness=100,target='all',direction=0)

    def test_motion(self):
        from engine import saved
        mouse=controller('mouse',6)
        mouse.update(colors=[0],zones=[dict(name='mouse',leds_count=1)])
        self.p['controllers'].append(mouse)
        targets={k:g for k,_,g in groups(self.p['controllers'])}
        for key,count in [('4',8),('z1_0',15)]:
            effects=[m['name'] for m in targets[key]['modes'] if m.get('software')]
            self.assertEqual(len(effects),count)
            for effect in effects:
                args=dict(self.a,target=key,effect=effect)
                i=targets[key]['ids'][0]
                frames={tuple(paint(self.p,args,x/25)['controllers'][i]['colors']) for x in range(25)}
                self.assertGreater(len(frames),1,effect)
                self.p=saved(self.p,args)
        self.assertEqual(len(self.p['luma_motion']),2)
        self.assertNotIn('luma_motion',saved(self.p,self.a))

    def test_group_animation(self):
        from engine import saved
        from recall import editor
        self.p['controllers'].pop(0)
        self.p['controllers'][0]['modes'].append(dict(name='Random',flags=272))
        targets=groups(self.p['controllers'])
        for k,_,g in targets:
            self.assertEqual([m['name'] for m in g['modes']][-2:],['Off','Random'])
        p=saved(self.p,dict(self.a,effect='Ocean'))
        q=saved(p,dict(self.a,target='z0_1',effect='Off'))
        self.assertEqual({a['target'] for a in q['luma_motion']},{'z0_0','z1_0','z1_1','z2_0','z2_1'})
        self.assertEqual(editor(q,targets,{})['z0_0']['effect'],'Ocean')
        self.assertEqual(editor(q,targets,{})['z0_1']['effect'],'Off')
        self.p['controllers'][0]['modes'][0]['flags']|=512
        self.assertFalse(any(m.get('software') for m in groups(self.p['controllers'])[0][2]['modes']))

    def test_dynamic_groups(self):
        targets={k:g for k,_,g in groups(self.p['controllers'])}
        self.assertEqual(targets['ram']['ids'],[2,3])
        self.assertEqual([m['name'] for m in targets['all']['modes']],['Direct','Rainbow Wave','Off'])
        self.assertEqual(groups([]),[])
        self.assertNotEqual(layout(self.p),layout(dict(controllers=self.p['controllers'][::-1])))

    def test_led_and_header(self):
        out=paint(self.p,dict(self.a,target='z1_1',led=2,orders={'z1_1':'GRB'}))
        self.assertEqual(out['controllers'][1]['colors'],[0,0,0,0,0x331122,0])
        self.assertFalse(any(self.p['controllers'][1]['colors']))
        self.assertEqual(out['controllers'][0],self.p['controllers'][0])
        with self.assertRaises(ValueError):paint(self.p,dict(self.a,led=7))

    def test_calibration(self):
        values=[1,2,3]
        for order in itertools.permutations('RGB'):
            sent=pack(values,100,order)
            for i,k in enumerate(order):
                self.assertEqual((sent>>(8*i))&255,values['RGB'.index(k)])

    def test_phase(self):
        for effect in ['Breathing','Color Cycle','Rainbow Wave']:
            a=dict(self.a,effect=effect)
            x=paint(self.p,a,0)['controllers']
            y=paint(self.p,a,.33)['controllers']
            self.assertEqual(x[0]['colors'],x[3]['colors'])
            self.assertNotEqual(x[0]['colors'],y[0]['colors'])
            self.assertEqual(x[0]['active_mode'],0)
        self.assertFalse(any(paint(self.p,dict(self.a,effect='Off'))['controllers'][0]['colors']))

    def test_rain(self):
        a=dict(self.a,target='2',effect='Rain')
        x,y=[paint(self.p,a,t)['controllers'] for t in (.1,.4)]
        self.assertNotEqual(x[2]['colors'],y[2]['colors'])
        self.assertEqual(x[3],self.p['controllers'][3])
        self.assertEqual(x[2]['active_mode'],0)

    def test_duty(self):
        from thermal import duty,graphs
        for name in ['Quiet','Balanced','Gaming']:
            for points in graphs(name):
                self.assertEqual(duty(points,84),255)
                self.assertGreaterEqual(duty(points,45),82)
                self.assertGreater(duty(points,68),duty(points,50))
                with self.assertRaises(ValueError):duty(points,0)

    def test_recall(self):
        from engine import saved
        from recall import editor
        p=self.p
        for i,speed in enumerate([50,100]):
            p=saved(p,dict(self.a,target='z1_'+str(i),effect='Marquee',speed=speed))
        e=editor(p,groups(p['controllers']),{})
        self.assertTrue(e['1']['mixed'])
        for i in range(2):
            v=e['z1_'+str(i)]
            self.assertEqual((v['effect'],v['speed']),('Marquee',50+50*i))
        p=saved(p,dict(self.a,brightness=39))
        e=editor(p,groups(p['controllers']),{})
        self.assertEqual(e['all']['brightness'],39)
        self.assertEqual(e['z1_0']['color'],'#112233')

    def test_memory(self):
        from engine import saved,memory_effects,direct_memory
        for d in self.p['controllers'][2:]:
            d['name']='Corsair Vengeance RGB DDR5'
            d['modes'].append(dict(name='Sequential',flags=512+64,colors_max=1))
        p=saved(self.p,dict(self.a,target='ram'))
        p=saved(p,dict(self.a,target='3',effect='Sequential',random=False,second='#ff0000'))
        self.assertEqual(direct_memory(p),[2])
        action,=memory_effects(p)
        for x in range(50):
            d=paint(p,action,x/50)['controllers'][3]
            self.assertEqual(d['active_mode'],0)
            self.assertTrue(any(d['colors']))
        p=saved(p,dict(self.a,target='ram',effect='Off'))
        self.assertFalse(memory_effects(p) or direct_memory(p))

    def test_volatile(self):
        calls=[]
        stream=Stream()
        stream.send=lambda i,cmd,data=b'':calls.append(cmd)
        stream.preview(self.p,self.a,[0,1])
        stream.close()
        self.assertEqual(calls,[1100,1100,1050,1050])

    def test_custom(self):
        from engine import saved,animated,validate_pattern
        from recall import editor
        for motion in ['Still','Spin','Pulse','Reverse','Bounce','Ripple','Sparkle']:
            item=dict(version=1,name='Ice',shape='Fan',motion=motion,pixels=['#ff0000','#00ff00','#0000ff'])
            a=dict(self.a,target='z1_1',pattern=item)
            out=saved(self.p,a)
            self.assertEqual(animated(a),motion!='Still')
            self.assertEqual(bool(out.get('luma_motion')),animated(a))
            self.assertEqual(editor(out,groups(out['controllers']),{})['z1_1']['pattern'],item)
            self.assertEqual(paint(self.p,a,0)['controllers'][1]['colors'][:3],[0]*3)
            if motion=='Spin':self.assertEqual(paint(self.p,a,.4)['controllers'][1]['colors'][3:],[0xff0000,255,65280])
        for bad in [dict(item,pixels=[]),dict(item,name='../x'),dict(item,motion='bad'),dict(item,pixels=['#abcdef']*513),dict(item,pixels=['x'])]:
            with self.assertRaises(ValueError):validate_pattern(bad)
        for key in ('1','all','ram'):
            group=saved(self.p,dict(a,target=key))
            self.assertTrue(group['luma_motion'])
            with self.assertRaises(ValueError):saved(self.p,dict(a,target=key,pattern=dict(item,pixels=['#abcdef'])))

    def test_mouse_refresh(self):
        from engine import direct_memory
        d=controller('',6)
        d.update(description='Instant USB Gaming Mouse',colors=[0xff])
        d['modes'][0].update(flags=48,brightness=7)
        self.assertEqual(direct_memory(dict(controllers=[d])),[0])
        d['colors']=[0]
        self.assertEqual(direct_memory(dict(controllers=[d])),[])

    def test_speaker_frames(self):
        from engine import adapt,validate_pattern,saved
        d=controller('',12)
        p=dict(controllers=[d])
        item=dict(shape='Speakers',version=1,name='Pair',motion='Still',pixels=['#112233']*3,frames=[['#ffffff']*3])
        a=dict(self.a,target='0',pattern=item)
        self.assertEqual(groups([d])[-3][1],'Speakers')
        self.assertEqual(len(saved(p,a)['luma_motion']),2)
        self.assertNotEqual(paint(p,a,0),paint(p,a,.5))
        self.assertEqual(adapt(a,'0',1)['pattern']['frames'],[['#ffffff']])
        with self.assertRaises(ValueError):validate_pattern(dict(item,frames=[[]]))

    def test_instant_loop(self):
        from engine import memory_effects
        d=controller('mouse',6)
        d.update(description='Instant USB Gaming Mouse',colors=[0],active_mode=1,zones=[dict(name='mouse',leds_count=1,modes=[])])
        d['modes'][0].update(flags=48,brightness=7,brightness_min=0,brightness_max=7)
        d['modes'][1].update(name='Loop',flags=19,brightness=7,brightness_min=0,brightness_max=7)
        p=dict(controllers=[d])
        a,=memory_effects(p)
        frames={paint(p,a,t)['controllers'][0]['colors'][0] for t in (0,.3,.6)}
        self.assertGreater(len(frames),1)
        self.assertNotIn(0,frames)
        d['modes'][1]['brightness']=0
        self.assertFalse(memory_effects(p))
        d['modes'][1]['brightness']=7
        from engine import saved, clock_phase
        d['modes'][1].update(speed_min=0,speed_max=5,speed=2)
        d['modes'].append(dict(d['modes'][1],name='Fill'))
        steps=[dict(effect=k,direction=i,seconds=3,speed=40,brightness=100) for i,k in enumerate(['Hardware loop','Fill'])]
        a=dict(self.a,target='0',pattern=dict(version=1,name='Chase',shape='Mouse',pixels=['#112233'],motion='Travel',steps=steps))
        out=saved(p,a)
        self.assertFalse(memory_effects(out))
        self.assertEqual(out['luma_motion'][0]['pattern']['steps'],steps)
        stream=Stream()
        packets=[]
        stream.send=lambda i,cmd,data:packets.append(cmd)
        for t in [0,1,3,6]:
            stream.output(paint(p,a,clock_phase(a,t)),[0],t)
            frame=stream.mouse_frames[0]
            self.assertEqual(frame['elapsed'],t)
            self.assertEqual(frame['effect'],steps[(t//3)%2]['effect'])
            if t==0:start=frame['since']
            if t==1:self.assertEqual(frame['since'],start)
        self.assertEqual(packets,[1101]*3)
        d['active_mode']=0
        d['colors'][0]=0x123456
        stream.output(p,[0],7)
        self.assertEqual(stream.mouse_frames[0]['rgb'],0x123456)
        d['active_mode']=1
        d['description']='Other mouse'
        self.assertFalse(memory_effects(p))

if __name__=='__main__':unittest.main()
