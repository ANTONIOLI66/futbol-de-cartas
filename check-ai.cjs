const assert=require('node:assert/strict'),path=require('node:path');
const ai=require('./work/site/dist/ai-strategy.js');
const {chromium}=require('playwright');
const card=(id,ritmo,pase,tiro=5)=>({id,name:'Carta '+id,ritmo,pase,tiro,defensa:5,fisico:5,regate:5});
const keeper={parada:6,reflejos:6,juego_aereo:6,uno_contra_uno:6};
const board=Array.from({length:13},(_,key)=>({key,stat:key===6?'ritmo':'pase',shoot:key===0||key===12}));
const cards=[card(1,8,10),card(2,7,3),card(3,4,3),card(4,4,3),card(5,4,3)];
const ctx={cards,role:'defense',stat:'ritmo',knownOpponent:card(10,6,5),opponents:[card(10,6,5)],board,ball:6,direction:1,minute:12,opponentKeeper:keeper,ownKeeper:keeper};
(async()=>{
 assert.equal(ai.duelOdds(7,7).win,15/36);assert.equal(ai.duelOdds(7,7).tie,6/36);assert.equal(ai.duelOdds(8,7).win,21/36);assert.equal(ai.duelOdds(10,4).win,1);assert.equal(ai.duelOdds(4,10).loss,1);
 for(let a=1;a<=10;a++)for(let b=1;b<=10;b++){const o=ai.duelOdds(a,b);assert(Math.abs(o.win+o.tie+o.loss-1)<1e-12);assert.equal(o.win,ai.duelOdds(b,a).loss);}
 assert.equal(ai.shotChance(7,keeper),21/36);assert.equal(ai.resetHorizon(12,10),3);assert.equal(ai.resetHorizon(39,10),1);assert.equal(ai.resetHorizon(42,10),0);assert.equal(ai.resetHorizon(45,10),3);assert.equal(ai.resetHorizon(87,10),0);assert.equal(ai.resetHorizon(12,1),0);assert.equal(ai.resetHorizon(12,2),1);
 assert.equal(ai.choose(ctx).card.id,2,'reserve unique passer while taking viable duel');assert.match(ai.choose(ctx).reason,/pase/);assert.equal(ai.choose({...ctx,minute:42}).card.id,1,'spend the strong card before reset');assert.equal(ai.choose({...ctx,minute:87}).card.id,1,'no conservation beyond final whistle');
 const dangerous={...ctx,cards:cards.map(c=>({...c,ritmo:c.id===1?8:3})),knownOpponent:card(10,9,5)};assert.equal(ai.choose(dangerous).card.id,1,'do not save the best card at the cost of an ineffective response');
 const shots={...ctx,role:'shot',stat:'tiro',minute:87,cards:[card(1,9,9,4),card(2,4,4,9)]};assert.equal(ai.choose(shots).card.id,2);assert.equal(ai.choose(shots).win,ai.shotChance(9,keeper));
 const before=JSON.stringify(ctx);const chosen=ai.choose(ctx);assert.equal(JSON.stringify(ctx),before,'planning never consumes or mutates cards');assert.deepEqual(ai.choose(ctx),chosen,'deterministic decision without dice access');assert.equal(ai.choose({...ctx,cards:[]}),null);
 const attack={...ctx,role:'attack'};assert.equal(ai.choose({...attack,knownOpponent:card(99,1,1)}).card.id,ai.choose({...attack,knownOpponent:card(99,10,10)}).card.id,'attack-first ignores hidden selection');
 // ---- Modo táctico v2 ----
 const R=require('./work/site/dist/tactical-rules.js');
 assert(ai.tacticCost(0,3)>ai.tacticCost(30,3),'caro al principio de la parte');assert.equal(ai.tacticCost(39,3),0);assert.equal(ai.tacticCost(87,1),0);assert(ai.tacticCost(48,3)>1);
 assert(ai.tacticCost(0,1)>ai.tacticCost(0,3),'más caro cuantas menos quedan');assert(ai.tacticCost(36,1)<ai.tacticCost(0,1)/3,'casi gratis al final de cada parte');
 const tp=(id,role,stats)=>({id,name:'T'+id,role,ritmo:6,fisico:6,defensa:6,regate:6,pase:6,tiro:6,...stats});
 const tRoster=Array.from({length:10},(_,i)=>tp(i+1,i<4?'DEF':i<7?'MED':'DEL'));const tRival=tRoster.map(p=>({...p,id:p.id+100}));
 const tk={parada:7,reflejos:7,juego_aereo:7,uno_contra_uno:7},tBoard=R.board('fisico');
 const tctx=extra=>({rules:R,side:'B',hand:tRoster.slice(0,4),tactics:['fuera','cobertura','presion'],tacticsLeft:3,opponents:tRival,roster:tRoster,opponentRoster:tRival,ownKeeper:tk,opponentKeeper:tk,board:tBoard,ball:5,minute:30,...extra});
 // Fuera de juego y Cobertura se guardan si el rival no puede llegar a la línea de tiro.
 for(let m=0;m<=42;m+=3){const far=ai.chooseTactical(tctx({role:'defense',stat:'fisico',ball:5,minute:m,known:{card:tRival[0],type:null}}));assert(!['fuera','cobertura'].includes(far.type),'minuto '+m);}
 // Si el rival puede llegar (balón en la casilla 8 y atacante fuerte), al final de la parte sí las usa.
 const near=ai.chooseTactical(tctx({role:'defense',stat:'defensa',ball:8,minute:42,known:{card:tp(150,'DEL',{defensa:9}),type:null}}));assert(near.type,'usa una táctica defensiva cuando hay peligro y es gratis');
 const reach=ai.defensiveValue(R,'fuera',{ball:8,attacker:'A',attackTotal:9,defendTotal:6,opponentGoal:.5});assert(reach.reach>0&&reach.value>0);
 assert.equal(ai.defensiveValue(R,'fuera',{ball:5,attacker:'A',attackTotal:5,defendTotal:7,opponentGoal:.5}).reach,0);assert(ai.defensiveValue(R,'fuera',{ball:5,attacker:'A',attackTotal:6,defendTotal:6,opponentGoal:.5}).reach>0);
 // Casillas 4 y 6: la IA elige el atributo (aquí Regate, mucho mejor que Ritmo).
 const dribblers=tRoster.slice(0,4).map(p=>({...p,ritmo:3,regate:9}));
 const atk=ai.chooseTactical(tctx({side:'B',hand:dribblers,role:'attack',stat:'ritmo',statOptions:['ritmo','regate'],ball:6,tactics:[]}));assert.equal(atk.stat,'regate');
 const atk2=ai.chooseTactical(tctx({side:'A',hand:dribblers.map(p=>({...p,ritmo:9,regate:3})),role:'attack',stat:'ritmo',statOptions:['ritmo','regate'],ball:4,tactics:[]}));assert.equal(atk2.stat,'ritmo');
 // Ataque sin ver la mano rival: la carta conocida no influye.
 const a1=ai.chooseTactical(tctx({role:'attack',stat:'pase',ball:3,tactics:['pared']})),before2=JSON.stringify(tctx({}).hand);assert.equal(JSON.stringify(tRoster.slice(0,4)),before2);
 assert.equal(a1.card.id,ai.chooseTactical(tctx({role:'attack',stat:'pase',ball:3,tactics:['pared'],known:{card:tp(9,'DEL',{pase:1}),type:null}})).card.id);
 // Disparo colocado: cuando queda poco es gratis y la IA lo usa.
 assert.equal(ai.chooseTactical(tctx({role:'shot',stat:'tiro',shot:true,ball:10,minute:87,tactics:['colocado'],tacticsLeft:1})).type,'colocado');
 // Elección de 3 tácticas y descartes.
 const picks=ai.pickTactics(tRoster);assert(R.validChoice(picks));assert(R.validChoice(ai.pickTactics(tRoster,{scoreDiff:-2})));assert.notDeepEqual(ai.pickTactics(tRoster,{scoreDiff:-2}),ai.pickTactics(tRoster,{scoreDiff:2}));
 const passers=tRoster.map(p=>({...p,pase:9}));assert(ai.pickTactics(passers).includes('pared'),'plantilla de pasadores elige Pared');
 const weak=tp(77,'DEF',{ritmo:2,fisico:2,defensa:2,regate:2,pase:2,tiro:2});
 assert.deepEqual(ai.chooseDiscard({hand:[...tRoster.slice(0,5),weak],tactics:['pared'],minute:10,tacticsLeft:3,rules:R}),{token:77,kind:'player'});
 assert.equal(ai.chooseDiscard({hand:tRoster.slice(0,3),tactics:['pared','cobertura','presion','fuera'],minute:10,tacticsLeft:3,rules:R}).kind,'tactic');
 const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:412,height:915},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.emulateMedia({reducedMotion:'reduce'});await page.goto('http://127.0.0.1:4173');await page.locator('#startMatchBtn').click();
 await page.evaluate(()=>{state.turn='B';state.pendingCpuCard=null;state.selectedCardId=null;renderAll();});const first=await page.evaluate(()=>({id:state.pendingCpuCard.id,decision:state.aiDecision,log:[...state.log]}));assert.equal(first.decision.estimate,true);assert.equal(first.decision.role,'attack');
 for(const selected of await page.evaluate(()=>state.homeCards.map(c=>c.id))){await page.evaluate(id=>selectCard(id),selected);assert.equal(await page.evaluate(()=>state.pendingCpuCard.id),first.id,'human selection cannot change revealed CPU card');assert.deepEqual(await page.evaluate(()=>state.log),first.log,'render/selection cannot spam strategic log');}
 const checkpoint=await page.evaluate(()=>JSON.stringify({id:state.pendingCpuCard.id,decision:state.aiDecision}));await page.reload();await page.waitForFunction(()=>state.homeTeam&&state.pendingCpuCard);assert.equal(await page.evaluate(()=>JSON.stringify({id:state.pendingCpuCard.id,decision:state.aiDecision})),checkpoint,'reload preserves revealed decision');
 await page.locator('#desktopBattleArena .roll-duel').click();await page.waitForFunction(()=>state.resultPending);assert.equal(await page.evaluate(()=>state.log.filter(s=>s.startsWith('IA ·')).length),1);assert.match(await page.locator('#logList').innerText(),/estimación de victoria/);const after=await page.evaluate(()=>JSON.stringify({time:state.time,score:state.score}));await page.evaluate(()=>playTurn());assert.equal(await page.evaluate(()=>JSON.stringify({time:state.time,score:state.score})),after);assert.equal(await page.evaluate(()=>state.log.filter(s=>s.startsWith('IA ·')).length),1);
 await page.reload();await page.waitForFunction(()=>state.resultPending);assert.equal(await page.evaluate(()=>state.log.filter(s=>s.startsWith('IA ·')).length),1,'reload does not duplicate log');
 await page.evaluate(()=>{startMatch();state.turn='A';state.selectedCardId=null;state.pendingDefenseCard=null;renderAll();});assert.equal(await page.evaluate(()=>state.pendingDefenseCard),null,'no defender before human attack');await page.locator('#myCards .card').first().click();const defense=await page.evaluate(()=>({d:state.aiDecision,base:getSelectedCard()[getCellStat(state.ball)],cpu:state.pendingDefenseCard[getCellStat(state.ball)]}));assert.equal(defense.d.role,'defense');assert.equal(defense.d.estimate,false);assert.equal(defense.d.win,ai.duelOdds(defense.cpu,defense.base).win);
 await page.evaluate(()=>{startMatch();state.time=42;state.turn='B';state.pendingCpuCard=null;state.selectedCardId=null;renderAll();});assert.equal(await page.evaluate(()=>state.aiDecision.horizon),0);await page.locator('#myCards .card').first().click();await page.locator('#desktopBattleArena .roll-duel').click();await page.waitForFunction(()=>state.duelPhase==='result');assert.equal(await page.evaluate(()=>state.time),45);await page.locator('#desktopBattleArena .next-duel').click();assert.equal(await page.evaluate(()=>state.usedAway.length),0);if(await page.evaluate(()=>state.turn==='B'))assert.equal(await page.evaluate(()=>state.aiDecision.horizon),3);
 await page.evaluate(()=>{startMatch();state.usedAway=state.awayCards.slice(1).map(c=>c.id);state.turn='B';state.pendingCpuCard=null;renderAll();});assert.equal(await page.evaluate(()=>state.aiDecision.horizon),0);assert.equal(await page.evaluate(()=>state.pendingCpuCard.id),await page.evaluate(()=>state.awayCards[0].id));
 await page.evaluate(()=>{startMatch();state.time=87;state.ball=12;state.turn='B';enterShotMode('B');renderAll();});assert.equal(await page.evaluate(()=>state.aiDecision.role),'shot');assert.equal(await page.evaluate(()=>state.pendingCpuCard.tiro),await page.evaluate(()=>Math.max(...availableAwayCards().map(c=>c.tiro))));
 await page.locator('#desktopBattleArena .roll-duel').click();await page.waitForFunction(()=>state.duelPhase==='result');await page.locator('[data-tab="log"]').click();await page.screenshot({path:path.join(__dirname,'outputs/ai-log-v10.png'),fullPage:true});
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS tactical AI (tactic price by time/stock, offside/cover only under threat, Ritmo/Regate choice, pre-match picks, discards); exact dice/keeper probabilities; conservation and urgency; reset/final horizons; strong-threat defense; attack fairness; immutable cards; one decision log per turn; reload; halftime; deck exhaustion; final shot');
})().catch(e=>{console.error(e);process.exit(1)});
