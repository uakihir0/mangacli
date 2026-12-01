import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),web=join(root,'out/web'),out=join(root,'out/audit');
const snapshot=join(out,'pr107-before-tails.json');
function paths(){
  const result={};
  for(const file of readdirSync(web).filter(f=>f.endsWith('.ir.json'))){
    const ir=JSON.parse(readFileSync(join(web,file),'utf8'));
    const walk=n=>{
      if(n.tag?.elementType==='balloon'&&n.tag.role==='ink')(result[n.tag.elementId]??=[]).push(n.path);
      for(const c of n.children??[])walk(c);
    };
    walk(ir.root);
  }
  return result;
}
if(!process.argv.includes('--after')){
  writeFileSync(snapshot,JSON.stringify(paths()));
  console.log('Saved pre-#107 balloon ink paths.');
}else{
  const before=JSON.parse(readFileSync(snapshot,'utf8')),after=paths();
  const changed=Object.keys(after).filter(id=>JSON.stringify(after[id])!==JSON.stringify(before[id]));
  const layout=JSON.parse(readFileSync(join(web,'manga.layout.json'),'utf8')),panels=new Set();
  for(const id of changed){
    const page=layout.find(p=>p.elements.some(e=>e.id===id)),element=page.elements.find(e=>e.id===id);
    panels.add(element.panel);
  }
  for(const id of panels){
    const page=layout.find(p=>p.panels.some(q=>q.id===id)),box=page.panels.find(p=>p.id===id).box;
    const file=join(web,'manga-'+(page.geom.id==='p14'?'014-015':page.geom.id.slice(1).padStart(3,'0'))+'.png');
    const m=await sharp(file).metadata(),sx=m.width/page.geom.trimW,sy=m.height/page.geom.trimH;
    const left=Math.max(0,Math.floor((box.x-2)*sx)),top=Math.max(0,Math.floor((box.y-2)*sy));
    const width=Math.min(m.width-left,Math.ceil((box.w+4)*sx)),height=Math.min(m.height-top,Math.ceil((box.h+4)*sy));
    await sharp(file).extract({left,top,width,height}).png().toFile(join(out,'pr107-'+id+'-native.png'));
  }
  writeFileSync(join(out,'pr107-tail-changes.json'),JSON.stringify({changed,croppedPanels:[...panels]},null,2)+'\n');
  console.log('PR #107 changed ink paths: '+changed.join(', '));
  console.log('Saved '+panels.size+' unresized panel crops for hair/face-clearance inspection.');
}
