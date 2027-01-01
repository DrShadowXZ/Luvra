import subprocess,runpy,json,pathlib
verify=runpy.run_path(str(pathlib.Path(__file__).with_name('verify-tree.py')))['verify']
for name,url in [('aom','aomedia.googlesource.com/aom'),('libwebp','chromium.googlesource.com/webm/libwebp')]:
 p=next(pathlib.Path('libraries').glob(name+'-*.tar.gz'))
 rev=p.name.split('-')[1][:40]
 raw=subprocess.check_output(['curl','-fsSL','--retry','3','https://'+url+'/+/'+rev+'?format=JSON'])
 o=json.loads(raw[4:])
 tree=verify(p,0)[1]['']
 print(name,o['tree'],tree,flush=True)
 assert o['commit']==rev and o['tree']==tree
