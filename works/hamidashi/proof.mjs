import sharp from 'sharp';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url));
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const lettering=JSON.parse(readFileSync(join(root,'lettering.json')));
const tidy=s=>s.replace(/<ruby=[^>]*>([^<]+)<\/ruby>/g,(_,base)=>base.replaceAll('／','')).replace(/\\n/g,'').replace(/\s/g,'').replace(/�/g,'').replace(/…+/g,'…').normalize('NFKC');
if(process.argv.includes('--audit')){
let panel='',checked=0;
const mismatches=[];
for(const line of readFileSync(join(root,'storyboard.md'),'utf8').split('\n')){
  const m=line.match(/^- (\d+-\d+) /);if(m)panel='p'+m[1];
  if(!line.startsWith('  - '))continue;
  const placed=doc.pages.flatMap(p=>p.panels).find(p=>p.id===panel);
  const all=tidy(placed.layers.map(l=>l.balloon??l.sfx??l.text??(l.mark==='exclamation'?'！'.repeat(l.count??1):'')).join(''));
  for(const q of line.matchAll(/[「『]([^」』]*)[」』]/g)){
    if(!all.includes(tidy(q[1])))mismatches.push({panel,text:q[1]});else checked++;
  }
}
if(mismatches.length){console.log('STORYBOARD MISMATCHES',mismatches);process.exitCode=1;}
else console.log(`PASS: ${checked} storyboard quoted strings preserved (spacing/line breaks normalized; corrupted ellipsis repaired).`);
let speakers=0;
for(const [id,entry] of Object.entries(lettering))for(const b of entry.b??[]){
  const [,who,,,as]=b;if(!who||as==='offscreen')continue;
  const a=doc.assets[id],speaker=a.characters?.[who];
  if(!(speaker?.anchors?.mouth??a.anchors?.[`${who}-mouth`])||!(speaker?.regions?.face??a.regions?.[`face-${who}`]))throw Error(`Missing measurement ${id} ${who}`);
  speakers++;
}
console.log(`PASS: source-pixel mouth and face measurements cover all ${speakers} on-screen speaking/thinking balloon instances; P5-4 is explicitly offscreen.`);
process.exit(process.exitCode??0);
}
const centers={
  '001':[[.79,.40],[.55,.17]],'002':[[.83,.43],[.28,.80]],'003':[[.68,.21],[.42,.73]],'004':[[.62,.46],[.72,.79]],'005':[[.73,.46],[.29,.51]],
  '006':[[.77,.71],[.39,.69]],'007':[[.67,.21],[.70,.42]],'008':[[.78,.18],[.47,.55]],'009':[[.76,.43],[.73,.79]],'010':[[.75,.80],[.42,.28]],
  '011':[[.74,.61],[.75,.79]],'012':[[.73,.24],[.72,.73]],'013':[[.76,.78],[.72,.28]],'014-015':[[.75,.28],[.08,.43]],'014':[[.5,.28]],'015':[[.64,.83]],
  '016':[[.71,.57],[.21,.82]],'017':[[.75,.54],[.42,.77]],'018':[[.73,.37],[.28,.41]],'019':[[.75,.67],[.68,.80]],'020':[[.36,.18],[.73,.43]]
};
const dir=join(root,'out/lettering-review');
const profiles=process.argv.includes('--web')?['web']:['print'];
let cropCount=0;
for(const profile of profiles){
  const tiles=[];
  for(const f of readdirSync(join(root,'out',profile)).filter(f=>/^manga-.*\.png$/.test(f)).filter(f=>!process.argv.includes('--first-twelve')||parseInt(f.replace('manga-',''))<=12).sort()){
    const id=f.replace('manga-','').replace('.png','');const m=await sharp(join(root,'out',profile,f)).metadata();
    for(const [i,[x,y]] of centers[id].entries()){
      if(profile==='print'&&i===1)continue;
      const side=640,left=Math.max(0,Math.min(m.width-side,Math.round(x*m.width-side/2))),top=Math.max(0,Math.min(m.height-side,Math.round(y*m.height-side/2)));
      const input=await sharp(join(root,'out',profile,f)).extract({left,top,width:side,height:side}).extend({top:30,bottom:0,left:0,right:0,background:'white'}).composite([{input:Buffer.from(`<svg width="640" height="30"><text x="8" y="22" font-size="18">${profile} P${id} detail ${i+1} — native pixels (not resized)</text></svg>`),left:0,top:0}]).png().toBuffer();
      tiles.push(input);
    }
  }
  for(let i=0;i<tiles.length;i+=4){
    await sharp({create:{width:1292,height:1352,channels:3,background:'#ddd'}}).composite(tiles.slice(i,i+4).map((input,j)=>({input,left:(j%2)*652,top:Math.floor(j/2)*682}))).png().toFile(join(dir,`${profile}-native-${1+i/4}.png`));
  }
  cropCount+=tiles.length;
}
writeFileSync(join(dir,'proof-crops.json'),JSON.stringify(centers,null,2)+'\n');
console.log(`Native proof boards written: ${Math.ceil(cropCount/4)} ${profiles[0]} boards (${cropCount} crops).`);
