// Check both installers without opening real applications, selecting a live directory or writing a test file.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync(process.argv[2],'utf8');
const companion=html.includes('data-companion data-wb-start>');
const open=()=>{
  const w=new JSDOM(html,{url:'file:///D:/class/guide.html',runScripts:'outside-only'}).window;
  const el=id=>w.document.getElementById(id);
  w.scrollTo=()=>{};
  let copied;
  w.document.execCommand=()=>{copied=w.document.activeElement.value;return true};
  Object.defineProperties(el('teacher'),{complete:{value:true},naturalWidth:{value:640}});
  w.eval(w.document.querySelector('script').textContent);
  const step=async id=>el(id||'next').onclick();
  const to=async name=>{
    const target=w.document.querySelector('[data-to="'+name+'"]');
    assert(target,name);await el('panel').onclick({target});
  };
  const heading=re=>assert.match(el('heading').textContent,re);
  return {w,el,step,to,heading,paste:()=>copied};
};
(async()=>{
 const {w,el,step,to,heading,paste}=open();
 if(!companion){await to('wbStart');assert.equal(paste(),'D:\\class')}
 else assert(!el('path')&&!paste());
 heading(/WorkBuddy/);await step();heading(/权限/);await step();
 const ticket=paste().match(/WB-(\d{8})\.txt/)[1];
 assert(!paste().includes('class'));assert(paste().includes('只读取'));
 await to('wbIssues');await to('wbRead');heading(/文件夹/);
 await to('wbAllow');heading(/确认/);await step();heading(/测试文件/);
 assert(el('next').hidden);
 await to('wbIssues');await to('wbWrite');heading(/work/);
 await to('wbSystem');
 for(const [os,title,after] of [['Mac',/Mac/,/工作台所在/],['Windows',/Windows/,/被拦截的应用/]]){
   const target=[...w.document.querySelectorAll('[data-kind=os]')].find(b=>b.textContent===os);
   await el('panel').onclick({target});await step();heading(title);await step();heading(after);
   el('back').click();el('back').click();
 }
 el('back').click();await step();heading(/权限/);
 w.document.execCommand=()=>false;await step();
 assert(el('fallback').open);
 assert(!el('where').value.includes('WB-'+ticket+'.txt'));
 const code=el('where').value.match(/WB-(\d{8})\.txt/)[1];
 await step();heading(/测试文件/);await step('pause');
 const paused=el('pauseValue').textContent;
 await step('continue');assert(el('panel').textContent.includes(code));
 const again=open();again.el('resumeCode').value=paused;await again.step('load');
 again.heading(/权限/);assert(!again.paste());again.w.close();
 const input=el('wbFile');
 let done;
 Object.defineProperty(input,'files',{value:[{name:'WB-'+code+'.txt',size:48,text:()=>new Promise(r=>done=r)}]});
 const pending=input.onchange();el('skip').click();heading(/存到电脑/);
 done(code+'\n横图怎么排成竖版封面');await pending;heading(/存到电脑/);
 el('back').click();heading(/测试文件/);assert(el('next').hidden);
 await to('wbIssues');await to('gpt');heading(/助手/);el('back').click();await to('wbAllow');await step();heading(/测试文件/);
 w.close();
 console.log('WorkBuddy OK:',companion?'standalone':'integrated','authorization, Windows/Mac, fresh proof, pause, read failure, skip and return');
})().catch(e=>{console.error(e);process.exitCode=1});
