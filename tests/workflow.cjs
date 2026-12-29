'use strict';
// Exercise the shipped plugin. No device, Feishu profile, account, or existing vault is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {JSDOM}=require('jsdom'),YAML=require('yaml'),QR=require('qrcode'),{PNG}=require('pngjs');
const root=path.resolve(process.env.HZ_TEST_VAULT||path.join(__dirname,'..')),folder='.obsidian/plugins/hzlr-student-board';
const src=process.env.HZ_TEST_VAULT?path.join(process.env.HZ_TEST_VAULT,folder):path.join(root,'学员工作台',folder);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'student-test-'));
const {window}=new JSDOM('<body></body>'),doc=window.document;
const notices=[],opened=[],clipboard=[],stack=[];
const sample=require(path.join(root,'examples/note.json'));
const images=sample.images.map(s=>fs.readFileSync(path.join(root,'examples',s)));
let passed=0;
const pass=s=>console.log('ok',++passed,s);
const find=(el,label)=>[...el.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
async function click(p,label){
  const b=find(p,label);
  assert.ok(b&&!b.disabled,'button unavailable: '+label+' / '+notices.at(-1));
  await b.onclick();
}
const current=()=>stack.at(-1),modal=()=>current().contentEl;
function toggle(box,on=true){box.checked=on;box.onchange?.()}
const body=()=>doc.body.appendChild(doc.createElement('div'));
class TFolder{}
class Modal{
  constructor(app){this.app=app;this.modalEl=this.contentEl=body()}
  open(){stack.push(this);this.ready=this.onOpen()}
  close(){assert.equal(stack.pop(),this);this.onClose?.();this.contentEl.remove()}
}
const obsidian={
  Plugin:class{},ItemView:class{constructor(leaf){this.app=leaf.app;this.contentEl=body()}},
  TFolder,Modal,Notice:class{constructor(s){notices.push(s)}},
  parseYaml:YAML.parse,stringifyYaml:YAML.stringify
};
const files=new Map();
function put(key,bytes){
  assert.ok(!files.has(key),'would overwrite '+key);
  const parent=path.posix.dirname(key);
  const file={path:key,parent:{path:parent,name:path.posix.basename(parent)},bytes,stat:{size:bytes.byteLength,mtime:files.size}};
  files.set(key,file);return file;
}
const vault={
  configDir:'.obsidian',adapter:{getBasePath:()=>tmp,exists:key=>files.has(key)},
  getAbstractFileByPath:key=>files.get(key),getAllLoadedFiles:()=>[...files.values()],
  getMarkdownFiles:()=>[...files.values()].filter(f=>f.path.endsWith('.md')),
  createFolder(key){assert(!files.has(key));files.set(key,Object.assign(new TFolder(),{path:key}))},
  create:put,createBinary:put,read:async f=>f.bytes,readBinary:async f=>f.bytes,getResourcePath:f=>f.path,
  process:async(f,fn)=>{f.bytes=fn(f.bytes);f.stat.mtime=files.size+1;return f.bytes}
};
const plugin={manifest:require(path.join(src,'manifest.json')),loadData:async()=>({})};
const deps=name=>{
  if(name==='obsidian')return obsidian;
  if(name==='electron')return {shell:{openPath:s=>opened.push(s)}};
  if(name==='node:child_process')return {execFile:assert.fail,spawn:assert.fail};
  return require(name);
};
const URLstub=class extends URL{static createObjectURL(){return 'blob:local'}static revokeObjectURL(){}};
const api=new Function('require','module','navigator','URL',fs.readFileSync(path.join(src,'main.js'),'utf8')+
  '\nreturn {StudentBoard:module.exports,Board,loadExample,phase,parse,format,photos,day,sha,publicFields,codeKey,readCode,widget,checkedCode,'+
  'target,fingerprint,releaseCode,syncOne,exportFolder,inject:(phone,send,cast,sessionMock,download)=>{'+
  'usbDevice=phone;transferAlbum=send;mirror=cast;session=sessionMock;lark=download}}')(
  deps,{}, {clipboard:{writeText:s=>clipboard.push(s)}},URLstub);
const board=new api.Board({app:{vault}},plugin),page=board.contentEl;
const card=()=>page.querySelector('article');
const stageOption=key=>[...page.querySelectorAll('.hz-tools select option')].find(o=>o.value===key);
function selectStage(key){const s=page.querySelector('.hz-tools select');s.value=key;s.onchange()}
const file=id=>files.get('图文稿件/'+id+'/稿件.md');
const read=id=>api.parse(file(id).bytes,id);
const query=s=>{const x=page.querySelector('input[type=search]');x.value=s;x.oninput()};
const form=()=>[...modal().querySelectorAll('.hz-field input,.hz-field textarea')];
const boxes=()=>modal().querySelectorAll('input[type=checkbox]');
const choose=async ids=>{
  const picker=modal().querySelector('input[type=file]');assert.ok(picker.hidden);
  Object.defineProperty(picker,'files',{configurable:true,value:ids.map(i=>({
    name:'fixture-'+i+'.png',size:images[i].length,arrayBuffer:async()=>Uint8Array.from(images[i]).buffer
  }))});await picker.onchange();
};
let calls=0,transfers=0,phone={model:'test',serial:'local1234',transport:'1'},denied=false,fail=false;
let row,png,reads=0;
api.inject(async()=>{calls++;if(denied)throw Error('未授权');return {...phone}},async()=>{
  if(fail)throw Error('第 2 张与第 1 张相同');
  return {count:2,album:'HZLR-test',reused:transfers++>0};
},()=>{throw Error('缺少 scrcpy')},async job=>{
  reads++;return job(async()=>({items:[row]}),tmp);
},async(_args,dir)=>{
  fs.writeFileSync(path.join(dir,'code.png'),png);
  return {downloaded:[{record_id:'rec1',file_token:'code',size_bytes:png.length,content_type:'image/png'}]};
});
// Pixel input and output are real PNGs. Only the DOM image and canvas adapters are mocked.
window.HTMLImageElement.prototype.decode=async function(){
  this.pixels=PNG.sync.read(Buffer.from(this.src.split(',')[1],'base64'));
  for(const k of ['width','height'])Object.defineProperty(this,'natural'+k[0].toUpperCase()+k.slice(1),{value:this.pixels[k]});
};
window.HTMLCanvasElement.prototype.getContext=function(){
  const el=this;
  return {drawImage(img){el.pixels=img.pixels},getImageData(){return el.pixels},
    fillRect(x,y,w,h){
      if(!el.rendered)el.rendered=new PNG({width:el.width,height:el.height});
      for(let i=y;i<y+h;i++)for(let j=x;j<x+w;j++){
        const start=(i*el.width+j)*4;
        el.rendered.data.fill(this.fillStyle==='#fff'?255:0,start,start+3);
        el.rendered.data[start+3]=255;
      }
    }};
};
window.HTMLCanvasElement.prototype.toDataURL=function(){return 'data:image/png;base64,'+PNG.sync.write(this.rendered).toString('base64')};
// Only interact with visible answers. An optional detour must never bypass a
// required confirmation or turn an unverified event into a successful one.
const guide=()=>page.querySelector('.hz-guide');
const questionText=el=>el.querySelector('.hz-question').textContent;
async function stuck(el,issue,kind){
  const q=el.querySelector('.hz-qa'),help=q.querySelector('.hz-rescue');
  if(help.hidden)await click(q,'我卡住了');
  assert(!help.hidden);
  if(issue)await click(help,issue);
  const advice=help.querySelector('.hz-advice');
  assert.equal(advice.dataset.kind,kind,advice.textContent);
  assert(!advice.closest('[hidden]'));
  return advice;
}
async function main(){
  fs.mkdirSync(path.join(tmp,folder),{recursive:true});
  fs.copyFileSync(path.join(src,'offline.cjs'),path.join(tmp,folder,'offline.cjs'));
  put('00-开始使用.md','');
  assert.match(plugin.manifest.version,/^\d+\.\d+\.\d+$/);
  await board.onOpen();assert(page.querySelector('.hz-guide').open);
  assert(find(page,'＋ 普通笔记'));assert(find(page,'载入练习稿'));pass('new vault onboarding');
  assert.match(guide().querySelector('.hz-instruction').textContent,/先点「图文 AI 二创」.*载入练习稿/);
  assert(!guide().querySelector('input,textarea'));
  assert(!page.querySelector('.hz-counts'));
  const more=page.querySelector('.hz-options');assert(!more.open);more.open=true;
  await click(more,'连接飞书');
  await click(await stuck(modal(),null,'optional'),'先做本地练习');
  assert.equal(reads,0);assert(guide().open);pass('start without configuring Feishu or typing a question');
  await stuck(guide(),'练习稿打不开','optional');
  assert(!file('001'));assert(!file('P001'));
  await click(await stuck(guide(),'没有素材','optional'),'用示例开始');
  assert.match(questionText(modal()),/封面/);pass('optional setup leads directly to sample');
  assert.equal(read('P001').title,sample.title);
  const pics=await api.photos(vault,file('P001'),read('P001'));
  assert.deepEqual(pics.map(p=>p.hash),images.map(api.sha));pass('embedded practice content and image order');
  assert.equal(await api.loadExample(board),file('P001'));pass('repeat practice keeps one draft');
  assert(!modal().querySelector('details').open);
  await choose([0]);assert.match(modal().textContent,/第 3 张与第 1 张相同/);
  assert.equal(modal().querySelectorAll('.hz-pic').length,2);pass('duplicate of saved image skipped');
  board.cloud={url:'https://test.feishu.cn/base/demo?table=tblA',key:'local'};
  await click(modal(),'已核对，保存并传图');await current().ready;
  assert(!find(card(),'完成练习'));
  await assert.rejects(board.result(file('P001')),/先在手机/);
  assert.equal(reads+calls,0);assert(!find(card(),'同步飞书'));assert(!find(card(),'登记发布结果'));
  assert(find(modal(),'导出文件夹'));pass('P001 skips cloud and does not auto-send');
  await click(await stuck(modal(),'没有飞书或二维码','optional'),'继续用 USB');
  assert.equal(doc.activeElement,find(modal(),'检测 USB'));
  assert.equal(calls,0);pass('optional QR skipped without device access');
  const send=()=>find(modal(),'传到手机相册'),cast=()=>find(modal(),'打开电脑投屏');
  assert(send().disabled&&cast().disabled);
  denied=true;await click(modal(),'检测 USB');assert(send().disabled);assert.match(modal().textContent,/未授权/);
  denied=false;await click(modal(),'检测 USB');assert(send().disabled);
  toggle(boxes()[0]);toggle(boxes()[1]);assert(!cast().disabled&&!send().disabled);
  await click(modal(),'我卡住了');await click(modal(),'设备不对或不确定');
  assert.match(modal().querySelector('.hz-instruction').textContent,/已取消本次授权/);
  assert(send().disabled&&cast().disabled);assert([...boxes()].every(b=>b.disabled&&!b.checked));
  assert.equal(transfers,0);assert.equal(doc.activeElement,find(modal(),'检测 USB'));
  await click(modal(),'检测 USB');assert(send().disabled&&cast().disabled);
  pass('disputing the device clears both approvals and requires fresh detection');
  await click(await stuck(modal(),'没有投屏工具','optional'),'跳过投屏');
  assert.equal(doc.activeElement,boxes()[0]);assert(send().disabled&&cast().disabled);
  assert(!boxes()[0].checked&&!boxes()[1].checked);pass('skipping mirroring grants neither permission');
  toggle(boxes()[0]);assert(!send().disabled&&cast().disabled);pass('authorization and separate controls');
  phone.transport='2';await click(modal(),'传到手机相册');assert(send().disabled);assert.equal(transfers,0);
  pass('connection change invalidates authorization');
  await click(modal(),'检测 USB');toggle(boxes()[1]);assert(!cast().disabled&&send().disabled);
  await click(modal(),'打开电脑投屏');assert.match(modal().textContent,/缺少 scrcpy/);
  toggle(boxes()[0]);assert(!send().disabled);pass('missing scrcpy does not disconnect USB');
  fail=true;await click(modal(),'传到手机相册');
  assert(!send().disabled);assert.match(modal().textContent,/第 2 张与第 1 张相同/);fail=false;pass('photo errors retain USB state');
  await click(modal(),'传到手机相册');assert.equal(api.phase(read('P001')),3);
  assert.equal(read('P001').status,'待发布');assert(modal().querySelector('.hz-usb-next').open);
  assert.match(modal().textContent,/找不到相册/);pass('USB progress and album help without publication');
  await click(modal(),'传到手机相册');assert.match(modal().textContent,/复用/);pass('second transfer after progress update');
  await click(modal(),'复制标题');await click(modal(),'复制正文与话题');
  assert.deepEqual(clipboard,[sample.title,sample.body+'\n\n#封面排版 #图文制作']);
  assert.doesNotMatch(notices.at(-1),/投屏|Command|Alt/);pass('clipboard guidance without mirroring');
  await click(await stuck(modal(),'手机里找不到图','required'),'查看相册排查步骤');
  assert(modal().querySelector('.hz-usb-next .hz-usb-help').open);
  await click(await stuck(modal(),'不会投屏','optional'),'已到编辑页');
  assert.match(questionText(modal()),/正文栏/);
  await click(modal(),'已核对图文');assert.match(questionText(modal()),/退出/);
  assert.equal(read('P001').status,'待发布');pass('phone selection, caption and preview require learner feedback');
  await click(modal(),'已预览并退出');await click(modal(),'标记练习完成');
  assert.equal(read('P001').status,'练习完成');assert.equal(stageOption('已发布').textContent,'已发布 · 0');assert(!page.querySelector('.hz-guide').open);
  pass('practice does not count as a post');
  board.cloud={};await click(page.querySelector('.hz-location'),'用自己的图文写一篇');assert(file('001'));
  assert.equal(read('001').images.length,0);assert.equal(read('P001').status,'练习完成');
  pass('completion offers a blank first post without copying the practice material');
  const titleHelp=await stuck(modal(),null,'required');
  await click(titleHelp,'去写标题');assert.equal(doc.activeElement,form()[0]);
  form()[0].value='first';form()[0].oninput();assert.match(questionText(modal()),/第一步/);
  await click(modal(),'保存并传图');assert.equal(read('001').status,'草稿');
  assert.equal(doc.activeElement,form()[1]);pass('critical title and body steps direct focus and block transfer');
  await click(modal(),'存为草稿');
  assert.equal(read('001').status,'草稿');assert(find(card(),'继续编辑'));pass('first regular number and resume draft');
  query('first');await click(card(),'继续编辑');form()[0].value=sample.title;form()[1].value=sample.body;
  form()[1].oninput();await stuck(modal(),null,'required');
  assert.match(questionText(modal()),/封面/);assert.equal(transfers,2);
  let openedPicker=0;
  modal().querySelector('input[type=file]').addEventListener('click',e=>{e.preventDefault();openedPicker++});
  await click(modal().querySelector('.hz-qa>.hz-actions'),'去添加图片');
  assert.equal(openedPicker,1);pass('guided add opens the picker in a single click');
  await choose([0,1,0]);assert.match(modal().textContent,/已添加 2 张/);assert.match(modal().textContent,/第 3 张与第 1 张/);
  assert.equal((await stuck(modal(),null,'optional')).dataset.kind,'optional');
  await click(modal(),'现在填写');assert.equal(doc.activeElement,form()[2]);
  form()[2].value=sample.tags.join(' ');form()[3].value='private prompt';
  await click(await stuck(modal(),null,'optional'),'先核对素材');
  assert.equal(form()[3].value,'private prompt');assert.equal(doc.activeElement,boxes()[1]);
  assert(!boxes()[1].checked);await stuck(modal(),null,'required');pass('skip optional fields keeps input, requires rights');
  await click(modal(),'保存并传图');assert.match(notices.at(-1),/素材/);toggle(boxes()[1]);pass('duplicate in new batch and rights required');
  await click(modal(),'↓');assert.equal(current().data.images[0].hash,api.sha(images[1]));
  await click(modal().querySelectorAll('.hz-pic')[1],'↑');await click(modal(),'保存为待发布');
  assert.equal(board.stage,'待发布');assert.equal(board.query,'');assert(find(page,'立即传图'));assert(card().classList.contains('hz-focus'));
  pass('order, title change, search and stage locate');
  await click(page,'返回原筛选');assert.equal(board.stage,'草稿');assert.equal(board.query,'first');pass('restore previous query and stage');
  query('');assert.equal(stageOption('全部').textContent,'我的全部稿件 · 2');selectStage('全部');await click(card(),'编辑');await click(modal(),'保存并传图');await current().ready;
  assert.equal(reads,0);assert.match(modal().textContent,/iPhone/);pass('all notes to ready, offline USB and iPhone');
  const beforeUSB=calls;
  await click(await stuck(modal(),'没带线或用 iPhone','route'),'跳过接线，导出文件夹');
  assert.equal(calls,beforeUSB);assert.equal(api.phase(read('001')),2);
  assert.equal(read('001').transferred,false);assert.match(questionText(modal()),/相册/);
  await stuck(modal(),'手机里没有图片','required');
  assert.equal(read('001').status,'待发布');pass('export alone is not phone receipt');
  const exported=opened.at(-1);
  assert(exported);const dir=path.relative(tmp,exported).split(path.sep).join('/');
  const out=[...files.keys()].filter(k=>k.startsWith(dir+'/'));
  assert.deepEqual(out.map(k=>k.slice(dir.length+1)),['01.png','02.png','标题.txt','正文与话题.txt']);
  assert.equal(files.get(out[2]).bytes,sample.title);assert.equal(files.get(out[3]).bytes,clipboard[1]);
  out.slice(0,2).forEach((k,i)=>assert.deepEqual(Buffer.from(files.get(k).bytes),images[i]));
  modal().querySelector('details').open=true;
  await click(modal(),'导出文件夹');assert.notEqual(opened[1],exported);current().close();pass('portable export, no prompts and no overwrite');
  await board.refresh();assert.match(questionText(guide()),/相册/);
  await assert.rejects(board.receive(file('001'),dir),/重新导出/);
  await click(guide(),'手机已收到图片');assert.equal(api.phase(read('001')),3);
  assert.equal(read('001').delivery,'manual');assert.match(questionText(guide()),/输入框/);
  assert.equal(read('001').status,'待发布');pass('resume latest export, reject stale folder, acknowledge receipt explicitly');
  query('P001');assert(!page.querySelector('.hz-guide'));query('');
  assert(guide().textContent.includes('001'));pass('filters cannot direct a learner to a hidden draft');
  await click(card(),'编辑');await click(modal(),'保存为待发布');
  assert.equal(read('001').transferred,false);assert(!read('001').delivery&&!read('001').exportFolder);
  pass('saving edited draft resets phone guidance');
  const d=read('001'),f=file('001'),bad={...d,images:[d.images[0],d.images[0]]};
  await assert.rejects(api.photos(vault,f,bad),/第 2 张与第 1 张/);pass('duplicate in legacy note');
  await click(card(),'导出备稿');assert(!files.get('图文稿件/001/note.json').bytes.includes('private prompt'));pass('legacy JSON export');
  board.cloud={url:'https://test.feishu.cn/base/demo?table=tblA',key:'local'};
  const t=api.target(board.cloud.url),key=api.codeKey(t,d),tokens=['a','b'];
  const fields={...api.publicFields(d),工作台标识:'local',发布状态:'待发布',配图:tokens.map(file_token=>({file_token})),
    配图校验:api.fingerprint(pics)+api.sha(JSON.stringify(tokens)),小红书发布码:[{file_token:'code'}]};
  const id='a'.repeat(24),link='xhsdiscover://miniapp/'+api.widget+'/pages/note/index?xhsMpType=3&xhsMpScreenMode=half&draft='+id+'&xhsMpBizQuery=draft%3D'+id;
  const qr=async(over={},payload=link,route='usb')=>{
    row={record_id:'rec1',fields:{...fields,...over}};
    png=payload?await QR.toBuffer(payload,{width:430,margin:4}):images[0];
    const before=calls;await board.transfer(f);await current().ready;
    assert.equal(calls,before,'USB was accessed during QR check');
    assert.equal(!!modal().querySelector('.hz-scan img'),route==='scan',modal().textContent);
    assert.equal(!!find(modal(),'检测 USB'),route==='usb',modal().textContent);
    if(route!=='scan')current().close();
  };
  await qr({},link,'scan');
  const displayed=PNG.sync.read(Buffer.from(modal().querySelector('.hz-scan img').src.split(',')[1],'base64'));
  assert.equal(require(path.join(tmp,folder,'offline.cjs')).decode(displayed.data,displayed.width,displayed.height).data,link);
  pass('no native detector: correct QR decoded and rendered locally');
  await stuck(modal(),'打开了另一篇','required');
  assert.equal(read('001').transferred,false);
  await click(await stuck(modal(),'扫码打不开','route'),'扫不了，改用 USB');assert(find(modal(),'检测 USB'));await click(modal(),'重新查码');
  assert(modal().querySelector('.hz-scan img'));current().close();pass('switch to USB, recheck code');
  await qr({},'https://example.org');await qr({},'https://www.xiaohongshu.com/');
  await qr({},link.replace('/note/','/login/'));pass('reject ordinary URLs and non-draft entry');
  await qr({草稿ID:'b'.repeat(24)});await qr({},link.replace('draft='+id,'draft='+'b'.repeat(24)));
  await qr({},link+'&draft='+id);await qr({},link.replace(api.widget,'0'.repeat(24)));pass('reject wrong draft, business query, duplicate params and widget');
  await qr({二维码到期时间:'2000-01-01'});await qr({小红书发布码:[]});await qr({小红书二维码:[{file_token:'second'}]});
  board.cloud.oldCodes={[key]:[api.sha('code')]};await qr();delete board.cloud.oldCodes;pass('expired, missing, ambiguous and stale codes');
  await qr({配图:fields.配图.slice().reverse()});await qr({标题:'other'});await qr({},null);
  await qr({发布状态:'已发布'},link,'stop');pass('mismatched record, non-QR and already published');
  window.BarcodeDetector=class{static getSupportedFormats(){return ['qr_code']}detect(){return [{rawValue:'https://example.org'}]}};
  await qr();window.BarcodeDetector.prototype.detect=()=>{throw Error('native decoder unavailable')};
  await qr({发布草稿ID:id},link,'scan');current().close();pass('native decoder rejects wrong link, errors fall back offline');
  await click(card(),'登记发布结果');
  await click(await stuck(modal(),'不确定是否成功','required'),'已提交，待核实');
  await stuck(guide(),null,'required');assert(!find(guide(),'传到小红书'));
  await click(guide(),'核实结果');await click(modal(),'还在审核，稍后再查');
  pass('unknown result keeps pending status and hides transfer');
  assert.equal(read('001').status,'已提交，待核实');assert(find(card(),'核实结果'));
  for(const label of ['传到小红书','编辑','同步飞书','导出备稿'])assert(!find(card(),label));
  await assert.rejects(api.exportFolder(vault,f,f.bytes),/待发布/);
  await assert.rejects(api.syncOne(null,tmp,vault,f,f.bytes,t,'local',false),/不上传/);pass('pending blocks repeat actions');
  await click(card(),'核实结果');await click(modal(),'恢复待发布');assert.equal(read('001').status,'已提交，待核实');
  toggle(boxes()[1]);await click(modal(),'恢复待发布');assert.equal(read('001').status,'待发布');pass('verified failure restores ready');
  await click(card(),'登记发布结果');
  await click(await stuck(modal(),'找不到作品链接','optional'),'清空链接，核对日期');
  assert.equal(doc.activeElement,form()[0]);assert(!boxes()[0].checked);
  await click(modal(),'登记为已发布');assert.equal(read('001').status,'待发布');
  toggle(boxes()[0]);form()[0].value='2999-01-01';await click(modal(),'登记为已发布');assert.equal(read('001').status,'待发布');
  form()[0].value=api.day();form()[1].value='http://example.org';await click(modal(),'登记为已发布');
  assert.equal(read('001').status,'待发布');pass('confirmation, date and link required to be valid');
  form()[1].value='https://example.org/post';await click(modal(),'登记为已发布');
  assert.equal(read('001').published_date,api.day());assert.equal(read('001').published_url,'https://example.org/post');
  assert.equal(stageOption('已发布').textContent,'已发布 · 1');assert(!find(card(),'传到小红书'));assert(!find(card(),'导出备稿'));pass('verified success hides publish actions');
  guide().open=true;await click(guide(),'新建普通笔记');
  form()[0].value='第二篇';form()[1].value='自己的图文';
  await choose([0]);await click(await stuck(modal(),null,'optional'),'先跳过，核对素材');
  assert.equal(doc.activeElement,boxes()[1]);assert(!boxes()[1].checked);
  toggle(boxes()[1]);await click(modal(),'保存为待发布');
  assert.deepEqual(read('002').tags,[]);assert.equal(read('002').prompt,'');
  assert.equal(read('002').transferred,false);pass('first-time author can skip blank optional fields without losing draft');
  // Start once more with only the landing page in the in-memory vault.
  files.clear();put('00-开始使用.md','');board.guideOpen=undefined;board.focus=null;
  await board.onOpen();
  await click(await stuck(guide(),'练习稿打不开','optional'),'跳过练习，写自己的');
  assert(!file('P001'));assert.equal(read('001').status,'草稿');
  assert.match(modal().querySelector('.hz-instruction').textContent,/标题栏/);
  pass('unavailable sample can be skipped straight to writing the first title');
  // A new student starts in a clean, in-memory vault. No helper may submit a prompt.
  current().close();files.clear();put('00-开始使用.md','');board.focus=null;board.guideOpen=undefined;
  await board.onOpen();clipboard.length=0;
  const menu=name=>{
    const b=[...modal().querySelectorAll('.hz-skill-list button')].find(b=>b.querySelector('strong').textContent===name);
    assert(b,'Missing lesson '+name);return b.onclick();
  };
  const copyFor=async dir=>{
    const before=clipboard.length;
    await click(modal(),'复制指令');assert.equal(clipboard.length,before+1);
    const text=clipboard.at(-1),rel='.agents/skills/'+dir+'/SKILL.md';
    assert(text.includes(rel));assert(fs.existsSync(path.join(root,rel)));
    assert(!text.includes('/Users/'));assert(text.includes('不发布'));
    assert.equal(modal().querySelector('textarea').value,text);
    return text;
  };
  const remix='hzlr-ecom-photo-style-transfer';
  const openProject=()=>click(modal(),'看到了，拿指令');
  const sent=()=>click(modal(),'已发送，查看下一步');
  const home=()=>click(modal(),'返回工作台');
  const noteID='6b10df9c000000000e002b27';
  const exampleURL='https://www.xiaohongshu.com/explore/'+noteID;
  const startRemix=()=>click(guide(),'图文 AI 二创');
  const referenceField=()=>modal().querySelector('.hz-reference-input textarea');
  const submitURL=async text=>{referenceField().value=text;await click(modal(),'使用这条链接')};
  await startRemix();
  for(const label of ['用推荐笔记','自己输入','去小红书找一篇'])assert(find(modal(),label));
  assert.match(modal().textContent,/地标照片变Q版徽章/);
  await click(modal(),'用推荐笔记');
  const [original,search]=modal().querySelectorAll('.hz-reference-links a');
  assert.equal(original.href,exampleURL);assert.match(decodeURIComponent(search.href),/地标照片变Q版徽章/);
  assert.equal(clipboard.length,0);
  await click(modal(),'有照片，先试一张');await openProject();
  const badge=await copyFor(remix);
  assert(badge.includes(exampleURL)&&badge.includes('小橘猫素材')&&!badge.includes('xsec_'));
  assert.match(badge,/保留这些特征/);await sent();assert.match(modal().textContent,/屋檐层数/);
  await click(await stuck(modal(),'推荐笔记打不开','optional'),'跳过原帖，继续练习');
  const offline=await copyFor(remix);assert.match(offline,/跳过打开原帖/);assert(!offline.includes('https:'));
  await home();pass('teacher reference has a canonical link, search and a usable offline lesson');
  await startRemix();await click(modal(),'用推荐笔记');
  await click(modal(),'还没有，先学选图');await openProject();assert.match(await copyFor(remix),/不要生图/);
  await sent();await click(modal(),'已选好，去试一张');assert.match(await copyFor(remix),/试一张/);
  await home();pass('learn how to pick a photo before producing a badge');
  await startRemix();await click(modal(),'用推荐笔记');
  await click(await stuck(modal(),'推荐笔记打不开','optional'),'用内置说明继续');await openProject();
  assert.equal(await copyFor(remix),offline);await home();pass('skip opening the note before starting Codex');
  await startRemix();await click(modal(),'自己输入');
  const mine='https://www.xiaohongshu.com/explore/abcdef1234567890abcdef12';
  const shared=mine+'?xsec_token=test_value=\\&xsec_source=pc_chat&other=ignore';
  const before=clipboard.length;
  for(const s of ['', 'https://other.example/explore/'+noteID, 'https://www.xiaohongshu.com/explore',
      'https://www.xiaohongshu.com.evil.example/explore/'+noteID, 'https://user@xhslink.com/o/abc',
      'https://xhslink.com/o/abc '+mine]){
    await submitURL(s);assert(referenceField());assert(modal().querySelector('.hz-warn').textContent);
  }
  assert.equal(clipboard.length,before);pass('input rejects invalid, non-note and multiple links before copying');
  await submitURL('分享标题 '+shared+' 【小红书】不复制分享文案');await openProject();
  const own=await copyFor(remix);
  assert(own.includes(mine)&&own.includes('xsec_source=pc_chat')&&own.includes('test_value'));
  assert(!/不复制分享文案|分享标题|地标照片变Q版|ignore/.test(own));
  await click(modal(),'上一步');await click(modal(),'上一步');
  assert(referenceField().value.startsWith(mine));await click(modal(),'改用截图');await openProject();
  assert(!/test_value|https:/.test(await copyFor(remix)));await home();
  pass('only the chosen note reaches the prompt and switching to a screenshot clears it');
  await startRemix();await click(modal(),'去小红书找一篇');
  assert.equal(modal().querySelector('.hz-reference-input a').href,'https://www.xiaohongshu.com/explore');
  assert.match(modal().textContent,/分享 → 复制链接/);
  await submitURL('今天画什么 https://xhslink.com/o/Ab12zX，打开小红书');await openProject();
  const short=await copyFor(remix);
  assert(short.includes('https://xhslink.com/o/Ab12zX')&&!short.includes('test_value'));
  await home();pass('search and paste route supports mobile short links without leaking a previous reference');
  await startRemix();await click(modal(),'自己输入');await click(modal(),'改用文字描述');
  referenceField().value='用水彩画一张老街明信片';await click(modal(),'用这个想法');await openProject();
  const idea=await copyFor(remix);assert.match(idea,/老街明信片/);assert(!idea.includes('https:'));
  await home();assert(!file('001')&&!file('P001'));clipboard.length=0;
  pass('learner can supply a custom idea with no note or automatically created draft');
  await click(guide(),'图文 AI 二创');
  assert.match(questionText(modal()),/参考/);
  await click(modal(),'先看无素材示范');assert.match(modal().textContent,/杯柄/);
  assert(!clipboard.length&&!file('001'));
  await click(modal(),'让 Codex 示范拆解');await openProject();
  assert.match(await copyFor(remix),/不生图/);await sent();
  await click(modal(),'用自己的照片试一张');assert.match(await copyFor(remix),/自有原片/);
  await home();pass('no-material demo runs locally and can lead to a one-photo trial');
  await click(guide(),'图文 AI 二创');
  await click(await stuck(modal(),'找不到参考','optional'),'直接用自己的照片');
  await click(await stuck(modal(),'找不到技能列表','optional'),'跳过列表，拿指令');
  assert.match(await copyFor(remix),/蜡笔插画/);await sent();
  await click(modal(),'只有提示词');assert.match(questionText(modal()),/准备怎么做/);
  assert(!find(modal(),'选择成稿文件夹'));await home();
  pass('optional reference can be skipped but prompts alone are not completed artwork');
  await click(guide(),'图文 AI 二创');await click(modal(),'我有截图');
  await stuck(modal(),'只有学员工作台','required');await openProject();
  assert.match(await copyFor(remix),/补截图/);
  await sent();
  await click(await stuck(modal(),'参考链接打不开','route'),'重新看参考指令');await sent();
  await click(modal(),'需要修改');assert.match(await copyFor(remix),/只修第一张/);
  await sent();await click(modal(),'样张满意');await click(modal(),'还有原片，继续做一组');
  assert.match(await copyFor(remix),/逐张制作.*note.json/);await click(modal(),'上一步');
  await click(modal(),'一张就够，整理成稿');assert.match(await copyFor(remix),/单张成片.*rights_confirmed/);
  assert(!file('001'));await sent();
  let folderRequests=0;
  const watchPicker=e=>{if(e.target.matches('input[webkitdirectory]')){folderRequests++;e.preventDefault()}};
  doc.addEventListener('click',watchPicker);
  await click(modal(),'选择成稿文件夹');
  assert.equal(folderRequests,1);doc.removeEventListener('click',watchPicker);
  pass('the first folder selection button opens the directory picker immediately');
  pass('reference, screenshot recovery, first sample, correction and single or multiple outputs');
  const selectPackage=async list=>{
    const input=modal().querySelector('input[webkitdirectory]');assert(input);
    Object.defineProperty(input,'files',{configurable:true,value:list});await input.onchange();
  };
  const pkg=(overrides={})=>[
    {webkitRelativePath:'成稿/note.json',size:720,text:async()=>JSON.stringify({...sample,...overrides})},
    ...images.map((im,i)=>({webkitRelativePath:'成稿/'+sample.images[i],name:path.basename(sample.images[i]),
      size:im.length,arrayBuffer:async()=>Uint8Array.from(im).buffer})),
    {webkitRelativePath:'成稿/创作记录.md',text:assert.fail,arrayBuffer:assert.fail}
  ];
  await selectPackage([{webkitRelativePath:'work/成稿/note.json',text:assert.fail}]);
  assert.match(modal().querySelector('.hz-warn').textContent,/那一层/);
  await selectPackage(pkg({images:['images/../secret.png']}));assert.match(modal().querySelector('.hz-warn').textContent,/文件夹内/);
  await selectPackage(pkg({images:['images/missing.png']}));assert.match(modal().querySelector('.hz-warn').textContent,/找不到/);
  await selectPackage(pkg({images:[sample.images[0],sample.images[0]]}));assert.match(modal().querySelector('.hz-warn').textContent,/相同/);
  assert(!file('001'));pass('wrong folder, outside references, missing and duplicate images produce no draft');
  const beforeAccess=[transfers,reads,calls];
  await selectPackage(pkg({images:[...sample.images].reverse(),status:'已发布',transferred:true,rights_confirmed:true,prompt:'secret'}));
  assert.match(modal().textContent,/封面 · trio.png/);assert(!file('001'));assert(!modal().textContent.includes('secret'));
  await click(modal(),'新建普通笔记');assert.equal(stack.length,1);
  assert.equal(form()[0].value,sample.title);assert.equal(form()[1].value,sample.body);
  assert(boxes()[0].checked&&!boxes()[1].checked);assert.equal(form()[3].value,'');
  await click(modal(),'保存并传图');assert.equal(read('001').status,'草稿');
  toggle(boxes()[1]);await click(modal(),'保存为待发布');
  assert.deepEqual(read('001').tags,sample.tags);assert.equal(read('001').transferred,false);
  assert.deepEqual((await api.photos(vault,file('001'),read('001'))).map(x=>x.hash),images.map(api.sha).reverse());
  assert.deepEqual([transfers,reads,calls],beforeAccess);
  pass('selected draft imports in order without transferring rights, notes, private data or submission state');
  await click(page,'全部 4 个技能');assert.equal(modal().querySelectorAll('.hz-skill-list button').length,4);
  await menu('图片分层');await click(await stuck(modal(),'只有一张平面图','required'),'先用示例');
  await openProject();assert.match(await copyFor('hzlr-image-to-psd'),/mask.png/);await sent();
  await click(modal(),'看到了，做模板笔记');await click(modal(),'有图，做模板笔记');await openProject();
  assert.match(await copyFor('hzlr-xhs-template-note'),/合览/);await sent();
  await click(modal(),'选择成稿文件夹');await selectPackage(pkg({ai_generated:false}));
  await click(modal(),'新建模板笔记');assert(!boxes()[0].checked&&!boxes()[1].checked);
  await click(modal(),'存为草稿');assert.equal(read('T001').status,'草稿');assert.equal(read('001').status,'待发布');
  pass('layer mask demo and template lesson create a separate T001 only after confirmation');
  await click(page,'全部 4 个技能');await menu('小红书图文发布准备');
  await click(modal(),'让 Codex 带我备稿');await openProject();
  assert.match(await copyFor('hzlr-xhs-publish'),/我在手机确认/);await sent();
  assert.match(modal().textContent,/继续编辑/);await home();assert.deepEqual([transfers,reads,calls],beforeAccess);
  pass('publishing lesson uses the bundled skill without accessing a device or cloud');
  await click(page,'图文 AI 二创');await click(modal(),'只有自己的照片');
  await click(await stuck(modal(),'还没有 Codex','optional'),'跳过 AI，练习传图');
  assert.equal(read('P001').status,'草稿');assert.equal(read('001').status,'待发布');
  pass('learner without Codex can continue with the separate practice draft');
  // Use the same attachment names as the shipped gallery. Never give demo rows a draft path.
  current().close();files.clear();put('00-开始使用.md','');
  const base=path.resolve(src,'../../..'),startCounts=[calls,reads,transfers];
  for(const id of ['137','139','T012','S001'])for(let n=1;n<=3;n++){
    const rel='入门示例/'+id+'-'+n+'.jpg';
    put(rel,fs.readFileSync(path.join(base,rel)));
  }
  // Start at the plugin entry point. Reopening must reuse the same view.
  {
    let layoutReady,buildView,command,leaf,shown=0;
    const workspace={
      onLayoutReady:f=>{layoutReady=f},
      getLeavesOfType:()=>leaf?[leaf]:[],
      getLeaf:mode=>{
        assert.equal(mode,'tab');assert(!leaf);
        leaf={app:{vault},async setViewState(state){
          assert(state.active);this.view=buildView(this);await this.view.onOpen();
        }};
        return leaf;
      },
      revealLeaf:l=>{assert.equal(l,leaf);shown++}
    };
    const host=Object.assign(new api.StudentBoard(),plugin,{
      app:{workspace,vault},registerView:(_,f)=>{buildView=f},
      addRibbonIcon(){},addCommand:def=>{command=def.callback}
    });
    await host.onload();layoutReady();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(shown,1);assert.equal(leaf.view.contentEl.querySelectorAll('.hz-tile').length,4);
    await command();assert.equal(shown,2);
    assert.equal(leaf.view.contentEl.querySelectorAll('.hz-tile').length,4);
    leaf.view.contentEl.remove();host.onunload();
    pass('layout ready opens gallery and command reuses it');
  }
  board.focus=null;board.previous=null;board.guideOpen=undefined;
  await board.onOpen();
  const tiles=()=>[...page.querySelectorAll('.hz-tile')];
  assert.equal(tiles().length,4);
  assert.equal(board.stage,'小橘猫案例');
  assert.equal(stageOption('全部').textContent,'我的全部稿件 · 0');
  assert.equal(stageOption('待发布').textContent,'待发布 · 0');
  assert.equal(stageOption('已发布').textContent,'已发布 · 0');
  for(const tile of tiles()){
    await tile.onclick();assert.match(modal().textContent,/仅供预览/);
    const src=()=>modal().querySelector('img').src;
    assert.match(src(),/-1\.jpg$/);assert(find(modal(),'上一张').disabled);
    await click(modal(),'下一张');assert.match(src(),/-2\.jpg$/);
    await click(modal(),'下一张');assert.match(src(),/-3\.jpg$/);
    assert(find(modal(),'下一张').disabled);
    await click(modal(),'上一张');assert.match(src(),/-2\.jpg$/);
    assert(!find(modal(),'传到小红书'));current().close();
  }
  assert(![...files.keys()].some(k=>k.startsWith('图文稿件/')));
  assert.deepEqual([calls,reads,transfers],startCounts);
  pass('four preview-only groups, 12 images, navigation and boundaries, zero drafts or transfers');
  await click(page,'普通图文 · 2');assert.equal(tiles().length,2);
  await click(page,'模板 · 1');assert.equal(tiles().length,1);
  query('t012 红金');assert.equal(tiles().length,1);assert.equal(page.querySelector('.hz-total').textContent,'1 / 4 组 · 演示');
  await click(page,'刷新');assert.equal(tiles().length,1);assert.equal(board.query,'t012 红金');
  query('missing');await click(page,'没有匹配的图组，清除筛选');assert.equal(tiles().length,4);
  await click(page,'商单 · 1');assert.match(card().textContent,/S001/);assert(!find(card(),'导出备稿'));
  pass('demo categories, compound search and manual refresh');
  selectStage('全部');assert.equal(tiles().length,0);assert(guide().open);
  await click(guide(),'＋ 普通笔记');assert(file('001'));assert(!file('137'));current().close();
  await click(page,'＋ 模板笔记');assert(file('T001'));current().close();
  await click(page,'＋ 商单');assert(file('S001'));current().close();
  await board.refresh();assert.equal(tiles().length,3);
  assert.equal(stageOption('已发布').textContent,'已发布 · 0');
  query('s001');assert.equal(tiles().length,1);assert.doesNotMatch(card().textContent,/美食/);
  selectStage('小橘猫案例');assert.equal(tiles().length,4);assert(!find(card(),'编辑'));
  selectStage('草稿');assert.equal(tiles().length,3);
  await click(page,'普通图文 · 1');assert.equal(tiles().length,1);
  assert.equal(stageOption('草稿').textContent,'草稿 · 3');
  pass('demo and own content isolated even with duplicate S001; new numbering 001, T001, S001');
  console.log('Passed:',passed);
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{window.close();fs.rmSync(tmp,{recursive:true,force:true})});
