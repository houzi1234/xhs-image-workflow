'use strict';
// Exercise the shipped plugin. No device, Feishu profile, account, or existing vault is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {JSDOM}=require('jsdom'),YAML=require('yaml'),QR=require('qrcode'),{PNG}=require('pngjs');
const root=path.resolve(__dirname,'..'),folder='.obsidian/plugins/hzlr-student-board';
const src=path.join(root,'学员工作台',folder);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'student-test-'));
const {window}=new JSDOM('<body></body>'),doc=window.document;
const notices=[],opened=[],clipboard=[],stack=[];
const sample=require('../examples/note.json');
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
  '\nreturn {Board,loadExample,phase,parse,format,photos,day,sha,publicFields,codeKey,readCode,widget,checkedCode,'+
  'target,fingerprint,releaseCode,syncOne,exportFolder,inject:(phone,send,cast,sessionMock,download)=>{'+
  'usbDevice=phone;transferAlbum=send;mirror=cast;session=sessionMock;lark=download}}')(
  deps,{}, {clipboard:{writeText:s=>clipboard.push(s)}},URLstub);
const board=new api.Board({app:{vault}},plugin),page=board.contentEl;
const card=()=>page.querySelector('article');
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
async function main(){
  fs.mkdirSync(path.join(tmp,folder),{recursive:true});
  fs.copyFileSync(path.join(src,'offline.cjs'),path.join(tmp,folder,'offline.cjs'));
  put('00-开始使用.md','');
  assert.equal(plugin.manifest.version,'0.4.0');
  await board.onOpen();assert(page.querySelector('.hz-guide').open);
  assert(find(page,'＋ 普通笔记'));assert(find(page,'载入练习稿'));pass('new vault onboarding');
  await click(page,'载入练习稿');
  assert.equal(read('P001').title,sample.title);
  const pics=await api.photos(vault,file('P001'),read('P001'));
  assert.deepEqual(pics.map(p=>p.hash),images.map(api.sha));pass('embedded practice content and image order');
  assert.equal(await api.loadExample(board),file('P001'));pass('repeat practice keeps one draft');
  assert(!modal().querySelector('details').open);
  await choose([0]);assert.match(modal().textContent,/第 3 张与第 1 张相同/);
  assert.equal(modal().querySelectorAll('.hz-pic').length,2);pass('duplicate of saved image skipped');
  board.cloud={url:'https://test.feishu.cn/base/demo?table=tblA',key:'local'};
  await click(modal(),'保存并传图');await current().ready;
  assert.equal(reads+calls,0);assert(!find(card(),'同步飞书'));assert(!find(card(),'登记发布结果'));
  assert(find(modal(),'导出文件夹'));pass('P001 skips cloud and does not auto-send');
  const send=()=>find(modal(),'传到手机相册'),cast=()=>find(modal(),'打开电脑投屏');
  assert(send().disabled&&cast().disabled);
  denied=true;await click(modal(),'检测 USB');assert(send().disabled);assert.match(modal().textContent,/未授权/);
  denied=false;await click(modal(),'检测 USB');assert(send().disabled);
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
  current().close();await click(card(),'完成练习');await click(modal(),'标记练习完成');
  assert.equal(read('P001').status,'练习完成');assert(find(page,'已发布  0'));assert(!page.querySelector('.hz-guide').open);
  pass('practice does not count as a post');
  board.cloud={};await click(page,'＋ 普通笔记');assert(file('001'));
  form()[0].value='first';await click(modal(),'存为草稿');
  assert.equal(read('001').status,'草稿');assert(find(card(),'继续编辑'));pass('first regular number and resume draft');
  query('first');await click(card(),'继续编辑');form()[0].value=sample.title;form()[1].value=sample.body;
  form()[2].value=sample.tags.join(' ');form()[3].value='private prompt';
  await choose([0,1,0]);assert.match(modal().textContent,/已添加 2 张/);assert.match(modal().textContent,/第 3 张与第 1 张/);
  await click(modal(),'保存并传图');assert.match(notices.at(-1),/素材/);toggle(boxes()[1]);pass('duplicate in new batch and rights required');
  await click(modal(),'↓');assert.equal(current().data.images[0].hash,api.sha(images[1]));
  await click(modal().querySelectorAll('.hz-pic')[1],'↑');await click(modal(),'保存为待发布');
  assert.equal(board.stage,'待发布');assert.equal(board.query,'');assert(find(page,'立即传图'));assert(card().classList.contains('hz-focus'));
  pass('order, title change, search and stage locate');
  await click(page,'返回原筛选');assert.equal(board.stage,'草稿');assert.equal(board.query,'first');pass('restore previous query and stage');
  query('');await click(page,'全部  2');await click(card(),'编辑');await click(modal(),'保存并传图');await current().ready;
  assert.equal(reads,0);assert.match(modal().textContent,/iPhone/);pass('all notes to ready, offline USB and iPhone');
  await click(modal(),'导出文件夹');const exported=opened.at(-1);
  assert(exported);const dir=path.relative(tmp,exported).split(path.sep).join('/');
  const out=[...files.keys()].filter(k=>k.startsWith(dir+'/'));
  assert.deepEqual(out.map(k=>k.slice(dir.length+1)),['01.png','02.png','标题.txt','正文与话题.txt']);
  assert.equal(files.get(out[2]).bytes,sample.title);assert.equal(files.get(out[3]).bytes,clipboard[1]);
  out.slice(0,2).forEach((k,i)=>assert.deepEqual(Buffer.from(files.get(k).bytes),images[i]));
  await click(modal(),'导出文件夹');assert.notEqual(opened[1],exported);current().close();pass('portable export, no prompts and no overwrite');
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
  await click(modal(),'扫不了，改用 USB');assert(find(modal(),'检测 USB'));await click(modal(),'重新查码');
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
  await click(card(),'登记发布结果');await click(modal(),'已提交，待核实');
  assert.equal(read('001').status,'已提交，待核实');assert(find(card(),'核实结果'));
  for(const label of ['传到小红书','编辑','同步飞书','导出备稿'])assert(!find(card(),label));
  await assert.rejects(api.exportFolder(vault,f,f.bytes),/待发布/);
  await assert.rejects(api.syncOne(null,tmp,vault,f,f.bytes,t,'local',false),/不上传/);pass('pending blocks repeat actions');
  await click(card(),'核实结果');await click(modal(),'恢复待发布');assert.equal(read('001').status,'已提交，待核实');
  toggle(boxes()[1]);await click(modal(),'恢复待发布');assert.equal(read('001').status,'待发布');pass('verified failure restores ready');
  await click(card(),'登记发布结果');await click(modal(),'登记为已发布');assert.equal(read('001').status,'待发布');
  toggle(boxes()[0]);form()[0].value='2999-01-01';await click(modal(),'登记为已发布');assert.equal(read('001').status,'待发布');
  form()[0].value=api.day();form()[1].value='http://example.org';await click(modal(),'登记为已发布');
  assert.equal(read('001').status,'待发布');pass('confirmation, date and link required to be valid');
  form()[1].value='https://example.org/post';await click(modal(),'登记为已发布');
  assert.equal(read('001').published_date,api.day());assert.equal(read('001').published_url,'https://example.org/post');
  assert(find(page,'已发布  1'));assert(!find(card(),'传到小红书'));assert(!find(card(),'导出备稿'));pass('verified success hides publish actions');
  console.log('Passed:',passed);
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{window.close();fs.rmSync(tmp,{recursive:true,force:true})});
