import sharp from 'sharp';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const panels=JSON.parse(readFileSync(join(root,'art/panel-data.json')));
mkdirSync(join(root,'out/lettering-review'),{recursive:true});
const sizes={};
for(let start=0;start<panels.length;start+=12){
  const inputs=[];
  for(let i=start;i<Math.min(start+12,panels.length);i++){
    const p=panels[i],m=await sharp(join(root,'art',p.id+'.png')).metadata();
    sizes[p.id]=[m.width,m.height];
    const scale=Math.min(400/m.width,380/m.height),w=Math.round(m.width*scale),h=Math.round(m.height*scale);
    const img=await sharp(join(root,'art',p.id+'.png')).resize(w,h).png().toBuffer();
    const grid=Buffer.from(`<svg width="${w}" height="${h}">${[1,2,3,4,5,6,7,8,9].map(n=>`<path d="M${n*w/10} 0V${h}M0 ${n*h/10}H${w}" stroke="cyan" stroke-width="0.5" opacity="0.5"/>`).join('')}</svg>`);
    const tile=await sharp({create:{width:400,height:420,channels:3,background:'#ddd'}}).composite([{input:img,left:0,top:32},{input:grid,left:0,top:32},{input:Buffer.from(`<svg width="400" height="30"><rect width="400" height="30" fill="white"/><text x="8" y="22" font-size="20">${p.id} ${m.width}x${m.height}</text></svg>`),left:0,top:0}]).png().toBuffer();
    inputs.push({input:tile,left:((i-start)%3)*400,top:Math.floor((i-start)/3)*420});
  }
  await sharp({create:{width:1200,height:Math.ceil(inputs.length/3)*420,channels:3,background:'#ddd'}}).composite(inputs).png().toFile(join(root,`out/lettering-review/source-atlas-${1+start/12}.png`));
}
writeFileSync(join(root,'art/source-sizes.json'),JSON.stringify(sizes,null,2)+'\n');
console.log('Prepared six gridded source measurement atlases');
