"""Exercise both packages in disposable folders. Needs Node development dependencies."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
plugin = Path('.obsidian/plugins/hzlr-student-board')
payload = {'main.js', 'styles.css', 'manifest.json', 'offline.cjs'}

def run(*cmd, **env):
    subprocess.run(cmd, cwd=root, check=True, env={**os.environ, **env})

with TemporaryDirectory(prefix='hzlr-test-') as folder:
    tmp = Path(folder)
    for options in [[], ['--plugin-only'], ['--upgrade']]:
        run(sys.executable, '-B', 'tools/build-student.py', tmp, *options)
    vault = tmp / '侯子猎人图文工作台'
    with ZipFile(next(tmp.glob('*学员版*.zip'))) as z:
        assert all(s.startswith(vault.name + '/') and '..' not in Path(s).parts for s in z.namelist())
        z.extractall(tmp)
    assert not (vault / '学员工作台').exists()
    assert {f.name for f in (vault/plugin).iterdir()} == payload
    assert json.loads((vault/'.obsidian/community-plugins.json').read_text('utf8')) == [plugin.name]
    assert json.loads((vault/'.obsidian/workspace.json').read_text('utf8'))['left']['collapsed']
    assert '信任仓库作者并启用插件' in (vault/'00-双击开始.html').read_text('utf8')
    assert len(list((vault/'.agents/skills').glob('*/SKILL.md'))) == 4
    assert (vault/'入门示例/侯子猎人.png').is_file()
    assert len(list((vault/'入门示例').glob('*.jpg'))) == 12
    assert '仅开发者' not in (vault/'AGENTS.md').read_text('utf8')
    for f in vault.rglob('*'):
        assert f.name not in {'data.json','图文稿件','.git','node_modules','work','小红书发布稿.md','素材来源与提示词.md'}
        if f.suffix == '.md':
            for link in re.findall(r'\]\(([^)\s]+)\)', f.read_text('utf8')):
                rel = link.partition('#')[0]
                if rel and not rel.startswith(('https://','http://')):
                    dest = (f.parent/rel).resolve()
                    assert dest.is_relative_to(vault.resolve()) and dest.exists(), (f, link)
    # Simulate an old user's saved notes, attachments and preferences.
    old = tmp/'old'
    keep = ['图文稿件/001/稿件.md','图文稿件/001/images/1.jpg',plugin/'data.json',
            '.obsidian/workspace.json','.obsidian/community-plugins.json','work/personal.txt']
    for f in keep:
        (old/f).parent.mkdir(exist_ok=True,parents=True)
        (old/f).write_bytes(b'keep')
    for f in payload:
        (old/plugin/f).write_bytes(b'old')
    with ZipFile(next(tmp.glob('*仅插件更新*.zip'))) as z:
        assert sorted(z.namelist()) == sorted(plugin.name+'/'+f for f in payload)
        z.extractall(old/plugin.parent)
    assert all((old/f).read_bytes() == b'keep' for f in keep)
    assert all((old/plugin/f).read_bytes() == (vault/plugin/f).read_bytes() for f in payload)
    print('Upgrade OK: four files updated, notes, images and settings unchanged',flush=True)
    with ZipFile(next(tmp.glob('*自动入库更新包*.zip'))) as z:
        plan=json.loads(z.read('工作台更新/文件清单.json'))
        paths={f['target'] for f in plan['files']}
        wanted={str(plugin/p) for p in payload}|{'AGENTS.md','README.md','00-双击开始.html','00-开始使用.md'}
        wanted|={'.agents/skills/'+key+'/'+rel for key in ['hzlr-ecom-photo-style-transfer','hzlr-xhs-template-note','hzlr-xhs-publish']
                 for rel in ['SKILL.md','agents/openai.yaml']}
        assert len(plan['files'])==len(paths) and paths==wanted
        assert plan['files'][-1]['target']==str(plugin/'manifest.json')
        for item in plan['files']:
            data=z.read('工作台更新/'+item['source'])
            assert hashlib.sha256(data).hexdigest()==item['sha256']
            assert (vault/item['target']).read_bytes()==data
            target=old/item['target']
            target.parent.mkdir(exist_ok=True,parents=True)
            target.write_bytes(data)
        assert all((old/f).read_bytes()==b'keep' for f in keep)
        assert plan['version']==json.loads((old/plugin/'manifest.json').read_text())['version']
        assert all('导入成稿' not in (vault/f).read_text('utf8') for f in paths if f.endswith(('.html','.md','.js')))
    print('Update OK: all 14 targets checked and personal files retained',flush=True)
    for test in ('launcher','workflow'):
        run('node','tests/'+test+'.cjs', HZ_TEST_VAULT=str(vault))

    run(sys.executable,'-B','tools/build-setup.py','--source',str(next(tmp.glob('*学员版*.zip'))),'--out',str(tmp),'--permission-page')
    for page in (vault/'00-双击开始.html',tmp/'侯子猎人-WorkBuddy读写检查.html'):
        run('node','tests/workbuddy.cjs',str(page))
