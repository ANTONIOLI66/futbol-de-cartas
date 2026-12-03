// Prueba en navegador del modo táctico v2 (mazo único). Las reglas puras están en check-tactical-deck.cjs.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const R=require('./work/site/dist/tactical-rules.js'),AI=require('./work/site/dist/ai-strategy.js');
const {chromium}=require('playwright');
(async()=>{
 const keeper={parada:7,reflejos:7,juego_aereo:7,uno_contra_uno:7};
 console.log('Disparo con valores iguales (7 contra portero 7): '+(AI.shotChance(7,keeper)*100).toFixed(1)+' % sin táctica, '+(AI.shotChance(8,keeper)*100).toFixed(1)+' % con Disparo colocado (+1). Ya no hay bonus de zona al disparar.');
 const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:412,height:915},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.emulateMedia({reducedMotion:'reduce'});
 const noOverflow=async label=>{for(const width of [320,360,412]){await page.setViewportSize({width,height:915});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+label+' at '+width);}await page.setViewportSize({width:412,height:915});};
 const integrity=async()=>assert.deepEqual(await page.evaluate(()=>[TacticalRules.deckProblems(state.tactical.A,state.homeCards),TacticalRules.deckProblems(state.tactical.B,state.awayCards)]),[[],[]]);
 await page.goto('http://127.0.0.1:4173');await page.locator('#matchMode').selectOption('tactical');await page.locator('#startMatchBtn').click();

 // E · Pantalla de elección de 3 tácticas antes del partido.
 const modal=page.locator('#tacticModal');await modal.waitFor({state:'visible'});
 assert.equal(await modal.locator('.tactic-pick').count(),6);assert.equal(await modal.locator('.tactic-pick[aria-pressed=true]').count(),3,'propone 3 tácticas');
 while(await modal.locator('.tactic-pick[aria-pressed=true]').count())await modal.locator('.tactic-pick[aria-pressed=true]').first().click();
 assert(await modal.locator('.tactic-confirm').isDisabled());
 for(const type of ['pared','colocado','desborde'])await modal.locator(`.tactic-pick[data-tactic="${type}"]`).click();
 assert.equal(await modal.locator('.tactic-pick:disabled').count(),3,'no se puede elegir una cuarta');assert.match(await modal.innerText(),/3\/3 elegidas/);
 await noOverflow('picker');await page.screenshot({path:path.join(__dirname,'outputs/tactical-picker-mobile.png')});
 await modal.locator('.tactic-confirm').click();assert(await modal.isHidden());
 assert.equal(await page.locator('.mini-cell').count(),11);assert.equal(await page.evaluate(()=>START_BALL),5);assert((await page.locator('[data-cell-key="10"]').boundingBox()).x<(await page.locator('[data-cell-key="0"]').boundingBox()).x);
 const start=await page.evaluate(()=>({v:state.tactical.version,A:state.tactical.A,B:state.tactical.B}));
 assert.equal(start.v,2);assert.deepEqual(start.A.chosen,['pared','colocado','desborde']);assert(R.validChoice(start.B.chosen));
 assert.equal(start.A.hand.length,6,'mano inicial de 5 + robo del primer turno');assert(R.playersIn(start.A.hand).length>=3);assert.equal(start.B.hand.length,6);
 await integrity();assert.equal(await page.locator('#tacticalHead .tactic-counter').innerText(),'Tácticas: 3/3 esta parte');
 assert.match(await page.locator('#tacticalHead .hand-count').innerText(),/TU MANO 6\/6/);
 assert.equal(await page.locator('[data-cell-key="4"] .sub').innerText(),'R/R');assert.equal(await page.locator('[data-cell-key="6"] .sub').innerText(),'R/R');

 // Estado controlado: todos los valores a 7 y manos fijas.
 const photo='data:image/jpeg;base64,'+fs.readFileSync(path.join(__dirname,'test-fixtures/player-120.jpg')).toString('base64');
 await page.evaluate(photo=>{for(const p of [...state.homeCards,...state.awayCards]){p.photo_data=photo;for(const s of Object.keys(STAT_LABELS))p[s]=7;}for(const k of [state.keeperA,state.keeperB])for(const s of ["parada","reflejos","juego_aereo","uno_contra_uno"])k[s]=7;
  const H=state.homeCards,A=state.tactical.A,B=state.tactical.B;state.turn='A';state.ball=3;
  A.hand=[H[7].id,H[8].id,H[0].id,H[4].id,'pared','colocado'];A.pile=[...H.filter(p=>!A.hand.includes(p.id)).map(p=>p.id),'desborde'];A.discard=[];A.spent=[];A.selected=null;A.mustDiscard=false;
  B.hand=state.awayCards.slice(0,6).map(p=>p.id);B.pile=[...state.awayCards.slice(6).map(p=>p.id),...B.chosen];B.discard=[];B.spent=[];B.selected=null;
  state.selectedCardId=null;state.pendingDefenseCard=null;state.pendingCpuCard=null;state.tactical.responseKey=null;renderAll();},photo);
 await integrity();
 assert.equal(await page.locator('#myCards .card').count(),4);assert.equal(await page.locator('#tacticalArea .tactic-hand .tactic-card').count(),2);
 assert(await page.locator('#tacticalArea .tactic-card[data-tactic="colocado"]').isDisabled(),'Disparo colocado no se puede usar en un duelo');
 await page.evaluate(()=>selectCard(state.homeCards[7].id));await page.locator('#tacticalArea .tactic-card[data-tactic="pared"]').click();assert.equal(await page.evaluate(()=>tacticalType('A')),'pared');assert.match(await page.locator('#desktopBattleArena .home .battle-formula').innerText(),/7 \+ zona 1 \+ táctica 2/);
 await page.screenshot({path:path.join(__dirname,'outputs/tactical-mobile.png'),fullPage:true});const saved=await page.evaluate(()=>JSON.stringify(state.tactical));await page.reload();await page.waitForFunction(()=>state.mode==='tactical'&&state.homeTeam);assert.equal(await page.evaluate(()=>JSON.stringify(state.tactical)),saved);assert.equal(await page.locator('.mini-cell').count(),11);

 // Duelo con Pared: suma exacta, táctica gastada, robo inmediato + robo del turno siguiente.
 await page.evaluate(()=>{const old=d6,rolls=[4,3];d6=()=>rolls.shift();playTurn();d6=old;});await page.waitForFunction(()=>state.duelPhase==='result');
 const result=await page.evaluate(()=>({battle:state.battle,time:state.time,t:state.tactical,shot:state.shotMode}));
 assert.equal(result.battle.home.total,14);assert.equal(result.battle.home.zone,1);assert.equal(result.battle.home.tactic,2);assert.equal(result.time,3);
 assert.deepEqual(result.t.A.spent,['pared']);assert(!result.t.A.discard.includes('pared'));assert.equal(result.t.A.hand.length,6);assert(result.shot);
 assert.equal(await page.locator('#tacticalHead .tactic-counter').innerText(),'Tácticas: 2/3 esta parte');
 const frozen=await page.evaluate(()=>JSON.stringify(state.tactical));await page.reload();await page.waitForFunction(()=>state.resultPending);assert.equal(await page.evaluate(()=>JSON.stringify(state.tactical)),frozen);

 // A · Disparo: sin bonus de zona y Disparo colocado +1.
 await page.locator('#desktopBattleArena .next-duel').click();await page.evaluate(()=>selectCard(state.homeCards[8].id));await page.locator('#tacticalArea .tactic-card[data-tactic="colocado"]').click();
 await page.evaluate(()=>{const old=d6;d6=()=>3;playTurn();d6=old;});await page.waitForFunction(()=>state.duelPhase==='result');
 const shot=await page.evaluate(()=>({home:state.battle.home,away:state.battle.away,score:state.score,spent:state.tactical.A.spent,B:state.tactical.B.hand.length}));
 assert.equal(shot.home.total,11);assert.equal(shot.home.zone,0);assert.equal(shot.home.tactic,1);assert.equal(shot.away.zone,0);assert.equal(shot.score.A,1);assert.deepEqual(shot.spent,['pared','colocado']);
 assert.equal(shot.B,6,'el portero no es carta: el rival no gasta, roba al empezar el turno (7) y la IA descarta hasta 6');
 assert(await page.evaluate(()=>state.log.some(l=>/La IA descarta/.test(l))));await integrity();

 // Orden de revelado: el ataque de la CPU no cambia con la selección del humano.
 await page.locator('#desktopBattleArena .next-duel').click();
 await page.evaluate(()=>{if(state.tactical.A.mustDiscard)discardTacticalCard(TacticalRules.playersIn(state.tactical.A.hand)[0]);state.turn='B';state.ball=5;state.pendingCpuCard=null;state.tactical.B.selected=null;renderAll();});
 const cpu=await page.evaluate(()=>({id:state.pendingCpuCard?.id,tactic:state.tactical.B.selected}));assert(cpu.id);
 for(const id of await page.evaluate(()=>TacticalRules.playersIn(state.tactical.A.hand))){await page.evaluate(id=>selectCard(id),id);assert.equal(await page.evaluate(()=>state.pendingCpuCard?.id),cpu.id);assert.equal(await page.evaluate(()=>state.tactical.B.selected),cpu.tactic);}
 await page.locator('#desktopBattleArena .roll-duel').click();await page.waitForFunction(()=>state.duelPhase==='result');await page.locator('#desktopBattleArena .next-duel').click();

 // B · Casillas 4 y 6: atacas tú y eliges Ritmo o Regate; la IA defiende con el mismo atributo.
 const reset=async(ball,turn)=>page.evaluate(([ball,turn])=>{const A=state.tactical.A;A.mustDiscard=false;
  if(!A.hand.includes('desborde')){A.pile=A.pile.filter(t=>t!=='desborde');A.spent=A.spent.filter(t=>t!=='desborde');const out=TacticalRules.playersIn(A.hand).length>3&&A.hand.length>=6?TacticalRules.playersIn(A.hand)[0]:null;if(out!=null){A.hand.splice(A.hand.indexOf(out),1);A.pile.push(out);}A.hand.push('desborde');}
  state.ball=ball;state.turn=turn;state.shotMode=false;state.shotAttacker=null;state.selectedCardId=null;state.pendingCpuCard=null;state.pendingDefenseCard=null;state.tactical.statChoice=null;state.tactical.responseKey=null;A.selected=null;state.tactical.B.selected=null;renderAll();},[ball,turn]);
 await reset(4,'A');await integrity();
 const buttons=page.locator('#tacticalHead .stat-choice button');assert.equal(await buttons.count(),2);assert(['ritmo','regate'].includes(await page.evaluate(()=>state.tactical.statChoice)));
 await page.locator('#tacticalHead .stat-choice button[data-stat="regate"]').click();assert.equal(await page.evaluate(()=>tacticalStat()),'regate');
 await page.evaluate(()=>selectCard(TacticalRules.playersIn(state.tactical.A.hand)[0]));
 assert.equal(await page.evaluate(()=>state.aiDecision.stat),'regate','la IA responde con Regate');assert.equal(await page.evaluate(()=>state.aiDecision.role),'defense');
 assert(!(await page.locator('#tacticalArea .tactic-card[data-tactic="desborde"]').isDisabled()),'Desborde vale con Regate');await page.locator('#tacticalArea .tactic-card[data-tactic="desborde"]').click();
 assert.match(await page.locator('#desktopBattleArena .home .battle-formula').innerText(),/^Regate 7.*táctica 2/);assert.match(await page.locator('#desktopBattleArena .battle-title').innerText(),/Regate/);
 await page.locator('#tacticalHead .stat-choice button[data-stat="ritmo"]').click();assert.equal(await page.evaluate(()=>state.aiDecision.stat),'ritmo','cambiar de atributo recalcula la defensa');assert.equal(await page.evaluate(()=>tacticalType('A')),'desborde','Desborde sigue valiendo con Ritmo');
 await page.screenshot({path:path.join(__dirname,'outputs/tactical-stat-choice-mobile.png'),fullPage:true});
 // La CPU ataca en la casilla 6 y elige el atributo; tú no tienes botones.
 await reset(6,'B');const cpuStat=await page.evaluate(()=>({choice:state.tactical.statChoice,ai:state.aiDecision.stat,role:state.aiDecision.role}));
 assert(['ritmo','regate'].includes(cpuStat.choice));assert.equal(cpuStat.choice,cpuStat.ai);assert.equal(cpuStat.role,'attack');assert.equal(await page.locator('#tacticalHead .stat-choice button').count(),0);assert.match(await page.locator('#tacticalHead .stat-choice').innerText(),/la IA ataca con/);

 // C/E · Límite de mano: con 7 cartas hay que descartar antes de jugar.
 await reset(5,'A');await page.evaluate(()=>{const A=state.tactical.A;while(A.hand.length<7){if(!A.pile.length){A.pile=A.discard;A.discard=[];}A.hand.push(A.pile.shift());}A.mustDiscard=TacticalRules.needsDiscard(A);renderAll();});
 const panel=page.locator('#discardPanel');assert(await panel.isVisible());assert.equal(await panel.locator('.discard-option').count(),7);await noOverflow('discard');await page.screenshot({path:path.join(__dirname,'outputs/tactical-discard-mobile.png')});
 const timeBefore=await page.evaluate(()=>state.time);await page.evaluate(()=>{selectCard(TacticalRules.playersIn(state.tactical.A.hand)[0]);playTurn();});assert.equal(await page.evaluate(()=>state.selectedCardId),null);assert.equal(await page.evaluate(()=>state.time),timeBefore,'no se juega con la mano por encima del límite');
 const tacticOption=panel.locator('.discard-option.is-tactic').first(),discarded=await tacticOption.getAttribute('data-token');await tacticOption.click();
 assert(await panel.isHidden());assert(await page.evaluate(t=>state.tactical.A.spent.includes(t)&&!state.tactical.A.hand.includes(t),discarded),'táctica descartada = gastada');assert.equal(await page.evaluate(()=>state.tactical.A.hand.length),6);await integrity();

 // C · Descanso: las tácticas gastadas vuelven y se pueden cambiar.
 await page.evaluate(()=>{state.time=42;selectCard(TacticalRules.playersIn(state.tactical.A.hand)[0]);});
 await page.evaluate(()=>{const old=d6;d6=()=>3;playTurn();d6=old;});await page.waitForFunction(()=>state.duelPhase==='result');
 const half=await page.evaluate(()=>({time:state.time,A:state.tactical.A.spent.length,B:state.tactical.B.spent.length,w:state.tactical.halftimeWindow,log:state.log.join('|')}));
 assert.equal(half.time,45);assert.equal(half.A,0);assert.equal(half.B,0);assert(half.w);assert.match(half.log,/DESCANSO: las tácticas gastadas vuelven/);await integrity();
 await page.locator('#desktopBattleArena .next-duel').click();assert.equal(await page.locator('#tacticalHead .tactic-counter').innerText(),'Tácticas: 3/3 esta parte');
 await page.evaluate(()=>{if(state.tactical.A.mustDiscard)discardTacticalCard(TacticalRules.playersIn(state.tactical.A.hand)[0]);});
 await page.locator('#tacticalArea .halftime-change').click();await modal.waitFor({state:'visible'});assert.match(await modal.innerText(),/Descanso/);
 const current=await page.evaluate(()=>state.tactical.A.chosen);await modal.locator(`.tactic-pick[data-tactic="${current[0]}"]`).click();await modal.locator('.tactic-pick[data-tactic="presion"]').click();await modal.locator('.tactic-confirm').click();
 const changed=await page.evaluate(()=>state.tactical.A.chosen);assert(changed.includes('presion')&&!changed.includes(current[0]));await integrity();

 // Partido completo: integridad del mazo en cada turno y la mano nunca pasa de 6 al jugar.
 let guard=0;while(!(await page.evaluate(()=>state.matchEnded))&&guard++<40){
  if(await page.evaluate(()=>state.resultPending))await page.locator('#desktopBattleArena .next-duel').click();
  if(await page.evaluate(()=>state.tactical.A.mustDiscard))await page.locator('#discardPanel .discard-option').first().click();
  assert(await page.evaluate(()=>state.tactical.A.hand.length<=6&&state.tactical.B.hand.length<=6));
  await page.evaluate(()=>{if(!(state.shotMode&&state.shotAttacker==='B'))selectCard(availableHomeCards()[0].id);playTurn();});
  await page.waitForFunction(()=>state.duelPhase==='result');await integrity();
  if(guard===1)assert.equal(await page.evaluate(()=>state.tactical.halftimeWindow),false,'el cambio de tácticas solo antes de la primera jugada de la 2.ª parte');
 }
 assert.equal(await page.evaluate(()=>state.time),90);assert(guard<=30);
 await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>startMatch());await modal.locator('.tactic-confirm').click();await page.screenshot({path:path.join(__dirname,'outputs/tactical-desktop.png'),fullPage:true});await noOverflow('game');

 // F · Una partida táctica guardada con la versión 1 no rompe el juego: aviso y partida nueva.
 await page.evaluate(()=>{persistMatch=()=>{};const q=JSON.parse(localStorage.getItem('futbol-cartas-active-v2'));q.state.tactical={version:1,A:{hand:[1,2,3,4],pile:[],discard:[],tactics:['pared'],tacticPile:[],tacticDiscard:[]},B:{hand:[],pile:[],discard:[],tactics:[],tacticPile:[],tacticDiscard:[]},duels:0};q.updatedAt=Date.now()+1e7;localStorage.setItem('futbol-cartas-active-v2',JSON.stringify(q));localStorage.setItem('futbol-cartas-screen','game');});
 await page.reload();await page.waitForFunction(()=>/versión anterior/.test(document.getElementById('dbStatus').textContent));
 assert(await page.locator('#setupPanel').isVisible());assert(await page.locator('#gamePanel').isHidden());assert.equal(await page.locator('#matchMode').inputValue(),'tactical');assert.equal(await page.evaluate(()=>localStorage.getItem('futbol-cartas-active-v2')),null);
 await page.locator('#startMatchBtn').click();await modal.locator('.tactic-confirm').click();assert.equal(await page.evaluate(()=>state.tactical.version),2);

 // El modo clásico no cambia.
 await page.evaluate(()=>backToMenu());await page.locator('#matchMode').selectOption('classic');await page.locator('#startMatchBtn').click();assert(await modal.isHidden());assert.equal(await page.locator('.mini-cell').count(),13);assert.equal(await page.locator('#myCards .card').count(),10);assert(await page.locator('#tacticalArea').isHidden());assert(await page.locator('#discardPanel').isHidden());
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS v2: elección de 3 tácticas, mano mixta y contador, Pared/colocado con sumas exactas, disparo sin zona, tácticas gastadas, guardado y recarga, orden de revelado CPU, Ritmo/Regate humano y CPU, límite de mano con selector, descanso con recuperación y cambio, partido completo con integridad, guardado v1 rechazado, móvil/escritorio, clásico intacto');
})().catch(e=>{console.error(e);process.exit(1)});
