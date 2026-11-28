import json,sys,time,urllib.parse,urllib.request
UA={'User-Agent':'image-research/1.0'}
def api(**p):
    p.update(format='json',action='query')
    u='https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(p)
    for i in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40))
        except Exception as e: err=e; time.sleep(8*(i+1))
    print(err); return {}
for q in sys.argv[1:]:
    print('##',q)
    r=api(generator='search',gsrsearch=q+' filetype:bitmap',gsrnamespace=6,gsrlimit=12,prop='imageinfo',iiprop='size|extmetadata',iiextmetadatafilter='LicenseShortName')
    for p in sorted(r.get('query',{}).get('pages',{}).values(),key=lambda p:p['index']):
        i=p['imageinfo'][0]; print(' ',p['title'][5:],i['width'],i['height'],i.get('extmetadata',{}).get('LicenseShortName',{}).get('value'))
    time.sleep(2.5)
