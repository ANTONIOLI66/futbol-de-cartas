// Importador de sofifa: lee la página copiada de un jugador y la convierte en carta.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
  const C=await import('./work/site/dist/pes-converter.mjs');const R=require('./work/site/dist/tactical-rules.js');
  const page=fs.readFileSync(path.join(__dirname,'test-fixtures','sofifa-rodrygo.txt'),'utf8');
  const noisy=page+'\nComentarios\navatar\nUsuario\n2 Puntos7 days ago\nCome to Milan\n';
  assert(C.isSofifa(noisy));assert(!C.isSofifa('Name: Joaquín Navarro\nSpeed: 78'));
  const p=C.parseSofifa(noisy);
  assert.equal(p.name,'Rodrygo Silva de Goes');assert.equal(p.overall,84);assert.deepEqual(p.positions,['EI','ED','DC','MI','MD','MCO']);assert.equal(p.role,'DEL');
  assert.equal(Object.keys(p.attributes).length,34);
  // «Reflejos» aparece dos veces y «Potencia» es apartado y atributo.
  assert.equal(p.attributes.reactions,82);assert.equal(p.attributes.gk_reflexes,5);assert.equal(p.attributes.shot_power,76);assert.equal(p.attributes.def_awareness,24);
  assert(!p.raw.includes('Milan'),'el texto guardado no lleva comentarios');
  const card=C.convertSofifa(noisy);
  assert.deepEqual({ritmo:card.ritmo,fisico:card.fisico,defensa:card.defensa,regate:card.regate,pase:card.pase,tiro:card.tiro},{ritmo:8,fisico:5,defensa:2,regate:8,pase:7,tiro:6});
  assert.equal(card.role,'DEL');assert.equal(R.inferRole(card),'DEL');assert.equal(card.pes6.source,'sofifa');
  assert.throws(()=>C.convertSofifa(noisy,'keeper'),/no es portero/);
  const keeper=page.replace('EI ED DC MI MD MCO','POR');assert.throws(()=>C.convertSofifa(keeper,'player'),/es portero/);
  const k=C.convertSofifa(keeper,'keeper');assert(Object.keys(C.KEEPER).every(s=>Number.isInteger(k[s])&&k[s]>=1&&k[s]<=10));
  // Mismo formato en inglés.
  const en=page.replace('84 Valoración general','84 Overall rating').replace('EI ED DC MI MD MCO','LW RW ST').replace('Ofensiva','Attacking').replace('Definición','Finishing');
  assert.equal(C.parseSofifa(en).attributes.finishing,79);assert.equal(C.parseSofifa(en).role,'DEL');
  assert.throws(()=>C.convertSofifa('84 Valoración general'),/Valoración general/);
  // PES 6: «CBT» es central.
  assert.equal(R.inferRole({pes6:{fields:{'registred positions':'★CBT'}}}),'DEF');
  console.log('PASS sofifa: nombre, posiciones y rol, 34 atributos (Reflejos/Potencia repetidos), sin comentarios, conversión 1–10, portero/jugador, inglés; CBT = DEF');
})().catch(e=>{console.error(e);process.exit(1);});
