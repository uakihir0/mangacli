import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(root,'art/panel-data.json')));
const raw = readFileSync(join(root,'out/layout.txt'),'utf8');
const layout = JSON.parse(raw.slice(raw.indexOf('{'))).layout;
const sheets = JSON.parse(readFileSync(join(root,'chars/spec.json')));
const extra = JSON.parse(readFileSync(join(root,'chars/additional-spec.json')));
const style = 'Black and white Weekly Shonen Jump one-shot quality, top pro artist, clean confident G-pen lineart, crisp black fills, screentone, dynamic camera, no text, no letters, no speech bubbles, no sound effects, no borders, no frames, no white boxes.';
const spec = {
  style, styleFullBleed: `${style} A single full-bleed illustration fills the canvas edge to edge, no margins, no inset pictures.`,
  model:'qwen_image_2512_lightning',editModel:'qwen_image_edit_2511_lightning_8bit',steps:4,guidance:1,
  souma:sheets.panels[0].prompt.replace('on his right cheek','on his cheek'),
  hiyori:extra.panels[0].prompt, gensai:sheets.panels[2].prompt,
  nagui:sheets.panels[3].prompt.replace('Full body front view and a close-up of the face.',''),
  teacher:extra.panels[1].prompt,
  childSouma:'7-year-old Souma, same spiky black hair, no headband, small child in a plain white T-shirt and dark shorts, no uniform jacket, no rope. This child is separate from elderly Gensai.',
  refs:Object.fromEntries(['souma','hiyori','gensai','nagui','teacher'].map(c=>[c,`../../chars/${c}.png`])),
  panels:[],
};
const locations = {
  classroom:'The same traditional Japanese high-school calligraphy classroom: low wooden desks on a tatami-like floor, white plaster walls, sliding windows along the right wall, a sliding wooden door at the back, brush stands and inkstones on the desks.',
  river:'The same Japanese riverside street: a straight paved pedestrian road beside a low concrete river embankment, metal railing on the river side, utility poles and overhead wires on the town side, distant low houses and a bridge.',
  street:'The same narrow Japanese residential street at night: two-story plaster houses with tiled roofs, concrete boundary walls, utility poles, overhead wires, one streetlamp, the same huge full moon, asphalt road and a rectangular drain grate beside the wall.',
  shop:'The same old Japanese calligraphy shop interior: wooden plank floor, low wooden worktable, paper rolls and inkstones on simple shelves, wooden sliding door, white plaster walls.',
};
const actions = {
 'p1-1':'Souma is a small complete figure on the tank in the lower middle; the ink monster is far larger behind him. Keep the upper third simple moonlit sky for title placement, with no drawn words.',
 'p2-1':'The students are small background figures. Show the low desks receding in perspective, teacher standing at the far end, kneeling hands guiding ordinary thin brushes.',
 'p2-2':'She grips the top two corners of the vertical paper, arms raised at chest height; her angry face is beside the paper, not behind it. The ink shape is abstract, never a legible character.',
 'p2-3':'His right elbow points sideways as his palm rubs the back of his spiky hair; his other hand holds a normal small classroom brush downward. Giant inherited brush wrapped in cloth rests against wall, not in his hands.',
 'p2-4':'Three distinct seated classmates bend toward one another, hands cupped beside smiling mouths; their eyes look toward image right, not at the viewer.',
 'p3-1':'She leans sideways from a kneeling position over a low desk, elbow near inkstone; one hand holds a thin writing brush above paper, her mouth smiling sideways.',
 'p3-2':'His forearms overlap across his chest, shoulders hunched, lips pouting; his head turns away from Hiyori, not smiling.',
 'p3-3':'Her brush-holding fingers and the paper corner are visible together with her smiling face. A few abstract ink marks on paper, no actual letters.',
 'p3-4':'His face in three-quarter profile occupies the left middle, gaze fixed on the tall cloth-wrapped brush leaning against the wall at image right.',
 'p3-5':'Only hands, paper, inkstone and tabletop; no portrait or full figure. Tiny black ink filaments detach from the corner and rise through blank air. Keep paper free of actual writing.',
 'p4-1':'Both complete figures stride in the same direction along the river, Souma carries the wrapped brush on his back; Hiyori carries her bag. Their feet alternate naturally. Sunset sky is light screentone.',
 'p4-2':'Her extended index finger almost touches the bottom blank name field. The poster contains a simple grayscale portrait photograph and otherwise blank paper, absolutely no lettering.',
 'p4-3':'His head tilts toward image left and brows pull inward; both hands remain inside his trouser pockets. Include a narrow edge of the blank poster.',
 'p4-4':'Both forearms clutch her bag firmly against her chest; shoulders curl inward and her gaze drops, not smiling.',
 'p5-1':'Exterior of the same shop: old wooden eaves, closed ribbed metal shutter, blank weathered wooden sign, narrow paved alley. Souma stops with feet planted and Hiyori takes a final step behind him.',
 'p5-2':'Gensai kneels at left holding a large brush upright; the child kneels at right holding an ordinary small brush in two hands, looking up at him. Exactly two people, one elderly man and one child; no teenage headband boy.',
 'p5-3':'Tight waist-up view: his fist squeezes hard at his side, knuckles tense; head bowed, bangs cast a shadow over the eyes, mouth tight.',
 'p5-4':'Her face turns back toward image right while her feet point forward; one thin ink tendril emerges behind her from the metal drain grate and extends along the ground toward her ankle. No full monster yet.',
 'p6-1':'Asphalt pieces and ink fly outward from the eruption point; huge monster towers above rooflines in the upper half. Hiyori is a very small figure at bottom left, recoiling with raised arms.',
 'p6-2':'Her hips and one palm hit the asphalt, knees bent and torso tilted back, free hand flung up; the bag is airborne beside her, separate from her body. Fully clothed, opaque long skirt.',
 'p6-3':'The restrained arm extends upward while a separate tendril supports her waist. Her body hangs vertically and shoes lift clear of the road. White paper fragments travel away from her chest toward a distant open monster mouth. Nonsexual fantasy peril, fully clothed.',
 'p7-1':'Face close-up only, brows raised and drawn together, pupils contracted and mouth open wide in alarm, no brush across his face.',
 'p7-2':'His left hand braces the wooden handle while the other yanks a long strip of wrapping sideways; the cloth unwinds and streams to image left, exposing the bristles.',
 'p7-3':'His torso leans far forward, one knee drives upward and the opposite leg pushes off; both hands grip the brush shaft near his hip with bristles trailing near the ground behind him.',
 'p7-4':'Both feet leave the ground, hips twist and arms sweep the shaft laterally. Exactly one brush with one bristle end; a broad ink arc follows that tip, not the handle.',
 'p8-1':'Hold a tense curled mid-air pose, both wrists close together controlling the brush tip. The floating ink mark is a single tiny abstract curved stroke, not a character or a word; surrounding air is mostly clear.',
 'p8-2':'Close detail of the monster torso, one tiny wet black splash dispersing on its glossy surface, monster unharmed. No human face.',
 'p8-3':'The thick tendril enters from the image right and strikes his ribcage, folding his torso as his body flies horizontally toward image left, feet lifted, brush slipping sideways.',
 'p9-1':'His back hits the concrete boundary wall, shoulders first, feet off the ground. A circular spray of concrete chips and radiating cracks originates behind his shoulder; brush falls beside him.',
 'p9-2':'One palm presses the asphalt to push his torso upright, one knee planted and the other leg dragging. Tiny dark cut at lower lip, not graphic injury; teeth clenched.',
 'p9-3':'Her torso remains clearly solid and clothed; only the edges of her shoes and fingertips thin into ink specks drifting outward, legs still readable. Thick tendrils suspend her well above the roofs.',
 'p9-4':'Her face fills the lower left, glassy round eyes stare unfocused with tears on both cheeks; lips slightly parted in bewilderment, not screaming.',
 'p10-1':'Only Souma\'s two eyes and eyebrows across the frame, sudden wide pupils, headband edge at the top. No full figure.',
 'p10-2':'A huge abstract ink stroke sprawls over a floor-sized sheet; Gensai lunges forward in a wide stance dragging a giant brush, fresh ink crosses the paper edge onto wooden floor. A small child watches at the far side; no headband on child, no actual writing.',
 'p10-3':'Gensai kneels beside the small child, his open palm resting gently on the child\'s spiky hair; both faces are seen at the same height. No teenager.',
 'p10-4':'Only the old man\'s face and glasses, eyes visible through the lenses, brows serious but caring, mouth quietly speaking.',
 'p11-1':'The old master kneels upright and presents the giant brush horizontally on both open palms toward the camera; his face solemn above the shaft.',
 'p11-2':'Frame the boy\'s face looking downward and one open palm in the foreground, black ink beads emerge from skin and flow as a thin stream into the wooden brush handle held by the opposite hand. No lettering on palm.',
 'p11-3':'Long-distance view, Hiyori a small suspended figure surrounded by tendrils; her face turned toward image left, lower silhouette fading into dots, not a second girl.',
 'p11-4':'He rises from a crouch with straightening knees, one thumb wipes the corner of his mouth and the other hand supports the brush over his shoulder; broad defiant grin.',
 'p12-1':'Foreshortened complete figure lunging straight toward the lens, front knee lifted, back foot kicking behind, both fists around the same shaft and bristles sweeping behind; open shouting mouth.',
 'p12-2':'The one-eyed ink monster is at the far center; at least six long ink tendrils shoot outward toward the camera like converging whips, their tips enlarged by perspective.',
 'p12-3':'His knees tuck toward his chest, body completely above two horizontal incoming tendrils crossing below his shoes. The giant brush sweeps upward in both hands with an ink ribbon trailing its single bristle tip.',
 'p13-1':'View upward from the road: Souma a complete airborne silhouette against a gigantic moon near upper left, hands high overhead lifting the brush; far below is the ink monster\'s head. No extra figures.',
 'p13-2':'Extreme macro of only the giant ink-soaked brush tip, individual bristles fan outward and droplets radiate from the center. A short part of the wooden shaft enters from the left. Do not draw a portrait.',
 'p13-3':'Face close-up, headband tails streaming outside frame, eyes fiercely focused and mouth wide in a roaring grin; one cheek ink smudge.',
 'p14-1':'Wide panoramic single view. Souma at upper left swings downward with both hands, the brush tip draws a colossal diagonal ink wave from upper left toward lower right, and Nagui recoils at lower center. Keep the right half mostly simple dark sky and a broad smooth ink wave for a later overlaid calligraphy character. Keep the bottom left simple rooftops behind future inset panels. No inset panels in the art itself.',
 'p14-2':'Extreme close-up of the single white eye embedded in black ink; a thin jagged crack crosses the white surface like broken porcelain. No whole monster body.',
 'p14-3':'Tight face crop, eyelids lift a little and a small bright catchlight returns to her eyes; tear on cheek and bob bangs frame her face.',
 'p16-1':'Its towering ink torso splits vertically into two uneven masses, mouth opens in a silent scream, eye distorted; long tendrils loosen and fall away.',
 'p16-2':'Two complete airborne figures. Souma wraps his left arm beneath Hiyori\'s back to catch her, her knees and loose arms dropping with gravity; his right hand holds the giant brush away from her. Exactly two separate people, no fused limbs.',
 'p16-3':'His forearm snaps the brush outward to finish a broad abstract ink stroke; dozens of small blank white paper scraps reverse direction and fly toward the foreground. No actual letters.',
 'p17-1':'The recognizable one-eyed ink silhouette tears into hundreds of separate droplets and loose white paper fragments, expanding outward like a burst; background street stays intact.',
 'p17-2':'His knees rest on asphalt and his arms support her shoulders and knees across his lap, her eyes closed peacefully; blank paper and small ink droplets descend in moonlight. Two separate figures.',
 'p17-3':'A quiet face close-up, shoulders relax, eyes soften and a small tired smile replaces the fighting expression, tiny dried cut at lip.',
 'p17-4':'Only one hand holding a rectangular student ID card, school uniform cuff visible. A portrait photo resembles Souma; all printed name and label fields are blank white, with a few tiny ink flecks drifting away. No letters or numbers anywhere.',
 'p18-1':'Bright morning returns, small uniformed students chat naturally around low desks, nobody looks toward the camera. Same room as the beginning, not a modern lecture hall.',
 'p18-2':'He steps through the partially opened wooden sliding door, one foot inside and one hand lifted in an open friendly wave, brush slung diagonally on his back.',
 'p18-3':'Two uniformed classmates pause and turn their heads toward image right, brows raised, blank puzzled expressions, hands motionless above their desks.',
 'p18-4':'The teacher lowers her rectangular glasses slightly with one finger and holds an open attendance book in the other hand; pages have only faint horizontal ruling and blank fields, no readable writing.',
 'p19-1':'His index finger rubs the smudged cheek, shoulders slightly slumped, a brave awkward half-smile; he sits isolated near the back wall.',
 'p19-2':'Profile of the boy gazing out through the wooden window frame, outside sky luminous white with light cloud screentone, both hands resting still.',
 'p19-3':'She leans over an old calligraphy sheet on her low desk, one hand touching her forehead and the other holding the paper edge. A single wild abstract black ink splash overruns every paper edge, no readable writing.',
 'p19-4':'Macro of the bottom corner of rough practice paper held by her fingers; irregular black brush marks stop before a small clean corner area reserved for later signature lettering. No face and no actual signature.',
 'p19-5':'She pushes abruptly upward from the low desk, hips rising and eyes wide with tears; a lightweight wooden chair behind her tilts backward on two legs. Show both hands leaving the tabletop and clear startled body motion.',
 'p20-1':'Her shoulders turn toward the camera and her face follows, tears glint but mouth curves into a small relieved teasing smile, star hairclip visible.',
 'p20-2':'Intimate crop from the eyes to the mouth, gentle eye contact and a soft slightly open smile, bob bangs at frame edges, no full body.',
 'p20-3':'His eyes widen and fill with tears while his mouth opens into an enormous toothy smile, eyebrows lifted with relief, headband and cheek smudge retained.',
 'p20-4':'Wide rear view: the two students walk away side by side in the lower middle, full bodies small within the scenery; giant brush diagonally on Souma\'s back, Hiyori\'s bob and long skirt recognizable. Bright morning river and broad pale sky dominate.',
};
for (const p of data) {
  const geo = layout.find(x=>x.id===`p${p.page}`).panels.find(x=>x.id===p.id);
  const xs=geo.polygon.map(x=>x.x),ys=geo.polygon.map(x=>x.y);
  const ratio=(Math.max(...xs)-Math.min(...xs))/(Math.max(...ys)-Math.min(...ys));
  const target=1_550_000;
  const w=Math.round(Math.sqrt(target*ratio)/64)*64,h=Math.round(Math.sqrt(target/ratio)/64)*64;
  let location=p.flashback?locations.shop: p.page===4||p.id==='p20-4'?locations.river:p.page<=3||p.page>=18?locations.classroom:locations.street;
  if(p.id==='p5-1') location='The old shop exterior on the same residential street at dusk.';
  if(p.id==='p1-1') location='Rooftop water tank above the same low Japanese residential town, narrow streets and utility poles below, a huge full moon in the night sky.';
  let direction=p.direction.replace(/the small signature/g,'an abstract brush mark').replace(/printed name field/g,'blank name field');
  const prompt=[location,direction,actions[p.id],p.flashback?'Soft nostalgic flashback mood, lighter screentone.':'',
    p.id==='p1-1'||p.id==='p14-1'?'':'Upper right is simple plain wall, light sky or uncluttered dark sky appropriate to this location, kept clear for later balloons; never draw a white box.',
    'Use references only for character identity and clothes; change the camera and body pose to the specified scene, never copy the reference sheet layout. Keep faces, hands and action inside the central 85 percent so a cover crop preserves them.'
  ].filter(Boolean).join(' ');
  const main=p.chars.find(c=>c!=='childSouma');
  spec.panels.push({id:p.id,w,h,chars:p.chars,...(main?{context:[spec.refs[main]]}:{}),...(p.id==='p1-1'||p.id==='p14-1'?{style:'styleFullBleed'}:{}),prompt});
}
writeFileSync(join(root,'art/cand/prompts.json'),JSON.stringify(spec,null,2)+'\n');
const canonical=structuredClone(spec);
canonical.refs=Object.fromEntries(Object.keys(spec.refs).map(c=>[c,`../chars/${c}.png`]));
canonical.panels.forEach(p=>{if(p.context)p.context=p.context.map(f=>f.replace('../../chars/','../chars/'));});
writeFileSync(join(root,'art/prompts.json'),JSON.stringify(canonical,null,2)+'\n');
console.log(`Wrote ${spec.panels.length} prompts with bleed-inclusive aspect ratios`);
