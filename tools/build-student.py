"""Build one self-contained vault without inspecting the owner's vault or saved plugin data."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root=Path(__file__).resolve().parents[1]
vault=root/'学员工作台'
base='侯子猎人图文工作台'
plugin='.obsidian/plugins/hzlr-student-board/'
files={}
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('out',nargs='?',type=Path,default=root/'output')
parser.add_argument('--plugin-only',action='store_true',help='Package only the four plugin files for an in-place update.')
args=parser.parse_args()

def read(src):
    if src.resolve()!=src or not src.is_file() or not src.is_relative_to(root):
        raise ValueError(src)
    return src.read_bytes()

def add(name, data):
    if name in files or name.startswith('/') or '..' in name.split('/'):
        raise ValueError(name)
    if isinstance(data, str):
        data=data.encode('utf8')
    if not data:
        raise ValueError(name)
    files[name]=data

def config(name,value):
    add('.obsidian/'+name+'.json',json.dumps(value,ensure_ascii=False,indent=2)+'\n')

def rewrite(src):
    return read(src).decode('utf8').replace('学员工作台/00-开始使用.md','00-开始使用.md').replace('学员工作台/图文稿件/','图文稿件/').replace('「学员工作台」库','「侯子猎人图文工作台」库')

for item in ['main.js','styles.css','manifest.json','offline.cjs']:
    add(plugin+item,read(vault/plugin/item))
manifest=json.loads(files[plugin+'manifest.json'])
version=manifest['version']
if manifest['id']!='hzlr-student-board' or not re.fullmatch(r'\d+\.\d+\.\d+',version):
    raise ValueError('检查插件 ID 和版本号')
config('community-plugins',[manifest['id']])
config('app',{'promptDelete':True,'defaultViewMode':'preview'})
# No device registry or trust flag. The help note remains available in restricted mode.
leaf={'id':'3c70a284eb54c83d','type':'leaf','state':{'type':'markdown','state':{'file':'00-开始使用.md','mode':'preview','source':False},'title':'00-开始使用','icon':'lucide-file'}}
# Start with the gallery wide, but keep standard sidebar tools within reach.
sidebar={'id':'670c1dc1b585cdaa','type':'split','direction':'horizontal','width':260,'collapsed':True,
         'children':[{'id':'533e7817280d6ad3','type':'tabs','children':[
             {'id':f'3370cda0fb0737a{i}','type':'leaf','state':{'type':kind,'state':{}}}
             for i,kind in enumerate(['file-explorer','search','bookmarks'])]}]}
config('workspace',{'left':sidebar,'main':{'id':'f5123dccb48f5634','type':'split','direction':'vertical','children':[{'id':'3a047c538711aa6e','type':'tabs','children':[leaf]}]},'active':leaf['id'],'lastOpenFiles':[]})
add('00-双击开始.html',read(vault/'00-双击开始.html'))
add('00-开始使用.md',rewrite(vault/'00-开始使用.md'))
add('入门示例/侯子猎人.png',read(vault/'入门示例/侯子猎人.png'))
# Only the explicit, reviewed demo list is eligible. Never scan a live vault for images.
source=files[plugin+'main.js'].decode('utf8')
_,data=source.split('const SHOWCASE_DATA=')
showcase,end=json.JSONDecoder().raw_decode(data)
if not showcase or not data[end:].startswith(';'):
    raise ValueError('检查 SHOWCASE_DATA')
for series,kind,title,description,count in showcase:
    if not re.fullmatch(r'[TS]?\d{3,}',series) or kind not in ('普通笔记','模板笔记','商单') or not 1<=count<=9:
        raise ValueError(series)
    for i in range(1,count+1):
        rel=f'入门示例/{series}-{i}.jpg'
        add(rel,read(vault/rel))
for name in ['tools/layout.html','examples/note.json','examples/images/pair.png','examples/images/trio.png','examples/images/mask.png']:
    add(name,read(root/name))
extras={'hzlr-ecom-photo-style-transfer':['styles.md'],'hzlr-xhs-template-note':[],
        'hzlr-xhs-publish':['scripts/prepare.py'],'hzlr-image-to-psd':['package.json','package-lock.json','scripts/compose_layers.cjs']}
for folder, items in extras.items():
    for name in ['SKILL.md','agents/openai.yaml',*items]:
        key=f'.agents/skills/{folder}/{name}'
        add(key,rewrite(root/key) if name.endswith('.md') else read(root/key))
guide,_=rewrite(root/'AGENTS.md').split('## 版本维护（仅开发者）')
add('AGENTS.md',(guide.rstrip()+'\n').replace('## 新手开始','本整合包直接打开根目录。用户已看到「小橘猫实战案例」就可继续，演示图片只供浏览。不要把演示图当作个人创作、正式稿或发布素材。\n\n## 新手开始'))
doc=rewrite(root/'README.md')
add('README.md',f"""# 侯子猎人 · 图文工作台 {version}

![侯子猎人卡通老师|132](入门示例/侯子猎人.png)

先双击 **00-双击开始.html**。在 Obsidian 选择「打开本地仓库」。请选择包含本页的文件夹，直接用这个文件夹打开 Codex 或 WorkBuddy 即可。请保留隐藏的 .obsidian 和 .agents 目录。

[开始使用](00-开始使用.md)　·　[拼版工具](tools/layout.html)　·　[安装 Obsidian](https://obsidian.md/download)

「小橘猫实战案例」仅提供学习预览，请使用自己的素材创作。练习稿 P001 只练传图。正式发布前请自行核对。工作台本身不含 AI 模型、平台账号、付费服务或 Obsidian 软件。

"""+doc[doc.index('## 想做什么，就打开对应模块'):])
for name,data in files.items():
    if name.endswith(('.png','.jpg')):continue
    text=data.decode('utf8')
    for forbidden in ['/Users/','C:\\Users\\','/home/agent/','侯子猎人内容工作台','小橘猫图文工作台','图文转绘本机配置','学员工作台/图文稿件/','学员工作台/00-开始使用.md','xjm-draft-tools','xsec_token=']:
        if forbidden in text:raise ValueError((name,forbidden))
args.out.mkdir(parents=True,exist_ok=True)
if args.plugin_only:
    # Unpack separately and copy these files into the existing plugin folder. Never replace the folder.
    files={name:files[plugin+name] for name in ['main.js','styles.css','manifest.json','offline.cjs']}
    base=manifest['id']
    dest=args.out/f'侯子猎人图文工作台-仅插件更新-v{version}.zip'
else:
    dest=args.out/f'侯子猎人图文工作台-学员版-v{version}.zip'
with ZipFile(dest,'x') as z:
    for name,data in sorted(files.items()):
        entry=ZipInfo(base+'/'+name,(2026,12,29,0,0,0))
        entry.external_attr=0o100644<<16
        z.writestr(entry,data,compress_type=ZIP_DEFLATED)
with ZipFile(dest) as z:
    assert z.testzip() is None and len(z.namelist())==len(files)
    for name,data in files.items():assert z.read(base+'/'+name)==data
print(dest,len(files),dest.stat().st_size,hashlib.sha256(dest.read_bytes()).hexdigest())
