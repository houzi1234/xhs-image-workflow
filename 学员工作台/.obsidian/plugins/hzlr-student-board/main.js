'use strict';
const {Plugin, ItemView, Modal, Notice, parseYaml, stringifyYaml, TFolder} = require('obsidian');
const VIEW='hzlr-student-board', ROOT='图文稿件';
const TYPES={'普通笔记':'','模板笔记':'T','商单':'S'};
const STATES=['草稿','待发布','已发布'];
const ENTRY='00-开始使用.md';
const day=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
function check(ok,msg){if(!ok)throw Error(msg)}
function element(parent,tag,txt,cls){
  const n=parent.ownerDocument.createElement(tag);
  if(txt!==undefined)n.textContent=txt;
  if(cls)n.className=cls;
  parent.appendChild(n);return n;
}
function button(p,label,run,cls){
  const b=element(p,'button',label,cls);
  b.onclick=async()=>{if(b.disabled)return;b.disabled=true;
    try{await run()}catch(e){new Notice(e.message||String(e),7000)}finally{b.disabled=false}};
  return b;
}
function select(p,options,value,change){
  const s=element(p,'select');
  options.forEach(t=>{element(s,'option',t).value=t});
  s.value=value;s.onchange=()=>change(s.value);return s;
}
function field(p,label,value,long=false){
  const l=element(p,'label',label,'hz-field');
  const f=element(l,long?'textarea':'input');f.value=value||'';return f;
}
function tick(p,label,value){
  const l=element(p,'label',undefined,'hz-check');
  const f=element(l,'input');f.type='checkbox';f.checked=!!value;
  element(l,'span',label);return f;
}
function picture(p,v,path){
  const f=v.getAbstractFileByPath(path);
  if(!f){element(p,'span','原图缺失','hz-warn');return}
  const img=element(p,'img');img.alt='配图预览';img.loading='lazy';img.src=v.getResourcePath(f);
}
function blank(type,id){
  return {series_id:id,publish_category:type,status:STATES[0],title:'',tags:[],ai_generated:false,
    rights_confirmed:false,published_date:'',published_url:'',body:'',prompt:'',images:[]};
}
const media=/^images\/[a-zA-Z0-9_-]+\.(png|jpe?g)$/i;
function format(d){
  const {body,prompt,images,...meta}=d;
  meta.images=images.map(x=>x.path);
  const pieces=[body,prompt,...images.map(x=>x.prompt)];
  check(pieces.every(s=>!/^## (正文|通用提示词|配图|图 \d+)\s*$/m.test(s)),'正文或提示词与工作台小标题重复，请调整标题');
  let out='---\n'+stringifyYaml(meta).trimEnd()+'\n---\n\n## 正文\n'+body+'\n\n## 通用提示词\n'+prompt+'\n\n## 配图\n';
  images.forEach((x,i)=>{out+='\n## 图 '+(i+1)+'\n![]('+x.path+')\n'+x.prompt+'\n'});
  return out;
}
function parse(raw,id){
  const s=raw.replace(/\r\n/g,'\n');
  const m=s.match(/^---\n([\s\S]*?)\n---\s*?\n+## 正文\n([\s\S]*?)\n## 通用提示词\n([\s\S]*?)\n## 配图\n([\s\S]*)$/);
  check(m,'稿件结构已变动，请检查小标题');
  const d=parseYaml(m[1]);
  check(d&&d.series_id===id && Object.hasOwn(TYPES,d.publish_category) && id.replace(/\d+$/,'')===TYPES[d.publish_category] &&
    STATES.includes(d.status)&&Array.isArray(d.images)&&Array.isArray(d.tags)&&typeof d.title==='string'&&
    typeof d.rights_confirmed==='boolean'&&typeof d.ai_generated==='boolean','请检查稿件属性和编号');
  d.body=m[2].trim();d.prompt=m[3].trim();
  const parts=m[4].split(/^## 图 \d+\n/m);
  check(!parts.shift().trim()&&parts.length===d.images.length,'请用工作台调整配图');
  d.images=d.images.map((path,i)=>{
    const a=parts[i].match(/^!\[\]\(([^)]+)\)\n([\s\S]*)$/);
    check(media.test(path)&&a&&a[1]===path,'配图路径不匹配，请核对原稿');
    return {path,prompt:a[2].trim()};
  });
  return d;
}
function next(v,type){
  const prefix=TYPES[type];
  let max=0;
  for(const f of v.getAllLoadedFiles()){
    const m=f.path.match(/^图文稿件\/([ST]?)(\d{3,})$/);
    if(m&&m[1]===prefix)max=Math.max(max,Number(m[2]));
  }
  return prefix+String(max+1).padStart(3,'0');
}
async function folder(v,p){
  const f=v.getAbstractFileByPath(p);
  if(!f)await v.createFolder(p);
  else check(f instanceof TFolder,'目录被同名文件占用');
}
async function create(v,type){
  check(v.getAbstractFileByPath(ENTRY),'请单独打开学员工作台库');
  await folder(v,ROOT);
  const id=next(v,type), base=ROOT+'/'+id;
  await v.createFolder(base);
  return v.create(base+'/稿件.md',format(blank(type,id)));
}
function verify(v,base,d){
  check(d.title.trim()&&d.body.trim()&&d.images.length,'请补齐标题、正文和配图');
  check(d.rights_confirmed,'请先核实素材使用权');
  for(const x of d.images)check(media.test(x.path)&&v.getAbstractFileByPath(base+'/'+x.path),'找不到配图 '+x.path);
}
async function exportNote(v,f){
  const d=parse(await v.read(f),f.parent.name);
  check(d.status==='待发布','先保存为待发布，已发布稿不能重复备稿');
  verify(v,f.parent.path,d);
  const {title,body,tags,ai_generated,rights_confirmed}=d;
  const out={title,body,tags,ai_generated,rights_confirmed,images:d.images.map(x=>x.path)};
  let i=1,path;
  do {path=f.parent.path+'/note'+(i===1?'':'-'+i)+'.json';i++}while(await v.adapter.exists(path));
  await v.create(path,JSON.stringify(out,null,2)+'\n');
  new Notice('已导出 '+path+'，尚未发布。',8000);
}
class Editor extends Modal{
  constructor(app,f,raw,refresh){super(app);this.file=f;this.raw=raw;this.refresh=refresh;this.data=parse(raw,f.parent.name)}
  onOpen(){
    const v=this.app.vault,f=this.file,d=this.data,p=this.contentEl,base=f.parent.path;
    this.modalEl.classList.add('hz-modal');
    element(p,'h2',d.series_id+' · '+d.publish_category);
    const title=field(p,'标题',d.title);
    const body=field(p,'正文',d.body,true);body.rows=5;
    const tags=field(p,'话题 · 用空格分开',d.tags.join(' '));
    const prompt=field(p,'通用提示词 · 不导入发布稿',d.prompt,true);
    element(p,'h3','配图与逐图提示词');
    element(p,'p','首张为封面。拖动缩略图或用箭头调序。移出列表会保留原文件。','hz-muted');
    const list=element(p,'div');let drag=-1;
    const move=(from,to)=>{
      if(from<0||from>=d.images.length||to<0||to>=d.images.length||from===to)return;
      d.images.splice(to,0,d.images.splice(from,1)[0]);render();
    };
    function render(){
      list.replaceChildren();
      d.images.forEach((x,i)=>{
        const row=element(list,'div',undefined,'hz-pic');
        const thumb=element(row,'div');thumb.draggable=true;
        if(x.file){const img=element(thumb,'img');img.src=x.url;img.alt='新配图'}
        else picture(thumb,v,base+'/'+x.path);
        thumb.ondragstart=e=>{drag=i;e.dataTransfer.setData('text/plain',String(i))};
        thumb.ondragend=()=>{drag=-1};
        row.ondragover=e=>{if(drag>=0)e.preventDefault()};
        row.ondrop=e=>{e.preventDefault();move(drag,i);drag=-1};
        const inp=field(row,i===0?'01 · 封面':'配图 '+(i+1),x.prompt,true);
        inp.oninput=()=>{x.prompt=inp.value};
        const buttons=element(row,'div',undefined,'hz-actions');
        button(buttons,'↑',()=>move(i,i-1));button(buttons,'↓',()=>move(i,i+1));
        button(buttons,'移出',()=>{if(x.url)URL.revokeObjectURL(x.url);d.images.splice(i,1);render()});
      });
    }
    render();
    const picker=element(p,'input');picker.type='file';picker.multiple=true;picker.accept='image/png,image/jpeg';
    const ai=tick(p,'包含 AI 生成或编辑内容',d.ai_generated);
    const rights=tick(p,'已核实全部素材的使用及发布权限',d.rights_confirmed);
    picker.onchange=()=>{
      for(const file of picker.files){
        const ext=file.name.split('.').pop().toLowerCase();
        if(!/^(png|jpe?g)$/.test(ext)||!['image/png','image/jpeg'].includes(file.type)){new Notice('仅支持 PNG、JPEG');continue}
        d.images.push({path:'images/'+crypto.randomUUID()+'.'+ext,prompt:'',file,url:URL.createObjectURL(file)});
        rights.checked=false;
      }
      picker.value='';render();
    };
    const line=element(p,'div',undefined,'hz-actions');element(line,'strong','状态');
    const state=select(line,STATES,d.status,update);
    const date=field(p,'实际发布日期',d.published_date);date.type='date';
    const link=field(p,'作品链接（选填）',d.published_url);
    const confirmed=tick(p,'我已在小红书核实发布成功',false);
    function update(){
      const done=state.value==='已发布';
      for(const n of [date,link,confirmed])n.parentElement.hidden=!done;
      if(done&&!date.value)date.value=day();
    }
    update();
    const actions=element(p,'div',undefined,'hz-actions');
    const save=async()=>{
      const data={...d,title:title.value.trim(),body:body.value.trim(),prompt:prompt.value.trim(),
        tags:[...new Set(tags.value.split(/[\s#＃]+/).filter(Boolean))],status:state.value,
        ai_generated:ai.checked,rights_confirmed:rights.checked};
      check(data.title,'请填写标题');
      if(data.status==='已发布'){
        check(confirmed.checked&&date.value&&date.value<=day(),'请核实发布结果及实际日期');
        data.published_date=date.value;data.published_url=link.value.trim();
      }
      if(data.status!=='草稿')check(data.body&&data.images.length&&data.rights_confirmed,'请补齐正文、配图并确认授权');
      const result=format(data);parse(result,d.series_id);
      check(await v.read(f)===this.raw,'稿件已变更，请重新打开');
      if(data.images.some(x=>x.file))await folder(v,base+'/images');
      for(const x of data.images){
        if(x.file){await v.createBinary(base+'/'+x.path,await x.file.arrayBuffer());delete x.file}
      }
      if(data.status!=='草稿')verify(v,base,data);
      await v.process(f,current=>{check(current===this.raw,'稿件被其他程序修改，未覆盖');return result});
      this.close();await this.refresh();new Notice('已保存 '+d.series_id+' · '+data.status);
    };
    button(actions,'保存稿件',save,'mod-cta');
    button(actions,'取消',()=>this.close());
    element(p,'small','请先保存再关闭。这里仅记录进度，不会投稿。','hz-muted');
  }
  onClose(){this.data.images.forEach(x=>{if(x.url)URL.revokeObjectURL(x.url)});this.contentEl.replaceChildren()}
}
// V0.3 · Desktop only. Local credentials belong to the dedicated CLI profile.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFile}=require('node:child_process');
const {createHash,randomUUID}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
const cols=['编号','分类','标题','正文','标签','配图','AI声明','发布状态','发布日期','作品链接','工作台标识','配图校验'];
const schema=cols.map(field_name=>({field_name,type:field_name==='配图'?17:1}));
function target(value,needTable=true){
  let u;try{u=new URL(value.trim())}catch{throw Error('请粘贴飞书多维表格的完整链接')}
  const base=u.pathname.match(/^\/base\/([a-zA-Z0-9]+)\/?$/)?.[1];
  const table=needTable?u.searchParams.get('table'):'';
  check(u.protocol==='https:'&&/^[a-z0-9-]+\.feishu\.cn$/.test(u.hostname)&&!u.port&&!u.username&&!u.password&&base,
    '仅支持 https://企业域名.feishu.cn/base/… 直链，请勿粘贴知识库或分享短链');
  check(!needTable||/^tbl[a-zA-Z0-9]+$/.test(table),'请打开对应数据表，复制带 table 参数的链接');
  return {base,table,url:u.origin+'/base/'+base+(table?'?table='+table:'')};
}
function cliCall(method,api,body,params,cwd,file){
  const exe=process.platform==='win32'?'lark-cli.exe':'lark-cli';
  const dirs=[path.join(os.homedir(),'.local','bin'),'/opt/homebrew/bin','/usr/local/bin',
    ...(process.env.PATH||'').split(path.delimiter).filter(x=>path.isAbsolute(x))];
  const bin=dirs.map(x=>path.join(x,exe)).find(x=>fs.existsSync(x)&&fs.statSync(x).isFile());
  check(bin,'找不到 lark-cli 可执行文件，请查看飞书接入指南');
  const args=['api',method,api,'--as','user','--profile','hzlr-student','--format','json'];
  if(body)args.push('--data','-');
  if(params)args.push('--params',JSON.stringify(params));
  if(file)args.push('--file','file='+file);
  return new Promise((resolve,reject)=>{
    const child=execFile(bin,args,{cwd,windowsHide:true,timeout:120000,maxBuffer:8*1024*1024,shell:false},(err,out)=>{
      try{
        const x=JSON.parse(out);
        if(err||x.ok===false||Number(x.code||0)!==0){
          const code=String(x.code||x.error?.code||x.error?.type||'CLI').replace(/[^a-zA-Z_0-9-]/g,'').slice(0,36);
          return reject(Error('飞书请求未通过（'+code+'），请检查学员身份、权限和目标链接，先核对远端记录再重试'));
        }
        resolve(x.data?.data??x.data??x);
      }catch{reject(Error('飞书 CLI 没有返回有效结果，请检查网络、登录与版本。结果不明时先查看飞书'))}
    });
    child.stdin.on('error',()=>{});child.stdin.end(body?JSON.stringify(body):'');
  });
}
async function session(work){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'student-sync-'));
  try{return await work((method,url,body,params,file)=>cliCall(method,url,body,params,dir,file),dir)}
  finally{fs.rmSync(dir,{recursive:true,force:true})}
}
const tables=t=>'/open-apis/bitable/v1/apps/'+t.base+'/tables';
const tablePath=t=>tables(t)+'/'+t.table;
async function configure(call,value,init){
  let t=target(value,!init);
  if(init){
    const result=await call('POST',tables(t),{table:{name:'学员图文发布表',default_view_name:'全部稿件',fields:schema}});
    check(/^tbl[a-zA-Z0-9]+$/.test(result.table_id),'请检查飞书内是否已建表，勿重复创建');
    t=target(t.url+'?table='+result.table_id);
  }
  const data=await call('GET',tablePath(t)+'/fields',null,{page_size:100});
  const missing=schema.filter(col=>!data.items?.some(x=>x.field_name===col.field_name&&x.type===col.type));
  check(!missing.length,'请检查字段及类型：'+missing.map(x=>x.field_name).join('、'));
  return t;
}
async function lookup(call,t,id,key){
  check(/^[ST]?\d{3,}$/.test(id),'稿件编号无效');
  const response=await call('GET',tablePath(t)+'/records',null,{filter:'CurrentValue.[编号]="'+id+'"',page_size:2});
  check(Array.isArray(response.items)||response.total===0||response.has_more===false,'无法确认飞书记录列表，未写入');
  const rows=response.items||[];
  check(!response.has_more&&rows.length<2,'飞书有多个同号稿件，未写入');
  const row=rows[0];
  if(row)check(/^rec[a-zA-Z0-9]+$/.test(row.record_id)&&row.fields.编号===id&&row.fields.工作台标识===key,
    '此编号已被其他工作台或未绑定记录占用，未覆盖');
  return row;
}
async function photos(v,f,d){
  const list=[],seen=new Set();
  for(const [i,x] of d.images.entries()){
    const item=v.getAbstractFileByPath(f.parent.path+'/'+x.path);
    check(item&&item.stat.size<=20*1024*1024,'配图缺失或超过 20 MB');
    const b=Buffer.from(await v.readBinary(item));
    const ext=x.path.split('.').pop().toLowerCase();
    check(ext==='png'?b.subarray(0,8).toString('hex')==='89504e470d0a1a0a':b.subarray(0,3).toString('hex')==='ffd8ff','图片格式不符');
    const hash=sha(b);check(!seen.has(hash),'发现重复配图，请先移出重复项');seen.add(hash);
    list.push({hash,item,name:String(i+1).padStart(2,'0')+'.'+ext});
  }
  return list;
}
const tokenList=fields=>(fields.配图||[]).map(x=>x.file_token);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fingerprint=pics=>sha(JSON.stringify(pics.map(x=>x.hash)));
function publicFields(d){
  return {编号:d.series_id,分类:d.publish_category,标题:d.title,正文:d.body,标签:d.tags.map(x=>'#'+x).join(' '),
    AI声明:d.ai_generated?'涉及 AI':'未使用 AI'};
}
function matches(fields,want){
  return Object.entries(want).every(([k,val])=>(fields[k]??'')===val);
}
async function syncOne(call,dir,v,f,raw,t,key,pull,progress){
  const d=parse(raw,f.parent.name);
  check(d.status!=='草稿','草稿不上传');verify(v,f.parent.path,d);
  const pics=await photos(v,f,d),digest=fingerprint(pics);
  const fields={...publicFields(d),工作台标识:key,配图校验:digest};
  const row=await lookup(call,t,d.series_id,key),before=row?.fields;
  const base=tablePath(t)+'/records';
  const original=before?tokenList(before):[];
  const sameImages=before?.配图校验===digest+sha(JSON.stringify(original))&&original.length===pics.length&&original.every(Boolean);
  if(sameImages)fields.配图校验=before.配图校验;
  if(pull){
    check(row&&d.status==='待发布'&&before.发布状态==='已发布','需本地待发布、飞书已发布且同号');
    check(matches(before,fields)&&sameImages,'云端稿件内容或图序与本地不符，请先人工核对');
    const date=before.发布日期,url=before.作品链接||'';
    check(/^\d{4}-\d\d-\d\d$/.test(date)&&date<=day()&&Number.isFinite(Date.parse(date))&&
      new Date(date).toISOString().slice(0,10)===date,'飞书发布日期应为有效的 YYYY-MM-DD');
    check(!url||/^https:\/\/[^\s]+$/.test(url),'作品链接须为 HTTPS 或留空');
    const result=format({...d,status:'已发布',published_date:date,published_url:url});
    await v.process(f,s=>{check(s===raw,'本地稿件已变更，请重试');return result});
    return '已回填发布状态和日期';
  }
  Object.assign(fields,{发布状态:d.status,发布日期:d.status==='已发布'?d.published_date:'',
    作品链接:d.status==='已发布'?d.published_url:''});
  if(row){
    if(matches(before,fields)&&sameImages)return '飞书内容一致，无需重复上传';
    check(before.发布状态==='待发布','飞书状态已变化，未覆盖。若已发布，请使用回填');
  }
  const tokens=[];
  if(!sameImages){
    for(const [i,p] of pics.entries()){
      progress('正在上传配图 '+(i+1)+' / '+pics.length);
      const b=Buffer.from(await v.readBinary(p.item));check(sha(b)===p.hash,'图片已变更');
      const local=path.join(dir,p.name);fs.writeFileSync(local,b,{flag:'wx',mode:0o600});
      const result=await call('POST','/open-apis/drive/v1/medias/upload_all',
        {file_name:p.name,parent_type:'bitable_image',parent_node:t.base,size:String(b.length)},null,p.name);
      fs.unlinkSync(local);
      check(result.file_token,'上传失败，未提交稿件');tokens.push(result.file_token);
    }
  }else tokens.push(...original);
  progress('核对记录与配图顺序…');
  const latest=await lookup(call,t,d.series_id,key);
  check(latest?.record_id===row?.record_id&&(!row||(matches(latest.fields,Object.fromEntries(cols.filter(k=>k!=='配图').map(k=>[k,before[k]??''])))&&
    equal(tokenList(latest.fields),original))),'飞书记录已变化，请核对后重试');
  check(await v.read(f)===raw,'本地稿件已变更，未提交记录');
  fields.配图校验=digest+sha(JSON.stringify(tokens));
  const payload={fields:{...fields,配图:tokens.map(file_token=>({file_token}))}};
  if(row)await call('PUT',base+'/'+row.record_id,payload);
  else await call('POST',base,payload);
  const actual=await lookup(call,t,d.series_id,key);
  check(actual&&matches(actual.fields,fields)&&equal(tokenList(actual.fields),tokens),
    '飞书回读未确认，请先检查表格，勿立即重复操作');
  return (row?'已更新':'已新增')+'并核验 '+d.series_id+' · '+tokens.length+' 张图';
}
class CloudModal extends Modal{
  constructor(board,f,raw,pull=false){super(board.app);Object.assign(this,{board,f,raw,pull})}
  onOpen(){
    const p=this.contentEl,{board:b,f,raw,pull}=this;
    this.modalEl.classList.add('hz-modal');
    const cfg=b.cloud;
    element(p,'h2',!f?'飞书连接':pull?'回填发布结果':'同步到飞书');
    element(p,'p','使用本机飞书 CLI 的 hzlr-student 身份。请先核对登录账号和表格共享范围。','hz-muted');
    const status=element(p,'div',undefined,'hz-muted');
    const run=async job=>{
      check(!b.plugin.sending,'已有飞书任务，请稍等');
      b.plugin.sending=true;status.textContent='正在连接飞书…';
      try{
        const summary=await session(job);
        await b.refresh();this.close();new Notice(summary,8000);
      }catch(e){status.textContent=e.message;throw e}finally{b.plugin.sending=false}
    };
    if(!f){
      element(p,'p','首次使用请先看「00-开始使用」。粘贴你自己的飞书多维表格 /base/ 地址，不填密钥。新建会在该文档中增加一张独立数据表。');
      const input=field(p,'多维表格链接',cfg.url);
      const confirm=tick(p,'我确认在这个文档中新建学员图文发布表',false);
      const connect=init=>run(async call=>{
        if(init)check(confirm.checked,'请先确认新建数据表');
        const t=await configure(call,input.value,init);
        const next={url:t.url,key:cfg.key||randomUUID()};
        await b.plugin.saveData(next);b.cloud=next;return '已核验 12 个字段并连接';
      });
      const a=element(p,'div',undefined,'hz-actions');
      button(a,'检测并连接已有表',()=>connect(false),'mod-cta');
      button(a,'新建配套数据表',()=>connect(true));
      if(cfg.url)button(a,'断开本库连接',async()=>{
        check(!b.plugin.sending,'任务进行中');const settings={key:cfg.key};
        await b.plugin.saveData(settings);b.cloud=settings;this.close();await b.refresh();
      });
      return;
    }
    const d=parse(raw,f.parent.name);
    element(p,'h3',d.series_id+' · '+d.title);
    element(p,'p',d.status+' · '+d.images.length+' 张图片');
    element(p,'p','目标表（仅供核对）');
    const address=element(p,'code',cfg.url);address.style.overflowWrap='anywhere';
    element(p,'p',pull?'只从飞书回填已发布状态、实际日期和作品链接。不会检查真实平台回执。':
      '上传本篇编号、分类、标题、正文、话题、原始图片、AI 声明、状态、日期、作品链接及校验信息。同号待发布稿会更新，原图可能含定位信息。不上传提示词。');
    const yes=tick(p,pull?'我已在小红书核实这篇确实发布成功':'已核对接收方，允许将本篇内容及图片同步到该表',false);
    button(p,pull?'确认回填':'确认同步',()=>run(async(call,dir)=>{
      check(yes.checked,'请先核实并勾选确认');check(b.cloud===cfg,'配置已变更，请重新打开');
      const t=await configure(call,cfg.url,false);
      return syncOne(call,dir,this.app.vault,f,raw,t,cfg.key,pull,msg=>status.textContent=msg);
    }),'mod-cta');
  }
}
class Board extends ItemView{
  constructor(leaf,plugin){super(leaf);this.plugin=plugin;this.cloud={}}

  getViewType(){return VIEW}
  getDisplayText(){return '图文工作台'}
  getIcon(){return 'layout-dashboard'}
  async onOpen(){this.cloud=(await this.plugin.loadData())||{};this.kind='全部分类';this.stage='全部';this.query='';await this.refresh()}
  async refresh(){
    const p=this.contentEl,v=this.app.vault;
    const version=this.version=(this.version||0)+1;
    const rows=[],errors=[];
    const files=v.getMarkdownFiles().filter(f=>/^图文稿件\/[ST]?\d{3,}\/稿件\.md$/.test(f.path));
    for(const f of files){
      try{rows.push({f,d:parse(await v.cachedRead(f),f.parent.name)})}
      catch(e){errors.push({f,message:e.message})}
    }
    if(version!==this.version)return;
    rows.sort((a,b)=>b.f.stat.mtime-a.f.stat.mtime);
    p.replaceChildren();p.classList.add('hz-board');
    const banner=element(p,'div',undefined,'hz-banner');
    element(banner,'small','侯子猎人   /   学员版  0.3');
    element(banner,'h1','图文工作台');
    element(banner,'div','本地整理 · 本人发布');
    const edit=async f=>new Editor(this.app,f,await v.read(f),()=>this.refresh()).open();
    const createRow=element(p,'div',undefined,'hz-actions');
    for(const type of Object.keys(TYPES)){
      button(createRow,'＋ '+type,async()=>{
        const f=await create(v,type);this.query='';this.kind='全部分类';this.stage='全部';
        await this.refresh();await edit(f);
      },type==='普通笔记'?'mod-cta':'');
    }
    button(createRow,this.cloud.url?'飞书设置 · 已配置':'连接飞书',()=>new CloudModal(this).open());
    button(createRow,'刷新',()=>this.refresh());
    button(createRow,'使用说明',()=>this.app.workspace.getLeaf('tab').openFile(v.getAbstractFileByPath(ENTRY)));
    const counts=element(p,'div',undefined,'hz-counts');
    const tools=element(p,'div',undefined,'hz-actions');
    const cards=element(p,'div',undefined,'hz-cards');
    const draw=()=>{
      const category=rows.filter(({d})=>this.kind==='全部分类'||this.kind===d.publish_category);
      counts.replaceChildren();
      for(const st of ['全部',...STATES]){
        const n=category.filter(({d})=>st==='全部'||d.status===st).length;
        button(counts,st+'  '+n,()=>{this.stage=st;draw()},this.stage===st?'hz-current':'');
      }
      cards.replaceChildren();
      for(const {f,d} of category){
        if(this.stage!=='全部'&&this.stage!==d.status)continue;
        if(![d.series_id,d.title,d.body,d.tags.join(' '),d.prompt,...d.images.map(x=>x.prompt)].join(' ').toLowerCase().includes(this.query.toLowerCase()))continue;
        const c=element(cards,'article',undefined,'hz-note');
        const cover=element(c,'div',undefined,'hz-cover');
        if(d.images.length)picture(cover,v,f.parent.path+'/'+d.images[0].path);
        else element(cover,'strong',d.series_id);
        const info=element(c,'div',undefined,'hz-info');
        element(info,'small',d.series_id+' · '+d.publish_category+' · '+d.status);
        element(info,'h3',d.title||'未命名草稿');
        element(info,'div',d.images.length+' 张配图'+(d.status==='已发布'?' · '+d.published_date:''),'hz-muted');
        const a=element(info,'div',undefined,'hz-actions');
        if(this.cloud.url&&this.cloud.key&&d.status!=='草稿'){
          const start=async pull=>new CloudModal(this,f,await v.read(f),pull).open();
          button(a,'同步飞书',()=>start(false));
          if(d.status==='待发布')button(a,'回填状态',()=>start(true));
        }
        button(a,'编辑',()=>edit(f));button(a,'原稿',()=>this.app.workspace.getLeaf('tab').openFile(f));
        if(d.status==='待发布')button(a,'导出备稿',()=>exportNote(v,f),'mod-cta');
      }
      if(!cards.children.length)element(cards,'p',rows.length?'没有符合条件的稿件。':'从上方选择分类，新建第一篇稿件。','hz-muted');
    };
    select(tools,['全部分类',...Object.keys(TYPES)],this.kind,x=>{this.kind=x;draw()});
    const search=element(tools,'input');search.type='search';search.placeholder='查编号、标题、正文、话题或提示词';search.value=this.query;
    search.oninput=()=>{this.query=search.value.trim();draw()};
    draw();
    errors.forEach(({f,message})=>button(p,'查看异常稿件 '+f.parent.name+' · '+message,()=>this.app.workspace.getLeaf('tab').openFile(f),'hz-warn'));
  }
}
module.exports=class StudentBoard extends Plugin{
  async onload(){
    this.registerView(VIEW,leaf=>new Board(leaf,this));
    const show=async()=>{
      const {workspace,vault}=this.app;
      if(!vault.getAbstractFileByPath(ENTRY)){new Notice('请将学员工作台文件夹作为独立仓库打开');return}
      let leaf=workspace.getLeavesOfType(VIEW)[0];
      if(!leaf){leaf=workspace.getLeaf('tab');await leaf.setViewState({type:VIEW,active:true})}
      await workspace.revealLeaf(leaf);
      if(leaf.view instanceof Board)await leaf.view.refresh();
    };
    this.addRibbonIcon('layout-dashboard','打开图文工作台',show);
    this.addCommand({id:'show-board',name:'打开图文工作台',callback:show});
    this.app.workspace.onLayoutReady(()=>{if(this.app.vault.getAbstractFileByPath(ENTRY))show()});
  }
};
