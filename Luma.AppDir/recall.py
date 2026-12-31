"""Translate native profiles and saved software effects into editor values."""
def unpack(value,order='RGB'):
    channels=dict(zip(order,[(value>>j)&255 for j in (0,8,16)]))
    return '#'+''.join('%02x'%channels[k] for k in 'RGB')

def native(d,obj,colors,order='RGB'):
    idx=obj.get('active_mode',-1)
    if not 0<=idx<len(obj['modes']):return {}
    m=obj['modes'][idx]
    def percent(key,default):
        span=m.get(key+'_max',0)-m.get(key+'_min',0)
        if not span:return default
        return round(100*(m.get(key,0)-m.get(key+'_min',0))/span)
    per_led=m['flags']&32
    values=colors if per_led else m.get('colors') or colors
    return dict(effect=m['name'],brightness=percent('brightness',100),speed=percent('speed',50),
                direction=m.get('direction',0),random=m.get('color_mode')==3,led=0,
                color=unpack(values[0] if values else 0,order if per_led else 'RGB'),
                second=unpack(values[1] if len(values)>1 and not per_led else 0))

def editor(p,targets,orders):
    values={}
    devices=p['controllers']
    for i,d in enumerate(devices):
        values[str(i)]=native(d,d,d['colors'])
        offset=0
        for j,z in enumerate(d['zones']):
            key=f'z{i}_{j}'
            end=offset+z['leds_count']
            obj=z if z.get('active_mode',-1)>=0 and z.get('modes') else d
            values[key]=native(d,obj,d['colors'][offset:end],orders.get(key,'RGB'))
            offset=end
    exact={a['target'] for a in p.get('luma_editor',[])}
    for action in [*p.get('luma_motion',[]),*p.get('luma_editor',[])]:
        t=action['target']
        for key,_,g in targets:
            if key!=t and (t in exact or t.startswith('z') or key in ('all','ram') or
                           not set(g['ids']).issubset(next((x['ids'] for k,_,x in targets if k==t),[]))):continue
            a={k:action[k] for k in ('pattern','effect','color','second','led','direction','random','brightness','speed') if k in action}
            if key!=t and a.get('led') and key.startswith('z'):continue
            if not any(m['name']==a['effect'] for m in g['modes']):
                if key!=t:continue
            values[key]=a
    mixed=dict(effect='',mixed=True)
    for key,_,g in reversed(targets):
        if key in exact or key.startswith('z'):continue
        parts=([str(i) for i in g['ids']] if key in ('ram','all') else
               [k for k,_,x in targets if k.startswith('z'+key+'_')])
        if not parts:continue
        first=values.get(parts[0],{})
        if any(values.get(k)!=first for k in parts):
            values[key]=mixed
        elif key in ('all','ram') and not values.get(key):
            values[key]=first if any(m['name']==first.get('effect') for m in g['modes']) else mixed
    return values
