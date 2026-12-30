// Run against the extracted offline guide and a pristine portable vault, never the user's vault.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const [guide,vault]=process.argv.slice(2);
const html=fs.readFileSync(guide,'utf8');
assert(!html.includes('@@'));
const {window:w}=new JSDOM(html,{runScripts:'outside-only',url:'file:///demo/guide.html'});
w.scrollTo=()=>{};
w.eval(w.document.querySelector('script').textContent);
const el=id=>w.document.getElementById(id), click=sel=>w.document.querySelector(sel).click();
const seen=new Set();
function folder(dir) {
  return {
    getDirectoryHandle:async name=>folder(path.join(dir,name)),
    getFileHandle:async name=>({getFile:async()=>{
      const file=path.join(dir,name), rel=path.relative(vault,file);
      assert(!rel.startsWith('..') && !rel.includes('data.json') && !rel.includes('图文稿件'));
      seen.add(rel);
      if(!fs.existsSync(file))throw new w.DOMException('','NotFoundError');
      return {size:fs.statSync(file).size};
    }})
  };
}
(async()=>{
  assert(Buffer.from(w.document.querySelector('img').src.split(',')[1],'base64')
    .equals(fs.readFileSync(path.join(vault,'入门示例','侯子猎人.png'))));
  const next=()=>el('next').onclick(),verify=()=>el('check').onclick();
  assert.match(el('heading').textContent,/哪种画/);
  assert(el('back').hidden);
  const art=w.document.querySelectorAll('.tile img');
  assert.equal(art.length,2);
  for(const [i,id] of ['137','139'].entries()){
    assert(Buffer.from(art[i].src.split(',')[1],'base64').equals(fs.readFileSync(path.join(vault,'入门示例',id+'-1.jpg'))));
  }
  await next();await next();assert.match(el('heading').textContent,/WorkBuddy/);

  await verify();assert.match(el('result').textContent,/Chrome/);
  w.showDirectoryPicker=async o=>{assert.equal(o.mode,'read');return folder(vault)};
  await verify();assert.match(el('result').textContent,/已找到四个/);
  const expectedFiles=[...seen];assert.equal(expectedFiles.filter(p=>p.endsWith('SKILL.md')).length,4);
  w.showDirectoryPicker=async()=>folder(path.join(vault,'examples'));
  await verify();assert.match(el('result').textContent,/请选择/);
  w.showDirectoryPicker=async()=>{throw new w.DOMException('','AbortError')};
  await verify();assert.match(el('result').textContent,/取消/);
  w.showDirectoryPicker=async()=>({getDirectoryHandle:async()=>{throw Error('blocked')},getFileHandle:async()=>{throw Error('blocked')}});
  await verify();assert.match(el('result').textContent,/无法读取/);
  const partial=folder(vault),getDir=partial.getDirectoryHandle;
  partial.getDirectoryHandle=async name=>{if(name==='.agents')throw new w.DOMException('','NotFoundError');return getDir(name)};
  w.showDirectoryPicker=async()=>partial;await verify();
  assert.match(el('result').textContent,/prepare.py/);
  assert(el('fallback').hidden);
  const imports=w.document.querySelectorAll('a[download]');
  assert.equal(imports.length,4);
  for(const a of imports){
    const zip=fs.readFileSync(path.join(path.dirname(guide),'WorkBuddy可选入口',a.download));
    assert(zip.equals(Buffer.from(a.href.split(',')[1],'base64')));
  }
  el('back').click();click('[data-kind="client"]:last-child');
  await next();assert.match(el('heading').textContent,/Codex/);
  await el('panel').onclick({target:el('inspect')});assert(el('fallback').open);
  assert(expectedFiles.every(p=>el('where').value.includes(p)));
  assert(!el('where').value.includes('/demo/'));
  let copied;
  w.navigator.clipboard={writeText:async t=>{copied=t}};
  await next();assert.match(copied,/hzlr-ecom-photo-style-transfer/);
  el('navPublish').click();click('[data-to="prepStart"]');
  await next();assert(copied.includes('examples/note.json'));assert(el('real').value.includes('001/note.json'));
  el('navPublish').click(); click('[data-to="cable"]'); await next();
  await next();assert.match(el('heading').textContent,/安卓/);
  await next();await next();click('[data-to="adb"]');
  click('[data-kind="os"]:first-child');await next();assert.match(el('panel').textContent,/adb.exe/);
  el('back').click();click('[data-kind="os"]:last-child');await next();assert.match(el('panel').textContent,/Library/);
  await next();assert.match(el('panel').textContent,/platform-tools/);await next();await next();
  assert.match(el('heading').textContent,/USB/);await next();assert.match(el('panel').textContent,/机型/);
  el('skip').click();assert.match(el('heading').textContent,/待发布/);
  await next();await next();assert.match(el('heading').textContent,/导出/);
  el('navPublish').click();click('[data-to="practiceStart"]');await next();
  assert.match(el('panel').textContent,/不要发布/);
  w.close();console.log('Companion OK: before/after previews, file checks, WorkBuddy, Codex, clipboard, USB, export and preview');
})().catch(e=>{console.error(e);process.exitCode=1;w.close()});
