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
function button(p,label,run,cls,after){
  const b=element(p,'button',label,cls);
  b.onclick=async()=>{if(b.disabled)return;b.disabled=true;
    try{await run()}catch(e){new Notice(e.message||String(e),7000)}finally{b.disabled=false;after?.()}};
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
      this.close();await this.refresh();
      const nextAction=data.status==='待发布'&&d.status==='草稿'?'。下一步点这篇卡片上的「传到小红书」。':'';
      new Notice('已保存 '+d.series_id+' · '+data.status+nextAction);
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
function lark(args,cwd,body,timeout){
  const exe=process.platform==='win32'?'lark-cli.exe':'lark-cli';
  const dirs=[path.join(os.homedir(),'.local','bin'),'/opt/homebrew/bin','/usr/local/bin',
    ...(process.env.PATH||'').split(path.delimiter).filter(x=>path.isAbsolute(x))];
  const bin=dirs.map(x=>path.join(x,exe)).find(x=>fs.existsSync(x)&&fs.statSync(x).isFile());
  check(bin,'找不到 lark-cli 可执行文件，请查看飞书接入指南');
  args.push('--as','user','--profile','hzlr-student','--format','json');
  return new Promise((resolve,reject)=>{
    const child=execFile(bin,args,{cwd,windowsHide:true,timeout,maxBuffer:8*1024*1024,shell:false},(err,out)=>{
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
async function session(work,timeout=120000){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'student-sync-'));
  const call=(method,url,body,params,file)=>{
    const args=['api',method,url];
    if(body)args.push('--data','-');
    if(params)args.push('--params',JSON.stringify(params));
    if(file)args.push('--file','file='+file);
    return lark(args,dir,body,timeout);
  };
  try{return await work(call,dir)}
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
function samePhotos(fields,pics,digest){
  const tokens=tokenList(fields);
  return tokens.length===pics.length&&tokens.every(Boolean)&&fields.配图校验===digest+sha(JSON.stringify(tokens));
}
function matches(fields,want){
  return Object.entries(want).every(([k,val])=>(fields[k]??'')===val);
}
async function syncOne(call,dir,v,f,raw,t,key,pull,progress,rememberOldCode){
  const d=parse(raw,f.parent.name);
  check(d.status!=='草稿','草稿不上传');verify(v,f.parent.path,d);
  const pics=await photos(v,f,d),digest=fingerprint(pics);
  const fields={...publicFields(d),工作台标识:key,配图校验:digest};
  const row=await lookup(call,t,d.series_id,key),before=row?.fields;
  const base=tablePath(t)+'/records';
  const original=before?tokenList(before):[];
  const sameImages=before&&samePhotos(before,pics,digest);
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
  if(row){
    // A field shortcut can still return the previous attachment while the edited row is being processed.
    const codes=qrFiles(latest.fields);
    if(d.status==='待发布'&&codes.length){
      await rememberOldCode(codes.map(x=>sha(x.file_token)));
      check(await v.read(f)===raw,'本地稿件已变更，未提交记录');
    }
    await call('PUT',base+'/'+row.record_id,payload);
  }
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
        const next={...cfg,url:t.url,key:cfg.key||randomUUID()};
        await b.plugin.saveData(next);b.cloud=next;return '已核验 12 个字段并连接';
      });
      const a=element(p,'div',undefined,'hz-actions');
      button(a,'检测并连接已有表',()=>connect(false),'mod-cta');
      button(a,'新建配套数据表',()=>connect(true));
      if(cfg.url)button(a,'断开本库连接',async()=>{
        check(!b.plugin.sending,'任务进行中');const settings={key:cfg.key,oldCodes:cfg.oldCodes};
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
      return syncOne(call,dir,this.app.vault,f,raw,t,cfg.key,pull,msg=>status.textContent=msg,async hashes=>{
        const next={...cfg,oldCodes:{...cfg.oldCodes,[codeKey(t,d)]:hashes}};
        await b.plugin.saveData(next);b.cloud=next;
      });
    }),'mod-cta');
  }
}
// Only inspect this draft's own publishing fields. Never display other images or login codes.
const qrColumns=['小红书发布二维码','猎人笔记助手','小红书正式发布码','小红书发布码','小红书二维码'];
const codeKey=(t,d)=>sha(t.base+'/'+t.table+'/'+d.series_id);
function qrFiles(fields){
  return qrColumns.flatMap(k=>Array.isArray(fields[k])?fields[k]:[])
    .filter(x=>typeof x?.file_token==='string'&&/^[a-zA-Z0-9_-]+$/.test(x.file_token));
}
function qrDeadline(fields){
  const value=fields.二维码到期时间||fields.二维码有效期至;
  if(!value)return null;
  const time=/^\d{10,13}$/.test(String(value))?Number(value)*(String(value).length===10?1000:1):Date.parse(value);
  return Number.isFinite(time)?time:0;
}
async function readCode(call,dir,t,cfg,v,f,d){
  const find=()=>lookup(call,t,d.series_id,cfg.key);
  const row=await find();
  if(!row)return {reason:'这篇还没同步到飞书。'};
  const fields=row.fields;
  if(fields.发布状态!=='待发布')return {stop:'飞书里这篇已发布或状态有变化。请先核实原帖，避免重复发布。'};
  const files=qrFiles(fields);
  if(!files.length)return {reason:'这篇暂时没有发布码。'};
  if(files.length!==1)return {reason:'这篇有多个发布码，无法确定用哪一个。'};
  const token=files[0].file_token;
  if(cfg.oldCodes?.[codeKey(t,d)]?.includes(sha(token)))return {reason:'飞书还显示改稿前的旧码。'};
  const expires=qrDeadline(fields);
  if(expires!==null&&expires<=Date.now())return {reason:'发布码已到期或有效期不明确。'};
  const pics=await photos(v,f,d),digest=fingerprint(pics);
  if(!matches(fields,publicFields(d))||!samePhotos(fields,pics,digest))return {reason:'飞书里的文案或图片顺序和本地不同，已跳过旧码。'};
  const result=await lark(['base','+record-download-attachment','--base-token',t.base,'--table-id',t.table,
    '--record-id',row.record_id,'--file-token',token,'--output','./code.png'],dir,null,6000);
  const info=result.downloaded?.[0],file=path.join(dir,'code.png');
  check(result.downloaded?.length===1&&info.record_id===row.record_id&&info.file_token===token&&
    info.content_type==='image/png'&&info.size_bytes<=2*1024*1024&&fs.statSync(file).size===info.size_bytes,'发布码附件未核实');
  const bytes=fs.readFileSync(file),side=bytes.readUInt32BE(16);
  check(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&side>=64&&side<=2048&&side===bytes.readUInt32BE(20),'发布码图片不完整');
  const latest=await find(),after=latest?.fields;
  if(latest?.record_id!==row.record_id||after.发布状态!=='待发布')return {stop:'飞书中的稿件或发布状态已变，请核实后重试。'};
  if(!matches(after,publicFields(d))||!samePhotos(after,pics,digest)||qrDeadline(after)!==expires||
      !equal(qrFiles(after).map(x=>x.file_token),[token]))return {reason:'飞书正在更新本篇，请稍后重新检查。'};
  return {src:'data:image/png;base64,'+bytes.toString('base64'),expires};
}

// USB is independent of Feishu. Never start an app, tap coordinates or send input.
function androidBinary(name){
  const file=name+(process.platform==='win32'?'.exe':'');
  const dirs=[path.join(os.homedir(),'.local','bin'),'/opt/homebrew/bin','/usr/local/bin',
    path.join(os.homedir(),'Library','Android','sdk','platform-tools'),
    ...[process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT].filter(Boolean).map(p=>path.join(p,'platform-tools')),
    ...(process.env.PATH||'').split(path.delimiter)];
  for(const dir of dirs){
    if(!path.isAbsolute(dir))continue;
    const bin=path.join(dir,file);
    try{if(fs.statSync(bin).isFile())return bin}catch{}
  }
  throw Error(name==='adb'?'电脑还找不到 ADB。点「查看安装和接线说明」，装好 Android 平台工具后重启 Obsidian。':
    '电脑还找不到投屏工具 scrcpy。可以先在手机上选图，不用安装投屏工具。');
}
function adb(bin,args,timeout=15000){
  return new Promise((resolve,reject)=>{
    execFile(bin,args,{timeout,windowsHide:true,shell:false,cwd:os.tmpdir(),maxBuffer:1024*1024},
      (err,out,stderr)=>{
        if(!err)return resolve(out.trim());
        const msg=stderr||'';
        reject(Error(/unauthorized/i.test(msg)?'手机未授权，请解锁并核对 USB 调试提示':
          /more than one/i.test(msg)?'请只连接一台 USB 手机':
          /no space left/i.test(msg)?'手机剩余空间不足':
          /permission denied/i.test(msg)?'手机拒绝写入，请检查 USB 文件传输与调试权限':
          'ADB 操作未完成，请检查数据线、手机授权和可用空间，重新检测后再试'));
      });
  });
}
async function usbDevice(){
  const bin=androidBinary('adb');
  const serial=await adb(bin,['-d','get-serialno']);
  check(/^[A-Za-z0-9_.-]+$/.test(serial)&&serial!=='unknown','请只连接一台已授权的 USB 手机');
  const rows=(await adb(bin,['devices','-l'])).split(/\r?\n/).map(s=>s.trim().split(/\s+/));
  const hits=rows.filter(a=>a[0]===serial&&a[1]==='device');
  const transport=hits[0]?.find(x=>/^transport_id:\d+$/.test(x))?.split(':')[1];
  check(hits.length===1&&transport,'请更新 Android 平台工具并重新检测手机');
  const run=(...args)=>adb(bin,['-t',transport,...args],args[0]==='push'?120000:20000);
  const shell=(...args)=>run('shell',...args);
  const model=await shell('getprop','ro.product.model');
  return {bin,serial,model,transport,run,shell};
}
function samePhone(a,b){
  check(a&&a.serial===b.serial&&a.transport===b.transport,'USB 连接发生变化，请重新检测并确认设备');
}
async function transferAlbum(phone,v,f,raw,progress){
  const d=parse(raw,f.parent.name);
  check(d.status==='待发布'&&/^[ST]?\d{3,}$/.test(d.series_id),'只可传送待发布稿');
  verify(v,f.parent.path,d);
  check(await v.read(f)===raw,'稿件已变，请重新打开');
  const pics=await photos(v,f,d);
  const album='HZLR-'+d.series_id+'-'+sha(JSON.stringify(pics.map(p=>[p.name,p.hash]))).slice(0,10);
  const root='/sdcard/Pictures',final=root+'/'+album;
  const stage=root+'/.'+album+'-'+randomUUID();
  const {shell,run}=phone;
  const names=pics.map(p=>p.name).sort();
  async function verifyAlbum(folder){
    const actual=(await shell('ls','-1A',folder)).split(/\r?\n/).sort();
    check(equal(actual,names),'相册内文件数或名称不符，未覆盖。请核对 '+album);
    const sums=(await shell('sha256sum',folder+'/*')).split(/\r?\n/);
    const byName=new Map(sums.map(line=>[line.split('/').pop(),line.slice(0,64)]));
    check(pics.every(p=>p.hash===byName.get(p.name)),'手机图片与原件不符，请检查相册。不会覆盖现有文件');
  }
  await shell('mkdir','-p',root);
  const exists=(await shell('if [ -e '+final+' ]; then echo yes; else echo no; fi'));
  check(['yes','no'].includes(exists),'无法检查目标相册');
  if(exists==='no'){
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hzlr-usb-'));
    let created=false;
    try{
      await shell('mkdir',stage);created=true;
      const now=Number(await shell('date','+%s'));
      check(Number.isSafeInteger(now)&&now>0,'读取手机时间失败');
      for(let i=pics.length-1;i>=0;i--){
        const pic=pics[i],dest=stage+'/'+pic.name;
        progress('传图 '+(pics.length-i)+' / '+pics.length+' · '+pic.name);
        const bytes=Buffer.from(await v.readBinary(pic.item));
        check(sha(bytes)===pic.hash,'原图已变，请重新打开');
        const local=path.join(tmp,pic.name);
        fs.writeFileSync(local,bytes,{flag:'wx',mode:0o600});
        await run('push',local,dest);
        fs.unlinkSync(local);
        const stamp=new Date((now-i*3)*1000).toISOString().replace(/[-:T]/g,'').slice(0,14);
        await shell('TZ=UTC','touch','-t',stamp.slice(0,12)+'.'+stamp.slice(12),dest);
      }
      progress('核对手机端文件内容…');
      await verifyAlbum(stage);
      check(await v.read(f)===raw,'稿件已变，请重新打开');
      await shell('mv','-nT',stage,final);
      check((await shell('if [ -e '+stage+' ]; then echo conflict; else echo ok; fi'))==='ok','相册已被占用，请重新检测');
      created=false;
    }finally{
      fs.rmSync(tmp,{recursive:true,force:true});
      // Only remove this run’s incomplete, uniquely named staging files.
      if(created){
        try{await shell('rm','-f',...names.map(n=>stage+'/'+n));await shell('rmdir',stage)}
        catch{new Notice('传输中断，手机 Pictures 下可能留有本次隐藏临时目录')}
      }
    }
  }
  await verifyAlbum(final);
  progress('已核对文件，正在通知手机相册…');
  for(const pic of [...pics].reverse()){
    await shell('am','broadcast','--user','current','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file://'+final+'/'+pic.name);
  }
  return {album,count:pics.length,reused:exists==='yes'};
}
function mirror(plugin,phone,status){
  check(!plugin.mirrorProcess,'投屏窗口已经打开，请切换到该窗口');
  const bin=androidBinary('scrcpy');
  const args=['--serial='+phone.serial,'--no-audio','--no-power-on','--no-clipboard-autosync',
    '--shortcut-mod=lalt,lsuper','--window-title=图文工作台 · USB 手机'];
  const child=require('node:child_process').spawn(bin,args,{env:{...process.env,ADB:phone.bin},
    cwd:os.tmpdir(),shell:false,windowsHide:true,stdio:'ignore'});
  plugin.mirrorProcess=child;
  child.once('spawn',()=>status('已启动投屏进程，请在新窗口手动打开小红书。关闭投屏窗口即可断开控制。'));
  const finish=msg=>{
    if(plugin.mirrorProcess!==child)return;
    plugin.mirrorProcess=null;status(msg);new Notice(msg);
  };
  child.once('error',()=>finish('无法启动 scrcpy，请检查安装'));
  child.once('close',code=>finish(code===0?'投屏已结束':'投屏中断，请核对 scrcpy 版本、数据线和手机授权'));
}
class TransferModal extends Modal{
  constructor(board,f,raw){super(board.app);Object.assign(this,{board,f,raw,turn:0})}
  onOpen(){
    this.modalEl.classList.add('hz-modal');
    const {board,f,raw,contentEl:p}=this,v=this.app.vault,d=parse(raw,f.parent.name);
    check(d.status==='待发布','请重新打开待发布稿');verify(v,f.parent.path,d);
    this.d=d;
    const heading=element(p,'div',undefined,'hz-usb-head');
    element(heading,'small',d.series_id+'  /  '+d.images.length+' 张  /  '+(d.ai_generated?'发布时声明 AI':'核实 AI 使用情况'));
    element(heading,'h2',d.title);
    const strip=element(p,'div',undefined,'hz-usb-strip');
    d.images.forEach((x,i)=>{
      const box=element(strip,'div');picture(box,v,f.parent.path+'/'+x.path);
      element(box,'small',i===0?'01 · 封面':String(i+1).padStart(2,'0'));
    });
    this.panel=element(p,'section',undefined,'hz-transfer');
    this.panel.setAttribute('aria-live','polite');
    this.choose();
  }
  onClose(){this.turn++;clearTimeout(this.timer);this.contentEl.replaceChildren()}
  async choose(){
    const {board,f,raw,d,panel:p}=this,v=this.app.vault,turn=++this.turn;
    clearTimeout(this.timer);p.replaceChildren();
    const cfg=board.cloud;
    if(!cfg.url||!cfg.key)return this.usb('本篇可直接接线，无需配置飞书。');
    if(board.plugin.sending)return this.stop('正在同步，请完成后重新检查。');
    element(p,'p','正在检查 '+d.series_id+' 的小红书发布码…','hz-muted');
    let result;
    try{
      const t=target(cfg.url);
      result=await session((call,dir)=>readCode(call,dir,t,cfg,v,f,d),5000);
    }catch{
      result={reason:'暂时读不到发布码，请先核实这篇还没发过。'};
    }
    if(this.turn!==turn)return;
    if(result.src){
      try{
        const img=p.ownerDocument.createElement('img');
        img.alt='用小红书扫一扫打开 '+d.series_id+' 的草稿';img.src=result.src;
        await img.decode();
        // Use the local detector where available. Never submit codes to a web decoder.
        const detector=p.ownerDocument.defaultView.BarcodeDetector;
        if(detector&&(await detector.getSupportedFormats()).includes('qr_code')){
          const codes=await new detector({formats:['qr_code']}).detect(img);
          check(codes.length===1&&/^(xhsdiscover:\/\/miniapp\/|https:\/\/(?:[a-z0-9-]+\.)*(?:xiaohongshu\.com|xhslink\.com)\/)/i.test(codes[0].rawValue),'非小红书发布码');
        }
        result.img=img;
      }catch{result={reason:'无法识别本篇的小红书发布码。'}}
    }
    const unchanged=await v.read(f).then(s=>s===raw,()=>false);
    if(this.turn!==turn)return;
    p.replaceChildren();
    if(!unchanged||board.cloud!==cfg||board.plugin.sending)return this.stop('稿件或飞书设置有变化，请关闭后重新打开。');
    if(result.stop)return this.stop(result.stop);
    if(!result.img)return this.usb(result.reason);
    this.scan(result.img,result.expires);
  }
  stop(message){
    element(this.panel,'p',message,'hz-warn');
    button(this.panel,'重新检查',()=>this.choose());
  }
  scan(img,expires){
    const p=this.panel;
    const expire=()=>this.usb('发布码已到期。');
    if(expires!==null){
      const left=expires-Date.now();
      if(left<=0)return expire();
      if(left<2147483647)this.timer=setTimeout(expire,left);
    }
    const grid=element(p,'div',undefined,'hz-scan');
    grid.appendChild(img);
    const steps=element(grid,'div');
    element(steps,'h3','用小红书扫一扫');
    element(steps,'p','打开手机上的小红书，扫这里的二维码。');
    element(steps,'p','核对标题和封面，点「复制文案」→「带图打开编辑页」。粘贴文案，把首行移到标题栏。');
    element(steps,'small',(expires?'有效期至 '+new Date(expires).toLocaleString()+'。':'')+'二维码仅供本人使用。扫码不会直接发布。','hz-muted');
    const actions=element(steps,'div',undefined,'hz-actions');
    button(actions,'重新查码',()=>this.choose());
    button(actions,'扫不了，改用 USB',()=>this.usb('已切换到数据线传图。'));
    this.review(p);
  }
  review(p){
    element(p,'p','发布前核对账号、封面、图序、话题和 AI 声明。由你在小红书确认发布，成功后再登记「已发布」。','hz-muted');
  }
  usb(reason){
    clearTimeout(this.timer);this.turn++;
    const {board,f,raw,panel:p,d}=this,v=this.app.vault;
    p.replaceChildren();
    const hint=element(p,'div',undefined,'hz-transfer-route');
    element(hint,'strong','用 USB 传到安卓手机');
    element(hint,'span',reason,'hz-muted');
    if(board.cloud.url&&board.cloud.key)button(hint,'重新查码',()=>{check(!board.plugin.usbBusy,'请等传图完成');return this.choose()});
    element(p,'h3','1　连接并确认手机');
    const device=element(p,'div','用数据线连接一台安卓手机，解锁后点「检测 USB」。','hz-muted');
    const help=element(p,'details',undefined,'hz-usb-help');
    element(help,'summary','第一次连接或检测不到手机');
    element(help,'p','电脑装好 Android 平台工具（ADB）后重启 Obsidian。用能传数据的线连接手机，在手机「开发者选项」打开 USB 调试。只在自己信任的电脑上允许调试。');
    element(help,'p','只传图无需投屏。iPhone 可用本篇发布码，或点「导出备稿」后自行传图。');
    button(help,'查看安装和接线说明',async()=>{
      await this.app.workspace.openLinkText(ENTRY+'#第一次连接','',true);
      this.close();
    });
    const actions=element(p,'div',undefined,'hz-actions');
    let pinned;
    const consent=tick(p,'已核对手机，同意传送本篇原图或在电脑上显示并控制手机屏幕',false);
    consent.disabled=true;
    const status=element(p,'div','图片会复制到手机相册，原图可能带有定位信息。','hz-usb-status');
    const output=element(p,'div',undefined,'hz-usb-result');
    const show=msg=>status.textContent=msg;
    const busy=async job=>{
      check(!board.plugin.usbBusy,'有 USB 操作正在进行');
      board.plugin.usbBusy=true;update();
      try{await job()}catch(e){
        pinned=null;consent.checked=false;device.textContent='请检查连接，再点「检测 USB」。';
        show(e.message);help.open=true;
      }finally{board.plugin.usbBusy=false}
    };
    const connected=async()=>{
      check(pinned&&consent.checked,'请先检测并确认设备');
      const phone=await usbDevice();samePhone(pinned,phone);
      check(await v.read(f)===raw,'稿件有变化，请重新打开');
      return phone;
    };
    const detect=button(actions,'检测 USB',()=>busy(async()=>{
      pinned=null;consent.checked=false;device.textContent='检测中…';output.textContent='';
      try{pinned=await usbDevice()}finally{device.textContent=pinned?'已识别 · '+pinned.model+' · 尾号 '+pinned.serial.slice(-4):'未连接'}
      help.open=false;show('核对上方机型和尾号，勾选后点「传到手机相册」。');
    }),'mod-cta',update);
    const send=button(actions,'传到手机相册',()=>busy(async()=>{
      const phone=await connected();output.textContent='';
      const r=await transferAlbum(phone,v,f,raw,show);
      output.textContent=(r.reused?'复用已核对的相册':'已传图并核对')+' · '+r.album+' · '+r.count+' 张';
      show('图片已到手机，还没发布。请在小红书选择下方相册。');
      nextStep.open=true;
    }),'mod-cta',update);
    const cast=button(actions,'打开电脑投屏',()=>busy(async()=>mirror(board.plugin,await connected(),show)),'',update);
    function update(){
      const busy=!!board.plugin.usbBusy;
      detect.disabled=busy;consent.disabled=busy||!pinned;
      send.disabled=cast.disabled=consent.disabled||!consent.checked;
      detect.classList.toggle('mod-cta',!pinned);send.classList.toggle('mod-cta',!!pinned);
    }
    consent.onchange=update;update();
    const nextStep=element(p,'details',undefined,'hz-usb-next');
    element(nextStep,'summary','2　在小红书选图、填文案');
    element(nextStep,'div','手机点「＋」，从刚传好的相册按上方顺序选图，第一张做封面。也可以打开电脑投屏操作。','hz-muted');
    const text=d.body+(d.tags.length?'\n\n'+d.tags.map(x=>'#'+x).join(' '):'');
    element(nextStep,'pre',text,'hz-usb-copy');
    const copy=element(nextStep,'div',undefined,'hz-actions');
    const paste=process.platform==='darwin'?'左 Command + V':'左 Alt + V';
    for(const [label,value] of [['标题',d.title],['正文与话题',text]]){
      button(copy,'复制'+label,async()=>{
        check(await v.read(f)===raw,'稿件有变化，请重新打开');
        await navigator.clipboard.writeText(value);
        new Notice(label+'已复制。点击投屏中的对应输入框，按 '+paste);
      });
    }
    element(nextStep,'p','使用投屏时，逐项复制到电脑剪贴板，再点投屏里的对应输入框按 '+paste+'。','hz-muted');
    this.review(nextStep);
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
    element(banner,'small','侯子猎人   /   学员版  '+this.plugin.manifest.version);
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
        if(d.status==='待发布'){
          button(a,'导出备稿',()=>exportNote(v,f));
          button(a,'传到小红书',async()=>new TransferModal(this,f,await v.read(f)).open(),'mod-cta');
        }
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
  onunload(){this.mirrorProcess?.kill()}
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
