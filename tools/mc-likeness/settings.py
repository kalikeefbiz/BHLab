"""settings.py <character.json> <all|prep>: prints shell exports for build.sh / prep.sh.
Path values may use $HOOD_HERO_LAB (your Hood-Hero-Lab checkout) and may be relative to the BHLab repo root."""
import json,os,sys,shlex
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
os.environ.setdefault('HOOD_HERO_LAB',os.path.join(os.path.dirname(ROOT),'Hood-Hero-Lab'))
PATHS={'BASE','HEAD_BLEND','PREP_SRC_BLEND','SRC'}
d=json.load(open(sys.argv[1])); mode=sys.argv[2]
def val(k,v):
  if k in PATHS:
    v=os.path.expandvars(str(v))
    if not os.path.isabs(v): v=os.path.join(ROOT,v)
  return json.dumps(v) if isinstance(v,dict) else str(v)
out={}
for k,v in d.items():
  if k.startswith('_') or k in ('name','WARDROBE'): continue
  if mode=='prep':
    if k.startswith('PREP_'): out[k[5:]]=val(k,v)
  else: out[k]=val(k,v)
if mode=='prep':
  out['SRC_BLEND']=val('PREP_SRC_BLEND',d['PREP_SRC_BLEND'])
  out['BASE']=val('BASE',d['BASE']); out['OUT_BLEND']=val('HEAD_BLEND',d['HEAD_BLEND']); out['OUT_OBJECT']=d['HEAD_OBJECT']
for k,v in out.items(): print(f'export {k}={shlex.quote(v)}')
