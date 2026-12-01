import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),dir=join(root,'art/cand/editorial-v2'),out=join(root,'out/audit/followups-v3');
const json=p=>JSON.parse(readFileSync(p,'utf8')),save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n');
if(process.argv.includes('--prepare')){
  mkdirSync(out,{recursive:true});
  for(const f of ['letter.mjs','manga.yaml'])if(!existsSync(join(out,'before-'+f)))copyFileSync(join(root,f),join(out,'before-'+f));
  for(const id of ['p2-1','p6-3','p8-3','p17-2']){
    if(!existsSync(join(out,id+'-before.png')))copyFileSync(join(root,'art',id+'.png'),join(out,id+'-before.png'));
    if(!existsSync(join(out,id+'-lettered-before.png')))copyFileSync(join(root,'out/audit/jump-editor',id+'-lettered-native.png'),join(out,id+'-lettered-before.png'));
  }
  const jobs=json(join(dir,'jobs.json')),base=jobs.find(j=>j.id==='p6-3'&&j.candidate===7);
  for(const [i,extra] of ['Draw a fine restrained white contour rim along the entire outer silhouette of the black creature.','Make the sky behind the whole creature a LIGHTER charcoal gradient band so every edge of its dark body is clear.','Separate the black creature from a medium-dark hand-rubbed night sky using both a restrained thin white outer contour and lighter background tone.'].entries())if(!jobs.some(j=>j.id==='p6-3'&&j.candidate===8+i))jobs.push({...base,candidate:8+i,out:base.out.replace('.7.png','.'+(8+i)+'.png'),seed:700638+i,steps:8,context:['../works/hamidashi/art/cand/editorial-v2/p6-3.7.png'],prompt:'Edit ONLY the silhouette visibility of this professional horror manga scene. '+extra+' Keep the EXACT composition, giant one-eyed ink monster, teeth, scale, frightened floating girl, her design, arms, hands, sailor clothes and physical hairpin, street perspective, moon and camera. Darken the sky toward the top but the creature MUST NOT merge into it. The entire head, shoulders and flowing side contours must read instantly. No stars, sparkles, symbols, floating icons, uniform dots, flat halftone sky or checkerboard. Lower-right wall and street remain quiet for black balloons. No text, boxes, balloons or white reservation rectangle. Crisp black pen and restrained hand-applied gradient tone.'});
  const b=jobs.find(j=>j.id==='p8-3'&&j.candidate===1);
  if(!jobs.some(j=>j.id==='p8-3'&&j.candidate===4))jobs.push({...b,candidate:4,out:b.out.replace('.1.png','.4.png'),seed:700884,steps:8,context:['../works/hamidashi/art/cand/editorial-v2/p8-3-before.png'],prompt:'Change only the boy clothing: plain OPEN BLACK JACKET, with two open front edges exposing his WHITE CREW-NECK T-SHIRT. Black jacket sleeves rolled to forearms. No badges, no letters, no emblems. Keep exactly the same face, headband, two arms, two hands, two legs, ink tentacle, brush and airborne impact pose. Do not add limbs or objects. Preserve this exact composition. Black-and-white Japanese manga.'});
  save(join(dir,'jobs.json'),jobs);console.log('Prepared one serial silhouette round (8–10) and one source-only img2img jacket edit (4). No mask/inpaint field exists in sample/tools queue.');
}
if(process.argv.includes('--boards')){
  for(const id of ['p2-1','p6-3','p8-3','p17-2']){
    const parts=[];
    for(const [i,f] of [join(out,id+'-before.png'),join(root,'art',id+'.png'),join(out,id+'-lettered-before.png'),join(root,'out/audit/jump-editor',id+'-lettered-native.png')].entries()){
      const x=i%2*700,y=Math.floor(i/2)*780,label=id+' '+['SOURCE BEFORE',readFileSync(join(out,id+'-before.png')).equals(readFileSync(join(root,'art',id+'.png')))?'SOURCE UNCHANGED / REFRAMED BELOW':'SELECTED NATIVE SOURCE','LETTERED BEFORE','LETTERED AFTER'][i];
      parts.push({input:Buffer.from('<svg width="700" height="32"><rect width="700" height="32" fill="white"/><text x="8" y="23" font-size="20">'+label+'</text></svg>'),left:x,top:y},{input:await sharp(f).resize(690,738,{fit:'contain',background:'white'}).png().toBuffer(),left:x+5,top:y+35});
    }
    const path=join(root,'out/audit',id==='p6-3'?'inktone-p6-3-v3.png':id==='p8-3'?'jacket-p8-3-v3.png':'reframe-'+id+'-v3.png');
    await sharp({create:{width:1400,height:1560,channels:3,background:'#ddd'}}).composite(parts).png().toFile(path);
    console.log('Saved '+path);
  }
}
