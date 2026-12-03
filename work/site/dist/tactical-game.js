/* Integración del modo táctico (v2: mazo único). Las reglas del modo clásico y sus partidas guardadas no cambian. */
const TACTICAL_VERSION=2;
let tacticalStartChoice=null,tacticPickerMode=null,tacticPickerSelection=[];
function isTactical(){return state.mode==='tactical';}
function configurePitch(){SHOOT_LINE_B=isTactical()?10:12;START_BALL=isTactical()?5:6;document.body.classList.toggle('tactical-game',isTactical());}
function tacticalRoster(side){return side==='A'?state.homeCards:state.awayCards;}
function tacticalCards(side){const hand=state.tactical?.[side]?.hand||[];return tacticalRoster(side).filter(c=>hand.includes(c.id));}
function tacticalHandTactics(side){return TacticalRules.tacticsIn(state.tactical?.[side]?.hand||[]);}
function tacticalLeft(side){const d=state.tactical[side];return d.chosen.length-d.spent.length;}
function tacticalInitiator(){return state.shotMode?state.shotAttacker:state.turn;}
function tacticalCell(ball=state.ball){return BOARD.find(c=>c.key===ball);}
function tacticalChoiceCell(){return !state.shotMode&&!!tacticalCell()?.choice;}
function tacticalStat(){return state.shotMode?'tiro':TacticalRules.cellStat(BOARD,state.ball,state.tactical?.statChoice);}
function tacticalType(side){return state.tactical?.[side]?.selected||null;}
function tacticalParts(card,side,stat=tacticalStat(),ball=state.ball){
 const keeper=state.shotMode&&side!==state.shotAttacker&&!card?.role;
 if(!card||keeper)return {base:0,zone:0,tactic:0,total:0};
 return TacticalRules.parts(card,{side,stat,ball,type:tacticalType(side),initiator:tacticalInitiator(),shot:state.shotMode});
}
function tacticalMath(card){return `${card.base}${card.zone?' + zona '+card.zone:''}${card.tactic?' + '+TacticalRules.TACTICS[card.tacticType].name+' '+card.tactic:''}`;}

/* ---------- Inicio, turnos y descanso ---------- */
function initTactical(chosenA){
 const fallback=CardAI.pickTactics(state.homeCards);
 const A=TacticalRules.newDeck(state.homeCards,TacticalRules.validChoice(chosenA)?chosenA:fallback);
 const B=TacticalRules.newDeck(state.awayCards,CardAI.pickTactics(state.awayCards));
 state.tactical={version:TACTICAL_VERSION,A,B,turns:0,statChoice:null,responseKey:null,halftimeWindow:false,emergencies:0};
 addLog(`Tus tácticas: ${A.chosen.map(t=>TacticalRules.TACTICS[t].name).join(', ')}. La IA ha elegido las suyas en secreto.`);
 beginTacticalTurn();
}
// usedHome/usedAway reflejan siempre el descarte real (se vacía al rebarajar el mazo).
function syncTacticalUsed(){const t=state.tactical;if(!t)return;state.usedHome=[...t.A.discard];state.usedAway=[...t.B.discard];}
function tacticalNeedsToPlay(){return state.shotMode?[state.shotAttacker]:['A','B'];}
function cpuDiscardTactical(){
 const t=state.tactical;
 while(TacticalRules.needsDiscard(t.B)){
  const pick=CardAI.chooseDiscard({hand:tacticalCards('B'),tactics:tacticalHandTactics('B'),minute:state.time,tacticsLeft:tacticalLeft('B'),rules:TacticalRules});
  TacticalRules.discardCard(t.B,pick.token);
  addLog(pick.kind==='tactic'?`La IA descarta una táctica (${TacticalRules.TACTICS[pick.token].name}) por el límite de mano.`:'La IA descarta un jugador por el límite de mano.');
 }
}
// Al empezar cada turno (duelo o disparo) cada equipo roba 1 carta.
function beginTacticalTurn(){
 const t=state.tactical;if(!t||state.matchEnded)return;
 t.statChoice=null;t.responseKey=null;
 for(const side of ['A','B'])TacticalRules.draw(t[side]);
 cpuDiscardTactical();
 t.A.mustDiscard=TacticalRules.needsDiscard(t.A);
 for(const side of tacticalNeedsToPlay()){
  const r=TacticalRules.ensurePlayer(t[side]);
  if(r){t.emergencies++;addLog(`${side==='A'?'No tienes':'La IA no tiene'} jugadores en la mano: se revelan cartas del mazo hasta sacar uno${r.revealed.length?' ('+r.revealed.length+' táctica'+(r.revealed.length>1?'s':'')+' al fondo del mazo)':''}.`);}
 }
 syncTacticalUsed();
}
function tacticalHalftime(){
 const t=state.tactical;
 for(const side of ['A','B'])TacticalRules.recoverSpent(t[side]);
 const diff=state.score.B-state.score.A,cpu=CardAI.pickTactics(state.awayCards,{scoreDiff:diff});
 const change=TacticalRules.changeTactics(t.B,cpu);
 if(change.removed.length)addLog('La IA cambia parte de sus tácticas en el descanso.');
 t.halftimeWindow=true;
}

/* ---------- Decisiones de la CPU ---------- */
function cpuTacticalDecision(known=null){
 const role=state.shotMode?'shot':known?'defense':'attack',cell=tacticalCell();
 const d=CardAI.chooseTactical({rules:TacticalRules,side:'B',hand:tacticalCards('B'),tactics:tacticalHandTactics('B'),tacticsLeft:tacticalLeft('B'),
  role,stat:tacticalStat(),statOptions:role==='attack'&&cell?.choice?cell.choice:null,shot:state.shotMode,known,
  opponents:state.homeCards,roster:state.awayCards,opponentRoster:state.homeCards,ownKeeper:state.keeperB,opponentKeeper:state.keeperA,
  board:BOARD,ball:state.ball,minute:state.time}); // Nunca recibe la mano oculta del humano.
 if(!d)return null;
 state.tactical.B.selected=d.type;state.aiDecision=d.decision;
 return d;
}
function chooseTacticalCPU(known=null){return cpuTacticalDecision(known)?.card||null;}
// Atributo propuesto en las casillas 4 y 6 cuando atacas tú: el mejor de tu mano (puedes cambiarlo).
function autoTacticalStat(){
 const cell=tacticalCell();let best=cell.choice[0],value=-1;
 for(const stat of cell.choice)for(const p of tacticalCards('A')){const v=TacticalRules.parts(p,{side:'A',stat,ball:state.ball,type:null,initiator:'A'}).total;if(v>value){value=v;best=stat;}}
 return best;
}
function prepareTacticalDuel(){
 if(state.resultPending||state.matchEnded||!state.tactical)return;
 syncTacticalUsed();
 const t=state.tactical,selected=getSelectedCard(),initiator=tacticalInitiator();
 if(initiator==='B'){
  if(!state.pendingCpuCard){const d=cpuTacticalDecision();state.pendingCpuCard=d?.card||null;if(d&&tacticalChoiceCell())t.statChoice=d.stat;}
 }else if(!state.shotMode&&tacticalChoiceCell()&&!t.statChoice)t.statChoice=autoTacticalStat();
 const type=t.A.selected;
 if(type&&(!t.A.hand.includes(type)||!TacticalRules.eligible(type,tacticalStat(),'A',initiator,state.shotMode)))t.A.selected=null;
 if(initiator==='A'&&!state.shotMode){
  const key=selected?`${selected.id}:${t.A.selected||''}:${t.statChoice||''}`:null;
  if(key&&t.responseKey!==key){state.pendingDefenseCard=chooseTacticalCPU({card:selected,type:t.A.selected});t.responseKey=key;}
  if(!selected){state.pendingDefenseCard=null;t.B.selected=null;t.responseKey=null;}
 }else if(state.shotMode&&initiator==='A'){t.B.selected=null;state.pendingDefenseCard=null;}
}

/* ---------- Acciones del jugador ---------- */
function tacticalLocked(){return state.resultPending||state.matchEnded;}
function selectTactic(type){
 if(!isTactical()||tacticalLocked()||state.tactical.A.mustDiscard)return;
 const t=state.tactical;
 if(type&&(!t.A.hand.includes(type)||!TacticalRules.eligible(type,tacticalStat(),'A',tacticalInitiator(),state.shotMode)))return;
 t.A.selected=t.A.selected===type?null:type;renderAll();
}
function chooseTacticalStat(stat){
 if(!isTactical()||tacticalLocked()||tacticalInitiator()!=='A'||!tacticalChoiceCell()||!tacticalCell().choice.includes(stat))return;
 state.tactical.statChoice=stat;renderAll();
}
function discardTacticalCard(token){
 const t=state.tactical;if(!isTactical()||!t?.A.mustDiscard||state.resultPending)return;
 if(!t.A.hand.includes(token))return;
 if(state.selectedCardId===token)state.selectedCardId=null;
 TacticalRules.discardCard(t.A,token);
 addLog(typeof token==='string'?`Descartas ${TacticalRules.TACTICS[token].name}: queda gastada hasta el descanso.`:`Descartas a ${state.homeCards.find(p=>p.id===token)?.name}.`);
 t.A.mustDiscard=TacticalRules.needsDiscard(t.A);
 if(!TacticalRules.playersIn(t.A.hand).length){const r=TacticalRules.ensurePlayer(t.A);if(r)t.emergencies++;}
 renderAll();
}

/* ---------- Selector de tácticas (antes del partido y en el descanso) ---------- */
function tacticModal(){
 let modal=document.getElementById('tacticModal');
 if(!modal){modal=document.createElement('div');modal.id='tacticModal';modal.className='tactic-modal';modal.hidden=true;modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');document.body.append(modal);}
 return modal;
}
function openTacticPicker(mode){
 tacticPickerMode=mode;
 const previous=mode==='halftime'?state.tactical?.A.chosen:state.tactical?.A?.chosen;
 if(TacticalRules.validChoice(previous))tacticPickerSelection=[...previous];
 else{const teams=database.teams||[],home=teams[Number($('homeSelect').value||0)];tacticPickerSelection=home?CardAI.pickTactics(normalizeTeam(home).players):['presion','desborde','pared'];}
 renderTacticPicker();
}
function toggleTacticPick(type){
 const i=tacticPickerSelection.indexOf(type);
 if(i>=0)tacticPickerSelection.splice(i,1);else if(tacticPickerSelection.length<3)tacticPickerSelection.push(type);
 renderTacticPicker();
}
function closeTacticPicker(){tacticPickerMode=null;const m=tacticModal();m.hidden=true;m.innerHTML='';}
function confirmTacticPicker(){
 if(!TacticalRules.validChoice(tacticPickerSelection))return;
 const chosen=[...tacticPickerSelection],mode=tacticPickerMode;closeTacticPicker();
 if(mode==='start'){tacticalStartChoice=chosen;try{startMatch();}finally{tacticalStartChoice=null;}return;}
 if(mode==='halftime'&&state.tactical?.halftimeWindow){
  const t=state.tactical,change=TacticalRules.changeTactics(t.A,chosen);
  if(change.removed.length)addLog(`Cambias tácticas en el descanso: ${chosen.map(x=>TacticalRules.TACTICS[x].name).join(', ')}.`);
  t.A.mustDiscard=TacticalRules.needsDiscard(t.A);t.responseKey=null;renderAll();
 }
}
function renderTacticPicker(){
 const modal=tacticModal(),n=tacticPickerSelection.length,half=tacticPickerMode==='halftime';
 modal.innerHTML=`<div class="tactic-modal-box">
  <h2>${half?'Descanso · cambia tus tácticas':'Elige tus 3 tácticas'}</h2>
  <p>${half?'Las tácticas gastadas ya han vuelto a tu mazo. Puedes cambiar las 3 para la segunda parte.':'Entran en tu mazo junto a tus 10 jugadores. Cada una se usa una vez por parte y vuelve en el descanso.'}</p>
  <div class="tactic-pick-grid">${Object.entries(TacticalRules.TACTICS).map(([type,info])=>{const on=tacticPickerSelection.includes(type);
   return `<button type="button" class="tactic-card tactic-pick" data-tactic="${type}" aria-pressed="${on}" onclick="toggleTacticPick('${type}')" ${!on&&n>=3?'disabled':''}><strong>${on?'✓ ':''}${info.name}</strong><small>${info.text}</small></button>`;}).join('')}</div>
  <div class="tactic-modal-actions"><span>${n}/3 elegidas</span>
   ${half||state.homeTeam?`<button type="button" class="tactic-clear" onclick="closeTacticPicker()">${half?'Mantener':'Cancelar'}</button>`:''}
   <button type="button" class="roll-duel tactic-confirm" onclick="confirmTacticPicker()" ${n===3?'':'disabled'}>${half?'Guardar tácticas':'Empezar partido'}</button></div></div>`;
 modal.hidden=false;
}

/* ---------- Interfaz ---------- */
function tacticalStatLabel(){return STAT_LABELS[tacticalStat()]||'Tiro';}
function renderTacticalExtras(){
 let area=document.getElementById('tacticalArea');
 // Cabecera y selector Ritmo/Regate encima de los jugadores; las tácticas debajo (se miran menos).
 if(!area){area=document.createElement('div');area.id='tacticalArea';area.className='tactic-area';$('myCards').after(area);}
 let head=document.getElementById('tacticalHead');if(!head){head=document.createElement('div');head.id='tacticalHead';head.className='tactic-area';$('myCards').before(head);}
 let banner=document.getElementById('zoneBanner');if(!banner){banner=document.createElement('div');banner.id='zoneBanner';banner.className='zone-banner';document.getElementById('miniField').after(banner);}
 let discard=document.getElementById('discardPanel');if(!discard){discard=document.createElement('div');discard.id='discardPanel';discard.className='tactic-modal';discard.setAttribute('role','dialog');discard.setAttribute('aria-modal','true');document.body.append(discard);}
 area.hidden=head.hidden=banner.hidden=!isTactical();
 if(!isTactical()||!state.tactical){discard.hidden=true;return;}
 const t=state.tactical,locked=tacticalLocked(),ball=state.resultPending?state.battle.fromBall:state.ball,z=TacticalRules.zone(ball,'A');
 const initiator=tacticalInitiator(),cell=tacticalCell();
 banner.innerHTML=`<strong>${{DEF:'ZONA DEFENSIVA',MED:'MEDIOCAMPO',DEL:'ZONA OFENSIVA'}[z]} · ${TacticalRules.ROLES[z].toUpperCase()} +1</strong><br>Rival: ${TacticalRules.ROLES[TacticalRules.zone(ball,'B')]} +1 · Al disparar no hay bonus de zona`;
 const field=document.getElementById('miniField');field.insertAdjacentHTML('afterbegin','<div class="zone-labels"><span>DEFENSA</span><span>MEDIOCAMPO</span><span>ATAQUE</span></div>');
 field.querySelectorAll('.mini-cell').forEach(el=>{const c=BOARD.find(x=>x.key===Number(el.dataset.cellKey));if(c?.choice)el.querySelector('.sub').textContent='R/R';});
 const players=tacticalCards('A').length,tactics=tacticalHandTactics('A');
 $('myTeamInfo').textContent=`Mano ${t.A.hand.length}/${TacticalRules.HAND_LIMIT} · ${players} jugador${players===1?'':'es'} · ${tactics.length} táctica${tactics.length===1?'':'s'} · Mazo ${t.A.pile.length} · Descarte ${t.A.discard.length}`;
 $('keeperInfo').textContent='Portero: atributo aleatorio, sin bonus de zona ni tácticas. No es una carta.';
 if(!locked&&state.shotMode&&state.shotAttacker==='B')$('myCards').inert=true;
 $('rivalInfo').textContent=`Mano rival: ${t.B.hand.length} cartas ocultas · Tácticas: ${tacticalLeft('B')}/3 esta parte · Mazo ${t.B.pile.length}`;
 // Selector Ritmo/Regate en las casillas 4 y 6.
 let statPicker='';
 if(!locked&&tacticalChoiceCell()){
  statPicker=initiator==='A'?`<div class="stat-choice" role="group" aria-label="Atributo de la casilla"><span>Casilla ${cell.label}: elige atributo</span>${cell.choice.map(s=>`<button type="button" data-stat="${s}" aria-pressed="${tacticalStat()===s}" onclick="chooseTacticalStat('${s}')">${STAT_LABELS[s]}</button>`).join('')}</div>`:
   `<div class="stat-choice"><span>Casilla ${cell.label}: la IA ataca con <strong>${tacticalStatLabel()}</strong>; defiendes con el mismo atributo.</span></div>`;
 }
 const halftime=t.halftimeWindow&&!locked?`<button type="button" class="tactic-clear halftime-change" onclick="openTacticPicker('halftime')">Descanso · cambiar tácticas</button>`:'';
 head.innerHTML=`<div class="tactic-heading"><span class="hand-count">TU MANO ${t.A.hand.length}/${TacticalRules.HAND_LIMIT} · ${players} jugador${players===1?'':'es'} · ${tactics.length} táctica${tactics.length===1?'':'s'}</span><span class="tactic-counter">Tácticas: ${tacticalLeft('A')}/3 esta parte</span></div>${statPicker}`;
 area.innerHTML=`<div class="tactic-hand">${tactics.map(type=>`<button type="button" class="tactic-card" data-tactic="${type}" aria-pressed="${t.A.selected===type}" onclick="selectTactic('${type}')" ${locked||t.A.mustDiscard||!TacticalRules.eligible(type,tacticalStat(),'A',initiator,state.shotMode)?'disabled':''}><span class="tactic-kind">TÁCTICA</span><strong>${TacticalRules.TACTICS[type].name}</strong><small>${TacticalRules.TACTICS[type].text}</small></button>`).join('')||'<p class="tactical-note">No tienes tácticas en la mano ahora mismo.</p>'}</div>
  <div class="tactic-actions"><button type="button" class="tactic-clear" onclick="selectTactic(null)" ${locked||!t.A.selected?'disabled':''}>Sin táctica</button>${halftime}</div>
  <p class="tactical-note">Una por equipo y jugada. Al usarla robas otra carta y queda gastada hasta el descanso. Las grises no se pueden usar ahora.</p>`;
 const best=Math.max(...tacticalCards('A').map(p=>tacticalParts(p,'A').total));
 document.querySelectorAll('#myCards .card').forEach(el=>{const id=Number(el.getAttribute('onclick')?.match(/\d+/)?.[0]),p=state.homeCards.find(c=>c.id===id);if(!p)return;const b=tacticalParts(p,'A'),isBest=b.total===best;el.classList.toggle('top-value',isBest);el.querySelectorAll('.stat').forEach(stat=>stat.classList.remove('best'));const index=['ritmo','fisico','defensa','regate','pase','tiro'].indexOf(tacticalStat());if(isBest&&index>=0)el.querySelectorAll('.stat')[index].classList.add('best');const role=document.createElement('span');role.className='role-chip'+(b.zone?' active':'');role.textContent=`JUGADOR · ${p.role}${b.zone?' · +1 ZONA':''}`;el.querySelector('.card-body').prepend(role);const stat=el.querySelector('.hand-stat strong');if(stat)stat.textContent=b.total;const label=el.querySelector('.hand-stat span');if(label)label.textContent=tacticalStatLabel();});
 if(!locked){
  const home=state.shotMode&&state.shotAttacker==='B'?null:getSelectedCard(),away=state.shotMode&&state.shotAttacker==='A'?null:state.pendingCpuCard||state.pendingDefenseCard;
  for(const [s,p,css] of [['A',home,'home'],['B',away,'away']])for(const el of document.querySelectorAll(`.battle-versus .battle-side.${css}`)){
   if(!p)continue;const b=tacticalParts(p,s),type=tacticalType(s);el.querySelector('.battle-total').textContent=b.total;
   el.querySelector('.battle-formula').textContent=`${tacticalStatLabel()} ${b.base}${b.zone?' + zona 1':''}${b.tactic?' + táctica '+b.tactic:''}`;
   if(type){const tag=document.createElement('div');tag.className='tactical-event';tag.textContent=TacticalRules.TACTICS[type].name;el.append(tag);}
  }
 }
 // Selector de descarte cuando hay más de 6 cartas.
 const showDiscard=t.A.mustDiscard&&!state.resultPending&&!state.matchEnded&&!tacticPickerMode;
 discard.hidden=!showDiscard;
 if(showDiscard){
  const cards=t.A.hand.map(token=>{
   if(typeof token==='string')return `<button type="button" class="discard-option is-tactic" data-token="${token}" onclick="discardTacticalCard('${token}')"><span class="tactic-kind">TÁCTICA</span><strong>${TacticalRules.TACTICS[token].name}</strong><small>Quedará gastada hasta el descanso</small></button>`;
   const p=state.homeCards.find(c=>c.id===token);
   return `<button type="button" class="discard-option" data-token="${token}" onclick="discardTacticalCard(${token})"><span class="tactic-kind">JUGADOR · ${p.role}</span><strong>${p.name}</strong><small>RIT ${p.ritmo} · FÍS ${p.fisico} · DEF ${p.defensa} · REG ${p.regate} · PAS ${p.pase} · TIR ${p.tiro}</small></button>`;
  }).join('');
  discard.innerHTML=`<div class="tactic-modal-box"><h2>Mano llena: descarta una carta</h2><p>Tienes ${t.A.hand.length} cartas y el máximo es ${TacticalRules.HAND_LIMIT}. El jugador irá al descarte; una táctica quedaría gastada hasta el descanso.</p><div class="discard-grid">${cards}</div></div>`;
 }else discard.innerHTML='';
}
function consumeTacticalTurn(played,types){
 const t=state.tactical;
 for(const side of ['A','B']){
  if(played[side]!=null)TacticalRules.playPlayer(t[side],played[side]);
  if(types[side])TacticalRules.playTactic(t[side],types[side]);
  t[side].selected=null;
 }
 t.turns++;t.halftimeWindow=false;
 syncTacticalUsed();t.responseKey=null;
 state.selectedCardId=null;state.pendingCpuCard=null;state.pendingDefenseCard=null;
}
function resolveTacticalTurn(){
 if(state.tactical?.A.mustDiscard)return;
 prepareTacticalDuel();const initiator=tacticalInitiator(),stat=tacticalStat(),shot=state.shotMode;
 const home=shot&&initiator==='B'?state.keeperA:getSelectedCard(),away=shot&&initiator==='A'?state.keeperB:initiator==='B'?state.pendingCpuCard:state.pendingDefenseCard;
 if(!home||!away)return;
 const types={A:tacticalType('A'),B:tacticalType('B')},played={},from=state.ball;
 logCpuDecision(initiator==='B'?away:!shot?away:null);
 const rolls={A:d6(),B:d6()};state.lastDice=`${rolls.A}-${rolls.B}`;
 let hp,ap;
 if(shot){const k=randomKeeperStatName(),shooter=initiator==='A'?home:away,keeper=initiator==='A'?away:home,s=tacticalParts(shooter,initiator,'tiro'),save={base:keeper[k]||0,zone:0,tactic:0,total:keeper[k]||0};
  hp=initiator==='A'?s:save;ap=initiator==='B'?s:save;
  const shotTotal=s.total+rolls[initiator],saveTotal=save.total+rolls[initiator==='A'?'B':'A'];
  setShotBattle(shooter,keeper,k,rolls[initiator],rolls[initiator==='A'?'B':'A'],shotTotal,saveTotal,initiator);
  played[initiator]=shooter.id;
  const out=TacticalRules.shotOutcome({initiator,shotTotal,saveTotal});
  if(out.goal)state.score[initiator]++;
  state.turn=out.turn;state.ball=out.ball;state.shotMode=false;state.shotAttacker=null;
  state.actionText=out.goal?'¡Gol! El balón vuelve al centro.':'El portero evita el gol. Balón al centro.';
 }else{
  hp=tacticalParts(home,'A',stat);ap=tacticalParts(away,'B',stat);
  const h=hp.total+rolls.A,a=ap.total+rolls.B;
  setDuelBattle(home,away,stat,rolls.A,rolls.B,h,a);played.A=home.id;played.B=away.id;
  const out=TacticalRules.duelOutcome({ball:from,initiator,totalA:h,totalB:a,types});
  state.turn=out.turn;
  if(!out.winner)state.actionText='Empate: cambia quien inicia.';
  else{state.ball=out.ball;state.battle.effect=out.effect;state.actionText=out.effect||'Duelo resuelto. Continúa el ganador.';
   if(out.shot){state.shotMode=true;state.shotAttacker=out.winner;state.actionText='Línea de tiro: otra carta de la mano debe disparar.';}
  }
 }
 for(const [side,part] of [['A',hp],['B',ap]])Object.assign(state.battle[side==='A'?'home':'away'],{zone:part.zone,tactic:part.tactic,tacticType:types[side],role:(side==='A'?home:away).role});
 for(const [side,type] of Object.entries(types))if(type)addLog(`${side==='A'?'Tú':'IA'} juega ${TacticalRules.TACTICS[type].name}.`);
 addLog(`${state.battle.title}: ${home.name} ${tacticalMath(state.battle.home)} + dado ${rolls.A} = ${state.battle.home.total}; ${away.name} ${tacticalMath(state.battle.away)} + dado ${rolls.B} = ${state.battle.away.total}.`);
 if(state.battle.effect)addLog(state.battle.effect);
 state.summaryText=state.actionText;state.showLastResult=true;
 consumeTacticalTurn(played,types);advanceTime();
 if(state.time===45)tacticalHalftime();
 beginTacticalTurn();
}
Object.assign(window,{selectTactic,chooseTacticalStat,discardTacticalCard,openTacticPicker,toggleTacticPick,closeTacticPicker,confirmTacticPicker});
