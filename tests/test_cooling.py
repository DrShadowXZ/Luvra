"""Simulate the it87 full-speed readback without accessing real fans."""
import sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Luma.AppDir'))
import thermal as t
from onboard import boot_color

class Cooling(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.h=h=Path(tmp.name)
        self.marker=h/'owned'
        self.previous=None
        for i in '12':
            (h/f'pwm{i}_enable').write_text('2')
            (h/f'pwm{i}').write_text('90')
            (h/f'fan{i}_input').write_text('800')
        (h/'temp1_input').write_text('42000')

    def apply(self,name):
        self.previous=t.cycle(self.h,self.h,self.h,name,t.graphs(name) if name!='Max' else [],self.previous,self.marker)
        if name=='Max':
            for i in '12':(self.h/f'pwm{i}_enable').write_text('0')

    def test_switch(self):
        for name in ['Quiet','Balanced','Gaming']*10:
            self.apply('Max')
            self.assertEqual(self.previous,[255,255])
            self.apply(name)
            self.assertTrue(max(self.previous)<150)
        self.apply('Max')
        t.restore(self.h,self.marker)
        self.assertFalse(self.marker.exists())
        for i in '12':self.assertEqual((self.h/f'pwm{i}_enable').read_text(),'2')

    def test_no_takeover(self):
        p=self.h/'pwm2_enable'
        p.write_text('0')
        with self.assertRaises(ValueError):self.apply('Quiet')
        t.restore(self.h,self.marker)
        self.assertEqual(p.read_text(),'0')
        self.assertFalse(self.marker.exists())

    def test_sensor_failure(self):
        self.apply('Max')
        (self.h/'temp1_input').write_text('0')
        with self.assertRaises(ValueError):self.apply('Quiet')
        t.restore(self.h,self.marker)
        self.assertEqual((self.h/'pwm1_enable').read_text(),'2')

    def test_late_sensors(self):
        with patch.object(t,'config',return_value=('Quiet',[],'')), patch.object(t,'find',side_effect=[self.h,ValueError(),self.h,self.h,self.h]), patch.object(t.time,'sleep') as wait:
            self.assertEqual(t.startup_devices(self.marker),(self.h,)*3)
            wait.assert_called_once_with(.25)
            self.assertFalse(self.marker.exists())
            self.assertEqual((self.h/'pwm1_enable').read_text(),'2')

    def test_restart_from_disk(self):
        with patch.object(t,'cfg',self.h):
            for name in ['Quiet','Balanced','Gaming','Max','Luma','Default']:
                (self.h/'settings.toml').write_text(f'current_config="{name}"\nluvra_request="saved"\n')
                controls=''.join(f'[[Control]]\nid="pwm{i}-it8696_a0060507-isa-0a40-pwm{i}"\n' for i in '12')
                graphs=t.graphs(name if name in t.base else 'Quiet')
                for graph in graphs:
                    controls+='[[Graph]]\n'+''.join('[[Graph.coord]]\ntemp={temp}\npercent={percent}\n'.format(**point) for point in graph)
                (self.h/(name+'.toml')).write_text(controls)
                for restart in range(2):
                    preset,curves,token=t.config()
                    self.assertEqual((preset,token),(name,'saved'))
                    if preset!='Default':
                        speeds=t.cycle(self.h,self.h,self.h,preset,curves,None,self.marker)
                        self.assertEqual(speeds,[255]*2 if name=='Max' else [t.duty(g,42) for g in graphs])
                        t.restore(self.h,self.marker)
                    self.assertFalse(self.marker.exists())

    def test_worker_cleanup(self):
        # Simulate a failure after verified Max, including a failed notification.
        for failure in [OSError('notification failed'),SystemExit()]:
            with patch.object(t,'runtime',return_value=self.h), patch.object(t,'config',return_value=('Max',[],'id')), patch.object(t,'startup_devices',return_value=(self.h,)*3), patch.object(t,'heartbeat',side_effect=failure), patch.object(t.signal,'signal'), patch.object(sys,'argv',['worker','start']):
                original=Path.read_text
                def fake_read(path,*args,**kwargs):
                    if str(path)=='/sys/class/dmi/id/board_name':return 'X870 EAGLE WIFI7'
                    return original(path,*args,**kwargs)
                with patch.object(Path,'read_text',fake_read),self.assertRaises(type(failure)):t.run()
                self.assertEqual((self.h/'pwm1').read_text(),'255')
                for i in '12':self.assertEqual((self.h/f'pwm{i}_enable').read_text(),'2')
                self.assertFalse((self.h/'luvra-pwm-applied').exists())
                self.assertFalse((self.h/'luvra-pwm-owned').exists())

    def test_watchdog(self):
        import socket,os
        path=str(self.h/'notify')
        with socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM) as receiver:
            receiver.bind(path)
            receiver.settimeout(1)
            with patch.dict(os.environ,NOTIFY_SOCKET=path,WATCHDOG_USEC='15000000'):
                t.heartbeat()
                self.assertEqual(receiver.recv(100),b'WATCHDOG=1')

    def test_partial_restore(self):
        self.apply('Max')
        missing=self.h/'pwm2_enable'
        missing.unlink()
        with patch.object(t.time,'sleep'),self.assertRaises(RuntimeError):t.restore(self.h,self.marker)
        self.assertTrue(self.marker.exists())
        self.assertEqual((self.h/'pwm1_enable').read_text(),'2')
        missing.write_text('0')
        t.restore(self.h,self.marker)
        self.assertEqual(missing.read_text(),'2')
        self.assertFalse(self.marker.exists())

    def test_boot(self):
        d=dict(modes=[dict(name='Direct')],active_mode=0,colors=[1,2])
        p=dict(luma_editor=[dict(target='z0_'+i,effect='Twinkle',color='#123456') for i in '01'])
        self.assertEqual(boot_color(0,d,p),0x563412)
        p['luma_editor'][1]['color']='#888888'
        with self.assertRaises(ValueError):boot_color(0,d,p)

if __name__=='__main__':unittest.main()
