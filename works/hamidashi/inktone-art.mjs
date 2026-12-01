import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,existsSync,mkdirSync,readdirSync,watch} from 'node:fs';
import {dirname,join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),repo=resolve(root,'../..'),dir=join(root,'art/cand/inktone-round1'),before=join(root,'art/inktone-before'),audit=join(root,'out/audit'),snapshot=join(audit,'inktone-before');
const ids=['p2-2','p6-1','p6-2','p6-3','p10-1','p10-2','p10-3'];
const json=p=>JSON.parse(readFileSync(p,'utf8')),save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n');
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
if(process.argv.includes('--prepare')){
  for(const p of [dir,before,snapshot])mkdirSync(p,{recursive:true});
  for(const f of ['measurements.json','source-sizes.json','selections.json','prompts.json','quality-provenance.json'])if(!existsSync(join(before,f)))copyFileSync(join(root,'art',f),join(before,f));
  for(const f of ['letter.mjs','lettering.json','manga.yaml'])if(!existsSync(join(snapshot,f)))copyFileSync(join(root,f),join(snapshot,f));
  for(const f of ['manga.layout.json',...['002','006','010'].flatMap(n=>['manga-'+n+'.png','manga-'+n+'.ir.json'])])if(!existsSync(join(snapshot,f)))copyFileSync(join(root,'out/web',f),join(snapshot,f));
  const layout=json(join(root,'out/web/manga.layout.json'));
  const scenes={
    'p2-2':{refs:['teacher.png'],w:1280,h:1600,prompt:'Keep the exact existing classroom composition: stern middle-aged FEMALE teacher with black hair in a bun and rectangular glasses, angry open mouth centered at x50%, y22%. She holds the two upper corners of a long vertical sheet in front of her torso. The giant abstract ink splash on the paper is an important physical ink stain, retain its solid black broken brush marks; it is NOT readable writing. Retain both hands, sheet, standing feet, low desks, right shoji and back door. The existing balloons occupy the RIGHTMOST 35 percent, upper and lower right; keep faces, hands and the meaningful ink stroke away from that strip, continue the real classroom wall and shoji there with quiet fine detail.'},
    'p6-1':{refs:['nagui-face.png','hiyori-face.png'],w:1792,h:1664,prompt:'Keep the exact low-angle giant-creature reveal and all positions of the first composition reference. A HUGE round-headed dripping ink creature looms over the same tiny bob-haired sailor-uniform schoolgirl at lower LEFT, hands raised, looking up. Exactly ONE huge white round EYE and a jagged white-toothed open mouth, no horns, no extra eyes. Monster silhouette and dripping shape stay black sharp ink, but the broad interior mass must be FLAT 75 percent visible halftone dots, NOT a solid black digital slab, NOT shiny smooth gray. Tiny pupil and narrow tendril edges may be black. Keep tiled roofs, street perspective and small moon. Upper-right narrow strip is quieter continuous tone sky for later vertical SFX, without any box or text.'},
    'p6-2':{refs:['hiyori-face.png'],w:1408,h:1280,prompt:'Keep the first image exact frightened Hiyori pose, camera and placement: bobbed black hair with star clip, sailor blouse, dark pleated skirt, both arms and palms in the same positions, wide terrified eyes and open screaming mouth. Preserve the full action and anatomy. Face remains LEFT of center with generous clear space to its right. The scream balloon sits against the RIGHT edge, centered x81%,y48%; behind that area draw continuous quiet night street scenery and simple tone, never another face, hand or object. Keep the same moonlit houses, road and drain grate. Solid small black hair, white face and clean pen contours, NOT a smiling reference-sheet pose.'},
    'p6-3':{refs:['nagui-face.png','hiyori-face.png'],w:1536,h:1600,prompt:'Keep the first image same street perspective and centered floating Hiyori with both arms raised, sailor blouse, star hairclip, hanging legs, and the giant single-eyed ink creature behind her. Her face stays x49%, y43%, the monster face above her. Match anatomy and pose, do not duplicate the girl. Replace the WHITE RECTANGLE at upper RIGHT with actual continuous night sky, fine wires and rooftop scenery matching the surrounding image, with an even flat dark halftone. ABSOLUTELY NO rectangular reservation panel or blank white patch ANYWHERE. Existing BLACK merged balloons occupy LOWER RIGHT, x60-100%, y65-100%; leave quieter continuous lightly toned street/wall scenery there, and no face, hand or dangling foot in that lettering zone. The large creature body is flat 75 percent dotted tone inside strong black contours, tiny pupil/hair solid black. Preserve the threatening monster and suspended girl, not a decorative gray blob.'},
    'p10-1':{refs:['souma-face.png'],w:1408,h:1344,prompt:'Keep the exact first-image EXTREME frontal Souma reaction close-up: spiky black hair, white headband, both widened eyes, raised eyebrows, full nose and closed small mouth and chin as currently visible. No torso or brush. Head fills the same picture, face entirely visible; do NOT crop to eyes only. Preserve the ink smudge on cheek and identity. This whole page is the grandfather memory: crisp white skin and fine clean lines, very light flat screentone for shadow, no glossy skin or airbrush cheek gradients. Existing reaction mark is ABOVE the panel in the page margin; do not draw any mark or balloon in this artwork.'},
    'p10-2':{refs:['gensai-face.png','souma-face.png'],w:1408,h:1344,prompt:'Keep exact first-image grandfather-memory composition and camera. Exactly ONE elderly bald Gensai with round glasses, white moustache and beard kneels LEFT/CENTER on wood floor, making a wild abstract ink stroke with a giant brush on floor paper. Exactly ONE small spiky-haired child Souma in simple white T-shirt watches in upper RIGHT background, no headband on child. Keep their scale, hand and brush, floor paper, workshop shelf and lively uncontained ink splash. Current narration occupies LOWER RIGHT quarter, so keep child face and working hands ABOVE or LEFT of that zone; continue real workshop floor there. Gentle nostalgic memory, WHITE paper, crisp light pen lines and discrete pale screentone DOTS, no watercolor haze. Do not generate the adult Souma from identity reference; that reference is ONLY for his face family resemblance.'},
    'p10-3':{refs:['gensai-face.png','souma-face.png'],w:2112,h:1088,prompt:'Keep the exact wide first-image grandfather-memory composition: Gensai kneels CENTER, bald with round glasses and white beard, holding a huge brush upright in his left-side hand. Other hand rests on child Souma head immediately to his RIGHT. Exactly these TWO people, same relative sizes, same gentle smiles and poses. Child wears plain white T-shirt, spiky hair, NO headband. Preserve both faces, the hand on the child and the brush grip; no duplicated portrait, no inset, no reference-sheet layout. Existing speech balloon occupies the LEFT quarter x0-33%, y15-75%; continue quiet shelves, light workshop plaster wall and floor there, keep faces and meaningful hands to its right. Wide 1.95:1 full-frame scene, light affectionate flashback tone with clean white paper and pale discrete screentone; broad robe shadows use even flat dotted tone, small hair black.'}
  };
  const panels=[];
  for(const id of ids){
    if(!existsSync(join(before,id+'.png')))copyFileSync(join(root,'art',id+'.png'),join(before,id+'.png'));
    const panel=layout.flatMap(p=>p.panels).find(p=>p.id===id),ps=panel.polygon;
    const b={w:Math.max(...ps.map(p=>p.x))-Math.min(...ps.map(p=>p.x)),h:Math.max(...ps.map(p=>p.y))-Math.min(...ps.map(p=>p.y))};
    const scene=scenes[id],ref=id+'-composition.png';
    const rw=1280,rh=Math.round(rw*b.h/b.w);
    await sharp(join(before,id+'.png')).resize(rw,rh,{fit:'cover',position:'centre'}).png().toFile(join(dir,ref));
    panels.push({id,w:scene.w,h:scene.h,context:[ref,...scene.refs.map(f=>'../../../chars/'+f)],prompt:'Image 1 is the approved composition; reproduce its staging, camera, scale and character positions, but REDRAW its rendering. Other reference images show character identity ONLY, never copy their pose or sheet layout. '+scene.prompt,frameMm:b,compositionSha256:hash(join(dir,ref))});
  }
  save(join(dir,'prompts.json'),{style:'Commercial Japanese weekly shonen manga PEN-AND-SCREENTONE original art, finished on white paper. Monochrome black ink contours with decisive variable G-pen line weight, crisp facial features and hands. All middle grays are clearly visible uniform round SCREENTONE DOTS (AM halftone), not continuous smooth gray pixels. Broad dark clothing and creature areas: 65-80 percent FLAT DOT TONE, no crosshatching. Small hair, pupils, narrow ink outlines and tiny ink splashes stay SOLID BLACK. White highlights remain paper white, no photographic specular glare. Clean restrained professional shonen drawing, not painterly rendering. One seamless full-bleed scene, NO panel borders, NO writing, NO balloons or captions, NO rectangular whitespace reservation. Behind future lettering continue actual scenery with simple lower-detail tones.',negative:'airbrush, smooth gradient, digital painting, watercolor, glossy 3D, rendered skin, crosshatching, colored ink, sepia, letters, text, speech balloon, white rectangle, blank box, border, frame, collage, duplicate people, extra limbs',editModel:'qwen_image_edit_2511_lightning_8bit',model:'qwen_image_2512_lightning',steps:4,guidance:1,panels});
  console.log('PASS: seven source artworks, metadata and current lettered pages preserved; seven frame-matched composition references and character-aware prompts prepared.');
}
if(process.argv.includes('--strong-guide')){
  const {applyFilters,parseFilter}=await import('../../src/render/filters.ts');
  const spec=json(join(dir,'prompts.json'));
  spec.style='REDRAW as a TWO-COLOR BLACK-INK-ON-WHITE-PAPER manga print. Use SHARP BLACK PEN CONTOURS. ALL middle values are UNIFORM VISIBLE ROUND BLACK DOTS ON WHITE, about eight-pixel spacing, flat tones of 20%, 50% or 75% density. The dots must be individually visible at normal viewing size. Broad clothing shadows and monster body use 75% DOT SCREEN, NOT solid black. ONLY small hair, pupils, thin contours and small ink flecks are solid black. Match the dotted print language of image 1 while rebuilding crisp solid-black contour lines and black hair from the identity references. No crosshatching. Image 1 is the composition guide, subsequent images are identity only. Preserve camera, poses, proportions and object positions. One continuous natural scene.';
  const prompts={
    'p2-2':'Angry FEMALE teacher, black bun and glasses, centered face at x50% y20%, holds two upper corners of long vertical paper with abstract wild ink stain. Same desks, classroom and shoji. Ceiling is flat LIGHT 20% round DOT TONE, not graded shading. Robe is 65% dotted tone, hair and pupils solid black. The broad ink stain has 75% dotted interior with crisp broken black brush edges. Rightmost third contains only quiet pale wall and window scenery, no people or paper there.',
    'p6-1':'Exactly the same gigantic round one-eyed dripping creature looming over tiny terrified sailor-uniform Hiyori lower LEFT on the night street. WHITE single eye, white teeth, black pupil. ENTIRE large creature mass is flat 75% dotted screen, with crisp black outer silhouette and smaller black drips, NOT glossy black body. Night sky is uniform 65% dotted screen with the same moon and rooftops. Retain full scale, girl hands, and viewpoint. Upper right has only quiet uninterrupted night scenery.',
    'p6-2':'Same terrified falling-back Hiyori, same complete raised arms and hands, star clip, solid black bob, sailor collar and skirt. Face left of center, eyes wide and mouth open in genuine terror. Skin white, broad skirt and night sky flat dotted tones. Rightmost third has only quiet continuous night-street scenery, no people or limbs. Keep camera and moon and street perspective.',
    'p6-3':'Same floating Hiyori centered x49% y45%, raised arms and dangling legs, giant one-eyed creature directly behind. Same positions and perspective. The UPPER RIGHT corner is UNINTERRUPTED DARK DOTTED NIGHT SKY with subtle wires, matching the adjacent sky. Continue scenery seamlessly through that entire corner. ENTIRE monster body flat 75% round dot screen, eye and teeth paper white, pupil black. Girl solid black bob and star clip, white sailor blouse, frightened expression. Lower right x65-100%, y65-100% contains only quiet street wall and road, no hand, face or foot.',
    'p10-1':'Exactly the same frontal close-up of Souma with spiky black hair, white headband, wide shocked eyes, nose, small mouth, chin and ink smudge. Same crop, no torso. White face, crisp black eyebrows and pupils, shadow only as PALE FLAT DOT TONE, not smooth gradient. Light grandfather-memory mood.',
    'p10-2':'Exactly TWO people in same memory scene: bald bearded Gensai with round glasses kneels left/center making abstract ink stroke on floor paper with giant brush; small spiky-haired child Souma in white T-shirt watches upper RIGHT. Same camera, scale, brush grip and action. Light flat DOT shadows and white paper, no haze. Lower right contains only quiet light wooden floor, child face and all hands above it. Master dark robe is 65% visible dotted tone. Child hair solid black. No headband on child.',
    'p10-3':'Exactly TWO people in same WIDE 1.95:1 memory: Gensai kneels CENTER, round glasses, bald head, white beard, upright giant brush held in same left-side hand; his other hand rests on child Souma head to RIGHT. Same camera, scale, visible bodies and smiles. Child white T-shirt, spiky black hair, no headband. LEFT third is only light workshop wall, shelves and floor, no faces or meaningful hands there. Robe broad shadow is 65% visible flat dotted tone, pale wall has 15% dotted tone. No gradients.'
  };
  for(const p of spec.panels){
    const input=await sharp(join(dir,p.id+'-composition.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    if(p.id==='p6-3')for(let y=0;y<Math.ceil(input.info.height*.24);y++)for(let x=Math.floor(input.info.width*.67);x<input.info.width;x++){
      const i=(y*input.info.width+x)*4;input.data[i]=input.data[i+1]=input.data[i+2]=40;
    }
    const mmPerPx=p.frameMm.w/input.info.width;
    const out=await applyFilters({data:input.data,width:input.info.width,height:input.info.height},['grayscale','levels(-0.333333,1,1)','posterize(5)',{halftone:{lpi:25.4/(mmPerPx*8),angle:'45deg'}}].map(parseFilter),mmPerPx);
    const file=p.id+'-tone-guide.png';await sharp(out.data,{raw:{width:out.width,height:out.height,channels:4}}).png().toFile(join(dir,file));
    p.context[0]=file;p.prompt=prompts[p.id];p.compositionSha256=hash(join(dir,file));
  }
  save(join(dir,'prompts-v2.json'),spec);
  save(join(dir,'guide-provenance.json'),{purpose:'Sogni conditioning inputs ONLY, never installed as final artwork',source:'approved composition images',filters:['grayscale','levels(-0.333333,1,1)','posterize(5)','AM 45deg, 8px period'],p6_3:'Upper-right former reservation patch filled with dark tone in conditioning guide only; Sogni must redraw continuous scenery.',rejections:{'p2-2.1':'invented balloon; ceiling remains gradient','p6-1.2':'large creature remains solid black, some hatching'}});
  console.log('PASS: stronger dotted composition guides prepared for Sogni redraw, not direct installation.');
}
if(process.argv.includes('--model-cap')){
  for(const file of ['prompts.json','prompts-v2.json']){const spec=json(join(dir,file));for(const p of spec.panels)if(p.w>2048)p.w=2048;save(join(dir,file),spec);}
  const failed=join(repo,'sample/gen/failed'),jobs=readdirSync(failed).map(f=>({filename:f,...json(join(failed,f))})).filter(j=>j.out.includes('inktone-round1')&&j.w>2048);
  save(join(dir,'queue-recoveries.json'),{reason:'Sogni edit model maximum width is 2048; oversized requests rejected before generation',correctedWidth:2048,validP10_3Candidates:[1,2,4],failedJobs:jobs});
  console.log('Corrected P10-3 width to model maximum 2048; source will receive actual VSR to retain >=350 effective ppi.');
}
if(process.argv.includes('--watch')){
  const count=process.argv.includes('--three')?3:2,q=join(repo,'sample/gen'),outputs=ids.flatMap(id=>Array.from({length:count},(_,n)=>id+'.'+(id==='p10-3'&&n===2?4:n+1)+'.png'));
  await new Promise((resolve,reject)=>{
    let last=-1;const handles=[];
    const check=()=>{
      const complete=outputs.filter(f=>existsSync(join(dir,f)));
      if(complete.length!==last){last=complete.length;console.log('Sogni candidates: '+complete.length+'/'+outputs.length+' ready.');}
      const failed=readdirSync(join(q,'failed')).filter(f=>{const j=json(join(q,'failed',f));return j.out.includes('inktone-round1')&&j.w<=2048;});
      const done=readdirSync(join(q,'done')).filter(f=>{const j=json(join(q,'done',f));return outputs.some(out=>j.out.endsWith('inktone-round1/'+out));});
      if(failed.length||(complete.length===outputs.length&&done.length===outputs.length)){for(const h of handles)h.close();clearTimeout(timer);if(failed.length)reject(Error('Failed queue jobs: '+failed.join(', ')));else resolve();}
    };
    const timer=setTimeout(()=>{for(const h of handles)h.close();reject(Error('Timed out waiting for Sogni candidates'));},120*60e3);
    for(const p of [dir,join(q,'done'),join(q,'failed')])handles.push(watch(p,check));check();
  });
  const records=[];
  for(const f of outputs){const m=await sharp(join(dir,f)).metadata();records.push({file:f,width:m.width,height:m.height,sha256:hash(join(dir,f))});}
  save(join(dir,'candidate-provenance.json'),{completedAt:new Date().toISOString(),model:'qwen_image_edit_2511_lightning_8bit',candidates:records});
  console.log('PASS: all '+outputs.length+' candidates received through the existing queue; dimensions and SHA256 recorded.');
}
if(process.argv.includes('--prepare-selection')){
  const plan=json(join(dir,'selection-plan.json')),panels=json(join(dir,'prompts.json')).panels,selected=[];
  assert.equal(plan.length,7);assert.equal(new Set(plan.map(p=>p.id)).size,7);
  for(const p of plan){
    assert(ids.includes(p.id));const m=await sharp(join(dir,p.id+'.'+p.candidate+'.png')).metadata(),frameMm=panels.find(b=>b.id===p.id).frameMm;
    const aspect=frameMm.w/frameMm.h,base=p.crop??{left:0,top:0,width:m.width,height:m.height};
    assert(base.left>=0&&base.top>=0&&base.left+base.width<=m.width&&base.top+base.height<=m.height);
    const width=Math.min(base.width,Math.round(base.height*aspect)),height=Math.min(base.height,Math.round(base.width/aspect));
    const crop={left:base.left+Math.floor((base.width-width)/2),top:base.top+Math.floor((base.height-height)/2),width,height},prepared=p.id+'-selected.png';
    await sharp(join(dir,p.id+'.'+p.candidate+'.png')).extract(crop).grayscale().png().toFile(join(dir,prepared));
    selected.push({...p,prepared,frameMm,crop,superResolve:Math.min(width/frameMm.w,height/frameMm.h)*25.4<300});
  }
  save(join(dir,'selections.json'),selected);console.log('PASS: seven selected candidates aspect-cropped without resampling; required actual super-resolution marked.');
}
if(process.argv.includes('--use-300ppi')){
  const selected=json(join(dir,'selections.json'));for(const p of selected)p.superResolve=Math.min(p.crop.width/p.frameMm.w,p.crop.height/p.frameMm.h)*25.4<300;save(join(dir,'selections.json'),selected);
}
if(process.argv.includes('--status')){
  const rows=[];for(const p of json(join(dir,'selections.json'))){const wanted=join(dir,p.superResolve?p.id+'-selected-vsr.png':p.prepared),current=join(root,'art',p.id+'.png'),m=await sharp(current).metadata();rows.push({id:p.id,candidate:p.candidate,installed:existsSync(wanted)&&hash(wanted)===hash(current),needsVSR:p.superResolve,currentSource:[m.width,m.height],currentPpi:Math.min(m.width/p.frameMm.w,m.height/p.frameMm.h)*25.4});}
  save(join(audit,'inktone-install-status.json'),{checkedAt:new Date().toISOString(),panels:rows});console.log(JSON.stringify(rows,null,2));
}
if(process.argv.includes('--install')||process.argv.includes('--install-ready')){
  const selected=json(join(dir,'selections.json')),faces=json(join(dir,'measurements-source-px.json'));
  const measured=json(join(root,'art/measurements.json')),sizes=json(join(root,'art/source-sizes.json')),selections=json(join(root,'art/selections.json')),provenance=json(join(root,'art/quality-provenance.json')),prompts=json(join(root,'art/prompts.json'));
  const records=[];
  for(const p of selected){
    const file=p.superResolve?p.id+'-selected-vsr.png':p.prepared,input=join(dir,file);
    if(process.argv.includes('--install-ready')&&!existsSync(input))continue;
    const m=await sharp(input).metadata(),f=faces[p.id];
    assert(f&&f.people.length>0,p.id+' measured faces');assert.deepEqual(f.size,[m.width,m.height],p.id+' source-pixel measurement basis');
    for(const person of f.people){
      assert(person.mouth.length===2&&person.face.length===4);
      assert(person.face[0]>=0&&person.face[1]>=0&&person.face[2]>0&&person.face[3]>0&&person.face[0]+person.face[2]<=m.width&&person.face[1]+person.face[3]<=m.height,p.id+' face bounds');
      assert(person.mouth[0]>=0&&person.mouth[0]<=m.width&&person.mouth[1]>=0&&person.mouth[1]<=m.height,p.id+' mouth bounds');
    }
    copyFileSync(input,join(root,'art',p.id+'.png'));
    measured[p.id]=f.people.map(q=>[q.who,q.mouth[0]/m.width,q.mouth[1]/m.height,q.face[0]/m.width,q.face[1]/m.height,q.face[2]/m.width,q.face[3]/m.height]);
    sizes[p.id]=[m.width,m.height];selections[p.id]=relative(join(root,'art'),input);
    const specFile=p.candidate>=3?'prompts-v2.json':'prompts.json',spec=json(join(dir,specFile)),panel=spec.panels.find(k=>k.id===p.id),version=p.candidate>=3?'inktoneV2':'inktoneV1';
    prompts[version]=spec.style;
    const entry=prompts.panels.find(k=>k.id===p.id);Object.assign(entry,{style:version,model:spec.editModel,w:panel.w,h:panel.h,steps:spec.steps,guidance:spec.guidance,negative:spec.negative,prompt:panel.prompt,context:panel.context.map(f=>relative(join(root,'art'),resolve(dir,f)))});delete entry.chars;
    const jobs=['done','failed'].flatMap(d=>readdirSync(join(repo,'sample/gen',d)).map(f=>({f,d}))).filter(({f,d})=>json(join(repo,'sample/gen',d,f)).out.endsWith('inktone-round1/'+p.id+'.'+p.candidate+'.png'));
    const record={id:p.id,model:spec.editModel,candidate:p.candidate,promptSpec:'art/cand/inktone-round1/'+specFile,queueJobs:jobs,selection:p.reason,source:[m.width,m.height],sourceSha256:hash(input),crop:p.crop,measurementsSourcePx:f,selectedAt:new Date().toISOString()};
    if(p.superResolve)record.superResolution=json(join(dir,p.id+'-vsr.json'));
    if(existsSync(join(dir,'screen-finishing.json')))record.screenFinishing=json(join(dir,'screen-finishing.json')).find(r=>r.id===p.id);
    if(existsSync(join(dir,'finishing-decision.json')))record.finishingDecision=json(join(dir,'finishing-decision.json'));
    provenance[p.id]=record;records.push(record);
  }
  for(const [file,data] of Object.entries({'measurements.json':measured,'source-sizes.json':sizes,'selections.json':selections,'quality-provenance.json':provenance,'prompts.json':prompts}))save(join(root,'art',file),data);
  save(join(audit,'inktone-provenance.json'),records);
  console.log('PASS: '+records.length+' selected Sogni artworks installed; source-pixel landmarks, normalized generator measurements, sizes, selected prompts, hashes and queue provenance updated.');
}
