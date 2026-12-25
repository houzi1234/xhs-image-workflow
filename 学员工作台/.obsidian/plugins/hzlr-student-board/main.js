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
class Board extends ItemView{
  getViewType(){return VIEW}
  getDisplayText(){return '图文工作台'}
  getIcon(){return 'layout-dashboard'}
  async onOpen(){this.kind='全部分类';this.stage='全部';this.query='';await this.refresh()}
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
    element(banner,'small','侯子猎人   /   学员版  0.2');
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
    this.registerView(VIEW,leaf=>new Board(leaf));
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
