// Reglas puras del modo táctico v2 (sin navegador): mazo único, límite de mano, tácticas gastadas,
// descanso, regla de emergencia, tablero simétrico, disparos y una simulación corta CPU contra CPU.
const assert=require('node:assert/strict');
const R=require('./work/site/dist/tactical-rules.js'),AI=require('./work/site/dist/ai-strategy.js'),SIM=require('./tools/sim-tactical.cjs');
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const roster=Array.from({length:10},(_,i)=>({id:i+1,role:i<4?'DEF':i<7?'MED':'DEL',ritmo:7,fisico:7,defensa:7,regate:7,pase:7,tiro:7}));
const chosen=['pared','presion','fuera'];
const ok=d=>assert.deepEqual(R.deckProblems(d,roster),[]);

// Mano inicial válida: 5 cartas, al menos 3 jugadores; si no, se vuelve a repartir.
let redeals=0;
for(let seed=1;seed<=2000;seed++){const d=R.newDeck(roster,chosen,rng(seed));ok(d);assert.equal(d.hand.length,5);assert(R.playersIn(d.hand).length>=3);assert.equal(d.pile.length,8);redeals+=d.deals-1;}
assert(redeals>0,'algún reparto debe repetirse (5 cartas con 3 tácticas pueden dar menos de 3 jugadores)');
assert.throws(()=>R.newDeck(roster,['pared','pared','fuera']),/3 tácticas distintas/);assert.throws(()=>R.newDeck(roster,['pared','fuera']));
{let calls=0;const fixed=()=>{calls++;return 0;};const d=R.newDeck(roster,chosen,fixed);assert(R.playersIn(d.hand).length>=3);}

// Integridad del mazo durante miles de turnos aleatorios, con límite de mano y tácticas gastadas.
for(let seed=1;seed<=300;seed++){
 const random=rng(seed),d=R.newDeck(roster,chosen,random);
 for(let turn=0;turn<30;turn++){
  R.draw(d,random);
  while(R.needsDiscard(d)){const token=d.hand[Math.floor(random()*d.hand.length)];R.discardCard(d,token);}
  assert(d.hand.length<=R.HAND_LIMIT);ok(d);
  R.ensurePlayer(d,random);
  const players=R.playersIn(d.hand);assert(players.length>=1,'siempre hay un jugador para jugar');
  R.playPlayer(d,players[Math.floor(random()*players.length)]);
  const tactics=R.tacticsIn(d.hand);if(tactics.length&&random()<.5){const before=d.hand.length;R.playTactic(d,tactics[0],random);assert.equal(d.hand.length,before,'jugar táctica roba una carta al momento');}
  ok(d);assert.equal(d.spent.length+R.tacticsIn([...d.hand,...d.pile]).length,3);
  if(turn===14){R.recoverSpent(d,random);assert.equal(d.spent.length,0);ok(d);}
 }
}

// Tácticas gastadas: no vuelven al descarte ni al rebarajar; solo en el descanso.
{
 const d={chosen:[...chosen],hand:[1,2,3,'pared','presion'],pile:[],discard:[4,5,6,7,8,9,10],spent:['fuera'],selected:null};ok(d);
 R.playTactic(d,'pared',rng(3));assert.deepEqual(d.spent,['fuera','pared']);assert(!d.discard.includes('pared'));assert.equal(d.hand.length,5,'roba tras jugar la táctica (rebaraja el descarte)');
 assert(d.pile.every(t=>typeof t==='number'),'al rebarajar solo vuelven jugadores');ok(d);
 R.discardCard(d,'presion');assert.deepEqual(d.spent,['fuera','pared','presion']);ok(d);
 const back=R.recoverSpent(d,rng(4));assert.equal(back,3);assert.equal(d.spent.length,0);assert.equal(R.tacticsIn(d.pile).length,3);ok(d);
}
// Límite de mano: 6 cartas; a la 7.ª hay que descartar. El jugador descartado va al descarte.
{
 const d={chosen:[...chosen],hand:[1,2,3,4,5,'pared'],pile:[6,'presion'],discard:[7,8,9,10],spent:['fuera'],selected:null};
 assert(!R.needsDiscard(d));R.draw(d);assert(R.needsDiscard(d));R.discardCard(d,1);assert(!R.needsDiscard(d));assert(d.discard.includes(1));ok(d);
 assert.throws(()=>R.discardCard(d,99));assert.throws(()=>R.playPlayer(d,'pared'));assert.throws(()=>R.playTactic(d,'colocado'));
}
// Regla de emergencia: se revelan cartas hasta sacar un jugador; las tácticas reveladas van al fondo.
{
 const d={chosen:[...chosen],hand:['pared'],pile:['presion','fuera',3],discard:[1,2,4,5,6,7,8,9,10],spent:[],selected:null};ok(d);
 const r=R.ensurePlayer(d,rng(5));assert.equal(r.player,3);assert.deepEqual(r.revealed,['presion','fuera']);assert.deepEqual(d.hand,['pared',3]);assert.deepEqual(d.pile,['presion','fuera']);ok(d);
 assert.equal(R.ensurePlayer(d,rng(5)),null,'con jugador en mano no hace nada');
 const e={chosen:[...chosen],hand:['pared','presion','fuera'],pile:[],discard:[1,2,3,4,5,6,7,8,9,10],spent:[],selected:null};
 const r2=R.ensurePlayer(e,rng(6));assert.equal(typeof r2.player,'number');assert.equal(R.playersIn(e.hand).length,1);ok(e);
}
// Cambio de tácticas en el descanso.
{
 const d={chosen:[...chosen],hand:[1,2,3,'pared','presion'],pile:[4,5,6],discard:[7,8,9,10],spent:['fuera'],selected:'pared'};
 R.recoverSpent(d,rng(7));const c=R.changeTactics(d,['desborde','presion','colocado'],rng(8));
 assert.deepEqual(c.removed.sort(),['fuera','pared']);assert.equal(c.replaced,1);assert.equal(d.hand.length,5,'se roba una carta por cada táctica retirada de la mano');assert.equal(d.selected,null);
 assert.deepEqual(d.chosen,['desborde','presion','colocado']);assert.deepEqual(R.deckProblems(d,roster),[]);
 assert.throws(()=>R.changeTactics(d,['desborde']));
}

// Tablero simétrico: mismos atributos a la misma distancia de cada portería; 4 y 6 = Ritmo o Regate.
for(const center of ['ritmo','fisico','pase','regate','defensa']){
 const b=R.board(center);assert.equal(b.length,11);
 for(let k=1;k<=4;k++)assert.deepEqual([b[k].stat,b[k].choice],[b[10-k].stat,b[10-k].choice],'casilla '+k+' simétrica');
 assert.deepEqual(b[4].choice,['ritmo','regate']);assert.deepEqual(b[6].choice,['ritmo','regate']);
 assert.equal(R.cellStat(b,4,'regate'),'regate');assert.equal(R.cellStat(b,6,null),'ritmo');assert.equal(R.cellStat(b,3,'regate'),'pase');assert.equal(R.cellStat(b,0,null),'tiro');
}
for(const side of ['A','B'])for(const role of ['DEF','MED','DEL'])assert.equal([1,2,3,4,5,6,7,8,9].filter(k=>R.zoneBonus({role},k,side)).length,3);
// Desborde vale en ambas opciones; el defensor usa el mismo atributo.
assert.equal(R.bonus('desborde','ritmo','A','A',false),2);assert.equal(R.bonus('desborde','regate','B','B',false),2);assert.equal(R.bonus('desborde','pase','A','A',false),0);

// Disparos: sin bonus de zona y Disparo colocado +1.
assert.equal(R.zoneBonus({role:'DEL'},0,'A'),0);assert.equal(R.zoneBonus({role:'DEL'},10,'B'),0);assert.equal(R.zoneBonus({role:'DEL'},2,'A'),1);
assert.deepEqual(R.parts({role:'DEL',tiro:7},{side:'A',stat:'tiro',ball:0,type:'colocado',initiator:'A',shot:true}),{base:7,zone:0,tactic:1,total:8});
assert.equal(R.bonus('colocado','tiro','A','A',true),1);assert.equal(R.bonus('pared','pase','A','A',false),2);assert.equal(R.bonus('presion','tiro','B','A',true),0);
assert.deepEqual(R.shotOutcome({initiator:'A',shotTotal:10,saveTotal:9}),{goal:true,turn:'B',ball:5});
assert.deepEqual(R.shotOutcome({initiator:'A',shotTotal:9,saveTotal:10}),{goal:false,turn:'A',ball:5});
assert.deepEqual(R.shotOutcome({initiator:'B',shotTotal:7,saveTotal:10}),{goal:false,turn:'A',ball:5});
// Movimiento y efectos defensivos.
assert.equal(R.movement(3,'A',5,'fuera','B').ball,2);assert.equal(R.movement(7,'B',5,'fuera','A').ball,8);assert.equal(R.movement(5,'A',1,'cobertura','B').ball,4);assert.equal(R.movement(5,'A',4,'cobertura','B').ball,3);
assert.deepEqual(R.duelOutcome({ball:5,initiator:'A',totalA:9,totalB:9}),{diff:0,winner:null,ball:5,turn:'B',shot:false,effect:''});
const shotDuel=R.duelOutcome({ball:2,initiator:'A',totalA:12,totalB:9});assert.equal(shotDuel.ball,0);assert(shotDuel.shot);
assert.equal(R.duelOutcome({ball:2,initiator:'A',totalA:12,totalB:9,types:{B:'fuera'}}).shot,false);

// Simulación corta: integridad, límite de tácticas por parte y casi nunca sin jugador.
const sim=SIM.run({matches:120,seed:7});
assert.equal(sim.integrityErrors,0);assert(sim.maxTacticsInOneHalf<=3);assert(sim.emergencyTurnsPct<.01);assert(sim.shotsPerMatch>0);
console.log(`PASS mazo único (2000 repartos, ${redeals} repetidos), integridad en 9000 turnos, tácticas gastadas/descanso/cambio, límite de mano, emergencia, tablero simétrico, disparo sin zona y colocado +1. Simulación corta: ${sim.goalsPerMatch.toFixed(2)} goles/partido, ${(sim.conversion*100).toFixed(1)} % conversión.`);
