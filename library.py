"""Local case indexes. Paths and structured suggestions stay outside the extension."""
import base64, csv, hashlib, io, json, os, re, subprocess, tempfile
from pathlib import Path

BASE = Path.home()/'Library/Application Support/ImmiDraft/folders'
EXT = {'txt','csv','tsv','json','docx','pdf','jpg','jpeg','png','heic','webp','tif','tiff'}

def index_path(trn):
    if not re.fullmatch('[A-Z0-9]{4,40}',trn): raise ValueError('reference')
    return BASE/(hashlib.sha256(trn.encode()).hexdigest()+'.json')

def read_file(p,extract):
    ext=p.suffix[1:].lower()
    if ext not in EXT: raise ValueError('unsupported')
    if p.stat().st_size>32*1024*1024:raise ValueError('size')
    data=p.read_bytes()
    msg=dict(ext=ext,data=base64.b64encode(data).decode())
    return extract(msg,True),msg,hashlib.sha256(data).hexdigest()

def structured(text,ext):
    if ext=='json':
        data=json.loads(text)
        if isinstance(data,dict):
            return [(k,v) for k,v in data.items() if isinstance(v,str)]
        return []
    if ext in ('csv','tsv'):
        rows=list(csv.reader(io.StringIO(text),delimiter=',' if ext=='csv' else '\t'))
        return [tuple(row) for row in rows if len(row)==2]
    return re.findall(r'^([^\n:：\t]{2,120})[:：\t][ \t]*([^\n]{1,300})$',text,re.M)

def scan(root,trn,extract,progress=lambda *_:None):
    target=index_path(trn)
    root=root.resolve(strict=True)
    if not root.is_dir():raise ValueError('folder')
    items=[]
    def fail(e):items.append(dict(name=Path(e.filename).name,error='无法访问'))
    for folder,dirs,files in os.walk(root,onerror=fail):
        dirs[:]=[d for d in dirs if not d.startswith('.') and not (Path(folder)/d).is_symlink()]
        for name in sorted(files):
            if name.startswith(('.','~$')):continue
            p=Path(folder)/name
            item=dict(name=str(p.relative_to(root)))
            items.append(item)
            progress(len(items))
            try:
                if p.is_symlink() or not p.is_file() or root not in p.resolve().parents:raise ValueError('link')
                text,msg,digest=read_file(p,extract)
                ext=msg['ext']
                item.update(size=len(text),digest=digest)
                pairs=structured(text,ext)
                if len(pairs)<=100 and (ext in ('txt','csv','tsv','json','docx') or len(text)<=12000):
                    item['pairs']=[(k.strip(),v.strip()) for k,v in pairs if k.strip() and v.strip()]
                if ext in ('csv','tsv','txt') and re.search(r'family|家庭',name,re.I) and len(text)<=40000:
                    item['family']=text
                if re.search(r'passport|护照',name,re.I):
                    item['kind']='passport'
                elif re.search(r'licen[cs]e|驾照',name,re.I):
                    item['kind']='licence'
            except Exception as e:
                item['error']={'unsupported':'格式不支持','size':'文件过大','link':'跳过链接','length':'空白或超限'}.get(str(e),'读取失败')
    data=dict(folder=str(root),items=items)
    if target.exists():
        previous=json.loads(target.read_text())
        if previous.get('folder')==str(root):
            valid={(i['name'],i.get('digest')) for i in items if 'error' not in i}
            data['roles']={k:v for k,v in previous.get('roles',{}).items() if (v['file'],v['digest']) in valid}
    target.parent.mkdir(exist_ok=True,parents=True,mode=0o700)
    with tempfile.NamedTemporaryFile(mode='w',dir=target.parent,delete=False) as f:
        json.dump(data,f,ensure_ascii=False)
    os.replace(f.name,target)
    return summary(data)

def summary(data):
    return dict(folder=Path(data['folder']).name,items=[{k:v for k,v in i.items() if k in ('name','size','error','kind')} for i in data['items']])

def handle(m,extract,root,progress):
    path=index_path(m['trn'])
    op=m['op']
    if op=='choose':
        folder=subprocess.run([str(root/'.ocr'),'--folder'],capture_output=True,check=True,timeout=300).stdout.decode().rstrip('\n')
        if not folder:return {'cancelled':True}
        return scan(Path(folder),m['trn'],extract,progress)
    if op=='forget':
        path.unlink(missing_ok=True)
        return {}
    if not path.exists():return {}
    data=json.loads(path.read_text())
    if op=='library':return dict(summary(data),roles=data.get('roles',{}))
    if op=='roles':
        roles={}
        names={}
        for key,value in m['roles'].items():
            if key not in ('passport','sponsor_passport','sponsor_licence'):raise ValueError('role')
            item=data['items'][value['index']]
            name=value['name'].strip().upper()
            if 'error' in item or not re.fullmatch(r"[A-Z '-]+, [A-Z '-]+",name):raise ValueError('name')
            role='primary' if key=='passport' else 'sponsor'
            if names.setdefault(role,name)!=name:raise ValueError('name')
            roles[key]=dict(file=item['name'],digest=item['digest'],name=name)
        if len({v['file'] for v in roles.values()})!=len(roles):raise ValueError('duplicate')
        data['roles']=roles
        with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as f:
            json.dump(data,f,ensure_ascii=False)
        os.replace(f.name,path)
        return {'saved':True}
    if op=='suggest':
        keys=set(m['keys'])
        pairs=[]; family=[]
        for i,f in enumerate(data['items']):
            if 'error' in f:continue
            if f.get('family'):family.append(f['family'])
            for k,v in f.get('pairs',[]):
                if k.lower() in keys:pairs.append([k,v,i])
        return dict(pairs=pairs,family=family)
    if op=='document':
        item=data['items'][m['index']]
        folder=Path(data['folder'])
        p=(folder/item['name']).resolve(strict=True)
        if folder not in p.parents:raise ValueError('path')
        text,msg,digest=read_file(p,extract)
        if digest!=item['digest']:raise ValueError('changed')
        if item.get('kind') or any(x['file']==item['name'] for x in data.get('roles',{}).values()):raise ValueError('identity document')
        if len(text)>90000:raise ValueError('length')
        return text
    raise ValueError('operation')
