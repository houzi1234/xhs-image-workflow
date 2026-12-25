'use strict';
// Local packaging for full-canvas PNGs or one opaque PNG with a binary selection.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const {parseArgs} = require('node:util');
const sharp = require('sharp');
const psd = require('ag-psd');
const PptxGenJS = require('pptxgenjs');
const JSZip = require('jszip');

const pixels = (width,height,data) => ({width,height,data:new Uint8ClampedArray(data)});
psd.initializeCanvas(() => { throw Error('需要像素图层'); }, (w,h)=>pixels(w,h,w*h*4));
const maxPixels = 16000000;
const usage = 'node scripts/compose_layers.cjs (--layers DIR | --image source.png --mask mask.png) --output PREFIX [--format psd|pptx|both]';

async function input(file) {
  const stat = await fs.lstat(file);
  assert(stat.isFile() && stat.size <= 100*1024*1024, '输入须为本地普通文件，最大 100 MB');
  const img = sharp(file, {limitInputPixels:maxPixels, failOn:'warning'});
  const meta = await img.metadata();
  assert(meta.format==='png' && (meta.pages || 1)===1 && (meta.orientation || 1)===1,
    '仅支持方向正常的静态 PNG');
  return img.toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
}

async function split(image,mask) {
  const src = await input(image), selection = await input(mask);
  const {width,height} = src.info;
  assert(width===selection.info.width && height===selection.info.height, '蒙版与原图尺寸不同');
  const rest = Buffer.from(src.data), part = Buffer.from(src.data);
  let count = 0;
  for(let i=0;i<rest.length;i+=4) {
    const m = selection.data, v = m[i];
    if(rest[i+3] !== 255 || m[i+3] !== 255 || ![0,255].includes(v) || m[i+1]!==v || m[i+2]!==v)
      throw Error('原图须完全不透明，蒙版仅允许不透明纯黑和纯白');
    if (v===255) { rest.writeUInt32LE(0,i); count++; }
    else part.writeUInt32LE(0,i);
  }
  assert(count>0 && count<width*height,'蒙版须同时包含黑色和白色选区');
  return {width,height,original:src.data,layers:[{name:'01-其余区域',data:rest},{name:'02-选中区域',data:part}]};
}

async function fromLayers(dir) {
  const names=(await fs.readdir(dir)).filter(n=>/^[^.].*\.png$/i.test(n)).sort();
  assert(names.length>=2 && names.length<=24,'同一文件夹需有 2 至 24 张 PNG');
  assert(new Set(names.map(n=>n.slice(0,2))).size===names.length &&
    names.every(n=>/^\d{2}-.+\.png$/i.test(n)), '请用不同的两位编号命名，如 01-底图.png');
  let width,height;
  const layers=[];
  for (const file of names) {
    const name=file.slice(0,-4);
    assert(name.length<=100 && !/[\u0000-\u001f]/.test(name),'图层名不能含控制字符或超过 100 字符');
    const {data,info}=await input(path.join(dir,file));
    if (!width) { width=info.width; height=info.height; }
    assert(width===info.width && height===info.height,'所有 PNG 必须同尺寸、同方向');
    assert(width*height*names.length<=48000000,'图层总像素超过 4800 万，请减少图层或缩小画布');
    let hidden=false,visible=false;
    for(let i=3;i<data.length;i+=4) {
      hidden ||= data[i]<255;
      visible ||= data[i]>0;
    }
    assert(visible && (hidden || layers.length===0), '图层为空或上层遮住整个画布：'+file);
    layers.push({name,data});
  }
  return {width,height,layers};
}

async function buildPSD({width,height,layers,original}) {
  const raw={width,height,channels:4};
  const inputs=layers.map(l=>({input:l.data,raw}));
  const combined=await sharp({create:{...raw,background:{r:0,g:0,b:0,alpha:0}}})
    .composite(inputs).raw().toBuffer();
  if(original) assert(combined.equals(original),'合成结果和原图不一致');
  const children=layers.map(({name,data})=>({name,left:0,top:0,imageData:pixels(width,height,data)}));
  const result=Buffer.from(psd.writePsd({width,height,children,imageData:pixels(width,height,combined)}));
  const check=psd.readPsd(result,{useImageData:true});
  assert(check.width===width && check.height===height && check.children.length===layers.length,'PSD 画布或层数有误');
  check.children.forEach((l,i)=>{
    assert(l.name===layers[i].name && l.left===0 && l.top===0 &&
      Buffer.from(l.imageData.data).equals(layers[i].data),'PSD 图层校验失败：'+l.name);
  });
  return result;
}

async function buildPPTX({width,height,layers}) {
  const deck=new PptxGenJS();
  deck.author=''; deck.company=''; deck.title='图层预览';
  const w=12*width/Math.max(width,height), h=12*height/Math.max(width,height);
  assert(Math.min(w,h)>=1,'画幅过窄，无法制作 PPTX');
  deck.defineLayout({name:'SOURCE',width:w,height:h});
  deck.layout='SOURCE';
  const slide=deck.addSlide();
  const originals=[];
  for(const {name,data} of layers) {
    const bytes=await sharp(data,{raw:{width,height,channels:4}}).png().toBuffer();
    originals.push(bytes);
    slide.addImage({data:'data:image/png;base64,'+bytes.toString('base64'),x:0,y:0,w,h,objectName:name});
  }
  const result=await deck.write({outputType:'nodebuffer'});
  const archive=await JSZip.loadAsync(result,{checkCRC32:true});
  const xml=await archive.file('ppt/slides/slide1.xml').async('string');
  const pictures=xml.match(/<p:pic>[\s\S]*?<\/p:pic>/g)||[];
  const files=archive.file(/^ppt\/media\/.*\.png$/);
  assert(pictures.length===layers.length && files.length===layers.length,'PPTX 图层数量有误');
  const binaries=await Promise.all(files.map(file=>file.async('nodebuffer')));
  layers.forEach(({name},i)=>{
    const tag=pictures[i].match(/<p:cNvPr\b[^>]*\bname="([^"]*)"/)?.[1];
    const decoded=tag?.replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<')
      .replace(/&gt;/g,'>').replace(/&amp;/g,'&');
    assert(decoded===name && binaries.some(bytes=>bytes.equals(originals[i])),'PPTX 图层校验失败：'+name);
  });
  return result;
}

async function main() {
  const str={type:'string'};
  const {values:v}=parseArgs({options:{layers:str,image:str,mask:str,output:str,format:str,help:{type:'boolean'}}});
  if(v.help) return console.log(usage);
  const fmt=v.format || 'psd';
  assert(v.output && ['both','psd','pptx'].includes(fmt) &&
    (v.layers ? !v.image && !v.mask : v.image && v.mask),usage);
  const files=['psd','pptx'].filter(ext=>fmt==='both'||fmt===ext).map(ext=>[ext,v.output+'.'+ext]);
  for(const [,file] of files) {
    const stat=await fs.lstat(file).catch(err=>{ if(err.code!=='ENOENT') throw err; });
    assert(!stat,'已存在，请更换输出前缀：'+file);
  }
  const job=v.layers ? await fromLayers(v.layers) : await split(v.image,v.mask);
  const outputs=[];
  for(const [ext,file] of files) outputs.push([file,await (ext==='psd'?buildPSD:buildPPTX)(job)]);
  await fs.mkdir(path.dirname(v.output),{recursive:true});
  for(const [file,bytes] of outputs) {
    await fs.writeFile(file,bytes,{flag:'wx'});
    assert((await fs.readFile(file)).equals(bytes),'文件写入不完整：'+file);
    console.log('已核验 '+file+' · '+job.width+'×'+job.height+' · '+job.layers.map(l=>l.name).join(' / '));
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
