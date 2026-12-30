'use strict';
// Simulate the shipped page without touching the host clipboard or opening an application.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(process.env.HZ_TEST_VAULT,'00-双击开始.html'),'utf8');
function setup(url,loaded=true,state){
  const {window:w}=new JSDOM(html,{url:url+'/00-双击开始.html',runScripts:'outside-only'});
  w.scrollTo=()=>{};
  if(state)Object.defineProperty(w,'localStorage',{value:{getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)}});
  const el=id=>w.document.getElementById(id);
  Object.defineProperties(el('teacher'),{complete:{value:true},naturalWidth:{value:loaded?640:0}});
  const code=w.document.querySelector('script').textContent;
  assert.ok(code.includes("location.href='obsidian://choose-vault'"));
  w.eval(code.replace("location.href=appURL","window.requested=appURL").replace("location.href='obsidian://choose-vault'","window.requested='obsidian://choose-vault'"));
  return {w,el};
}
(async()=>{
  for(const [url,expected,win] of [
    ['file:///Users/Test/My%20Notes/侯子猎人%20%23%25','/Users/Test/My Notes/侯子猎人 #%',false],
    ['file:///D:/课件%20(1)/侯子猎人图文工作台','D:\\课件 (1)\\侯子猎人图文工作台',true],
    ['file://server/共享/工作台','\\\\server\\共享\\工作台',true]
  ]){
    const {w,el}=setup(url);
    const next=()=>el('next').onclick();
    const heading=re=>assert.match(el('heading').textContent,re);
    assert(!el('next').disabled);assert(el('back').hidden);
    assert.equal(w.document.querySelectorAll('nav button:not(#pause)').length,2);
    let copied;
    w.document.execCommand=cmd=>{assert.equal(cmd,'copy');copied=w.document.activeElement.value;return true};
    await next();assert.equal(copied,expected);
    assert.equal(w.requested,'obsidian://choose-vault');
    assert(!el('fallback').open);assert.equal(el('where').value,expected);
    heading(/打开本地仓库/);assert.match(el('panel').textContent,/创建/);
    await next();assert(el('panel').textContent.includes(win?'Ctrl + L':'⌘ ⇧ G'));
    assert.equal(el('path').value,expected);
    await next();assert.match(el('panel').textContent,/信任仓库作者并启用插件/);
    await next();heading(/首页/);
    await next();heading(/哪种画/);
    assert.equal(w.document.querySelectorAll('.tile img').length,2);
    w.document.querySelector('[data-style="1"]').click();
    await next();heading(/哪个助手/);
    await next();assert.equal(copied,expected);
    assert.equal(w.document.querySelectorAll('a[download]').length,4);
    await next();heading(/先做一张/);
    assert.match(copied,/自动检查读写/);assert.match(copied,/水彩/);assert.match(copied,/回复「喜欢」/);
    assert.match(copied,/存为草稿.txt/);assert.match(copied,/rights_confirmed 为 false/);
    const first=copied;
    await next();heading(/回首页/);assert.equal(first,copied);assert(!el('wbFile'));
    assert(!el('panel').textContent.includes('导入'));
    await next();heading(/存好了/);el('skip').click();heading(/下次从这里继续/);
    assert.equal(new URL(el('again').href).searchParams.get('path'),expected+(win?'\\':'/'));
    assert.equal(w.requested,el('again').href);
    w.close();
  }
  for(const [url,loaded] of [['https://example.invalid',true],['file:///D:/临时',false],['file:///X:/a%0Ab',true]]){
    const {w,el}=setup(url,loaded);
    assert(el('next').disabled);assert.match(el('result').textContent,/解压/);w.close();
  }
  {
    const {w,el}=setup('file:///D:/class');let copied;
    const next=()=>el('next').onclick(),heading=re=>assert.match(el('heading').textContent,re);
    w.document.execCommand=()=>{copied=w.document.activeElement.value;return true};
    w.document.querySelector('[data-to=wbStart]').click();await new Promise(r=>setImmediate(r));

    await next();heading(/权限/);assert.match(el('panel').textContent,/默认权限/);
    await next();heading(/刚才的会话/);
    assert.match(copied,/examples\/note.json/);assert.match(copied,/不覆盖/);
    const name=copied.match(/WB-(\d{8})\.txt/);
    assert(name);assert(!copied.includes("class"));
    await next();heading(/测试文件/);assert(el('next').hidden);
    const input=el('wbFile');
    async function verifyFile(file){
      Object.defineProperty(input,'files',{configurable:true,value:[file]});
      await input.onchange();
    }
    const sample=JSON.parse(fs.readFileSync(path.join(process.env.HZ_TEST_VAULT,'examples/note.json'),'utf8'));
    assert(!copied.includes(sample.title));
    const proof={name:name[0],size:64,text:async()=>'\uFEFF'+name[1]+'\r\n'+sample.title+'\r\n'};
    await verifyFile({...proof,name:'WB-old.txt'});assert.match(el('result').textContent,/上次/);
    await verifyFile({...proof,size:2048});assert.match(el('result').textContent,/过大/);
    await verifyFile({...proof,text:async()=>name[1]+'\n假标题'});assert.match(el('result').textContent,/不符/);
    await verifyFile({...proof,text:async()=>{throw Error('denied')}});assert.match(el('result').textContent,/浏览器/);
    assert(el('next').hidden);
    await verifyFile(proof);heading(/检查通过/);assert(!el('next').hidden);
    w.close();
  }
  const {w,el}=setup('file:///Users/Test/工作台');
  await el('next').onclick();assert(!w.requested);assert(el('fallback').open);
  assert.match(el('result').textContent,/手动复制/);
  assert.equal(w.document.activeElement,el('where'));
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async s=>{copied=s}}});
  el('back').click();await el('next').onclick();assert.equal(copied,'/Users/Test/工作台');
  assert.equal(w.requested,'obsidian://choose-vault');
  el('back').click();el('skip').click();el('idea').click();await el('next').onclick();
  w.document.querySelectorAll('[data-kind=client]')[1].click();
  await el('next').onclick();assert.match(copied,/橘猫/);assert(!copied.includes('.agents'));
  await el('next').onclick();await el('next').onclick();assert(!copied.includes('note.json'));
  for(const expected of [/存到电脑/,/普通笔记/,/放入/,/存草稿/,/首页/,/存好了/]){
    await el('next').onclick();assert.match(el('heading').textContent,expected);
  }
  w.close();
  const launch=()=>setup('file:///D:/我的工作台');
  const walk=async(route,labels)=>{
    const {w,el}=launch();
    el('navPublish').click();
    w.document.querySelector('[data-to="'+route+'"]').click();
    let code;
    for(const re of labels){
      assert.match(el('heading').textContent,re);
      el('pause').click();code=el('pauseValue').textContent;
      assert.match(code,/^7[0-9]{5}$/);assert(el('screen').hidden);
      el('continue').click();assert(!el('screen').hidden);
      assert.match(el('heading').textContent,re);
      await el('next').onclick();
    }
    w.close();
    const second=launch();
    second.el('resumeCode').value=code;second.el('load').click();
    assert.match(second.el('heading').textContent,labels.at(-1));
    second.el('resumeCode').value='799999';second.el('load').click();
    assert.match(second.el('loadError').textContent,/核对/);second.w.close();
  };
  await walk('hand',[/存为待发布/,/传图窗口/,/导出这/,/发给自己/,/选图/,/填标题/,/发布由你/,/只登记/]);
  await walk('cable',[/存为待发布/,/传图窗口/,/安卓手机/,/允许/,/检测 USB/,/脚本/,/选图/]);
  await walk('cloudStart',[/只同步/,/命令行/,/有没有学员/,/创建专用/,/飞书授权/,/登录/,/新建空白/,/连接这张/,/选出想/,/确认后只/,/核对结果/,/同步到这里/]);
  await walk('scanStart',[/确认已有/,/查看发布码/,/扫一扫/,/手机编辑页/,/发布由你/]);
  await walk('practiceStart',[/练习传图/,/只到预览/]);
  await walk('prepStart',[/备稿脚本/,/工作台对话/]);
  const persist=new Map();
  const first=setup('file:///D:/demo',true,persist);
  first.el('navPublish').click();first.w.document.querySelector('[data-to=scanStart]').click();
  await first.el('next').onclick();first.el('pause').click();first.w.close();
  const active=setup('file:///D:/demo',true,persist);
  assert(!active.el('memo').hidden);active.el('resume').click();assert.match(active.el('heading').textContent,/查看发布码/);
  active.el('skip').click();assert.match(active.el('heading').textContent,/待发布/);
  active.el('switch').click();active.w.document.querySelector('[data-to=scanStart]').click();
  active.el('resume').click();assert.match(active.el('heading').textContent,/查看发布码/);
  assert(![...persist.values()].join('').includes('demo'));active.w.close();
  console.log('Wizard OK: both stages, creative and manual save, 4 independent paths, checkpoints, restore, clipboard, macOS, Windows, UNC');
})().catch(e=>{console.error(e);process.exitCode=1});
