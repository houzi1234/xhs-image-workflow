"""Build an offline companion from a reviewed portable student ZIP, never a live vault."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
VAULT = '侯子猎人图文工作台/'
PLUGIN = '.obsidian/plugins/hzlr-student-board/'
MODULES = [
    ('hzlr-ecom-photo-style-transfer', '图文AI二创', 'Photo stylization', 'styles.md'),
    ('hzlr-xhs-template-note', '笔记模板', 'Note templates', ''),
    ('hzlr-image-to-psd', '图片分层', 'Layered images', 'scripts/compose_layers.cjs'),
    ('hzlr-xhs-publish', '小红书图文发布准备', 'Post preparation', 'scripts/prepare.py')
]


def archive(files):
    data = io.BytesIO()
    with ZipFile(data, 'w') as z:
        for name, raw in files.items():
            info = ZipInfo(name, (2026, 12, 29, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, raw, compress_type=ZIP_DEFLATED)
    return data.getvalue()


def entry(skill, label, en, version):
    # Distinct IDs prevent collisions when the client also discovers .agents/skills.
    key = skill.replace('hzlr-', 'hzlr-student-', 1)
    source = '.agents/skills/' + skill + '/SKILL.md'
    meta = dict(name=key, display_name=label+'（学员工作台入口）',
                display_name_en='Student workspace - '+en,
                description='仅在侯子猎人图文工作台中，按学员要求使用本项目的'+label+'。先读取工作目录中的原件。',
                description_zh='从当前学员工作台读取'+label+'的规则。',
                description_en='Use '+en+' instructions from the current student workspace only.',
                version=version, author='侯子猎人')
    header = ''.join(k+': '+(v if k == 'name' else json.dumps(v, ensure_ascii=False))+'\n' for k,v in meta.items())
    text = f"""---
{header}---

# {label}

仅用于学员明确选择的「侯子猎人图文工作台」。从用户选定的本地工作目录定位文件。
先确认该目录同时有 00-开始使用.md、AGENTS.md 和 {source}。
缺失、没有读取权限或目录不符时，停止并提示选择原工作台，勿在其他位置搜索、下载或新建工作台。
先读根目录 AGENTS.md 和本次任务需要的说明，再按 {source} 的当前内容执行。
技能内相对引用以该文件所在目录为准，项目命令以工作台根目录为准。只用工作台自带的脚本。
仅检查时不写入、不执行脚本。操作限本人指定的素材和任务，保留旧稿和设置。
不代替用户授权、确认权利、登录、投稿或同步。P001 仅预览并退出。发布由本人确认。
无法调用本地工具或生图时，明确告知缺少的能力，不能声称已完成。
"""
    return archive({key+'/SKILL.md':text})


def render_guide(read,ver,companion=False):
    files = {}
    checks = {}
    for i, (key, label, en, extra) in enumerate(MODULES,1):
        folder = '.agents/skills/'+key+'/'
        if '\nname: '+key+'\n' not in read(folder+'SKILL.md').decode():
            raise ValueError(key)
        checks[label] = [folder+'SKILL.md']+([folder+extra] if extra else [])
        files[f'{i:02}-{label}.zip'] = entry(key,label,en,ver)
    checks['图片分层'] += ['.agents/skills/hzlr-image-to-psd/'+p for p in ('package.json','package-lock.json')]
    checks['首页插件'] = [PLUGIN+p for p in ('main.js','manifest.json','offline.cjs','styles.css')]
    checks['使用说明'] = ['AGENTS.md','00-开始使用.md','tools/layout.html']
    checks['练习素材'] = ['examples/note.json']+['examples/'+p for p in json.loads(read('examples/note.json'))['images']]
    for paths in checks.values():
        for path in paths:
            if '..' in path.split('/') or not re.fullmatch(r'[\w./-]+',path):
                raise ValueError(path)
            read(path)

    html=(ROOT/'学员工作台/00-双击开始.html').read_text(encoding='utf8')
    title=json.loads(read('examples/note.json'))['title']
    if not title or not re.fullmatch(r'[\w ，。、！？·-]+',title):
        raise ValueError('无效示例标题')
    html,n=re.subn(r'/\*SAMPLE_TITLE\*/"[^"]*"',lambda _:json.dumps(title,ensure_ascii=False),html)
    if n!=1:
        raise ValueError('缺少示例标题位置')
    encoded={name:base64.b64encode(data).decode() for name,data in files.items()}
    for marker,value in [('/*CHECKS*/{}',checks),('/*WORKBUDDY*/{}',encoded)]:
        if html.count(marker)!=1:
            raise ValueError(marker)
        html=html.replace(marker,json.dumps(value,ensure_ascii=False))
    html=html.replace('/*LEGACY*/false','true' if ver.startswith('0.6.') else 'false')
    html=html.replace('/*AUTO_DRAFT*/true','true' if tuple(map(int,ver.split('.'))) >= (0,8,0) else 'false')
    if companion:
        # Keep both approved original-vs-stylized covers available offline.
        images=['data:image/jpeg;base64,'+base64.b64encode(read('入门示例/'+key+'-1.jpg')).decode() for key in ('137','139')]
        html=re.sub(r'/\*THUMBNAILS\*/\[[^\]]*\]',lambda _:json.dumps(images),html,count=1)
        portrait = base64.b64encode(read('入门示例/侯子猎人.png')).decode()
        html=html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-companion>').replace('src="入门示例/侯子猎人.png"','src="data:image/png;base64,'+portrait+'"')
    return html,files


def build(source,out,permission_page=False):
    with ZipFile(source) as z:
        def read(path):
            data = z.read(VAULT+path)
            if not data:
                raise ValueError(path)
            return data
        plugin = json.loads(read(PLUGIN+'manifest.json'))
        ver = plugin['version']
        if plugin['id'] != 'hzlr-student-board' or not re.fullmatch(r'\d+\.\d+\.\d+',ver):
            raise ValueError('插件版本或 ID 异常')
        prefix = '侯子猎人安装助手/'
        html,entries=render_guide(read,ver,True)
    if permission_page:
        out.mkdir(parents=True,exist_ok=True)
        dest=out/'侯子猎人-WorkBuddy读写检查.html'
        data=html.replace('data-companion>', 'data-companion data-wb-start>').encode('utf8')
        with dest.open('xb') as stream:
            stream.write(data)
        print(dest,len(data),hashlib.sha256(data).hexdigest())
        return
    files={prefix+'WorkBuddy可选入口/'+name:data for name,data in entries.items()}
    data = archive({prefix+'01-双击安装指南.html':html,**files})
    dest = out/f'侯子猎人-做图入库与发布向导-适用v{ver}.zip'
    out.mkdir(parents=True,exist_ok=True)
    with dest.open('xb') as stream:
        stream.write(data)
    print(dest, len(data), hashlib.sha256(data).hexdigest())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=ROOT/'downloads/hzlr-student.zip')
    parser.add_argument('--out', type=Path, default=ROOT/'output')
    parser.add_argument('--permission-page',action='store_true',help='Single offline page opening at the WorkBuddy permission check')
    args = parser.parse_args()
    build(args.source,args.out,args.permission_page)
