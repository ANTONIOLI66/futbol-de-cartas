(function(root){
 'use strict';
 /* Reglas puras del modo táctico (sin interfaz). Las usan el juego, la IA, las pruebas y el simulador. */
 const ROLES={DEF:'Defensa',MED:'Medio',DEL:'Delantero'};
 const TACTICS={
  pared:{name:'Pared',text:'+2 Pase al atacar',kind:'bonus',amount:2},
  desborde:{name:'Desborde',text:'+2 Ritmo o Regate al atacar',kind:'bonus',amount:2},
  presion:{name:'Presión alta',text:'+2 al atributo al defender',kind:'bonus',amount:2},
  cobertura:{name:'Cobertura',text:'Si pierdes: −2 avance rival (mín. 1)',kind:'movement'},
  fuera:{name:'Fuera de juego',text:'Si llega a tiro: retrocede 2; sigue atacando',kind:'movement'},
  colocado:{name:'Disparo colocado',text:'+1 Tiro al disparar',kind:'bonus',amount:1}
 };
 const HAND_START=5,HAND_LIMIT=6,MIN_START_PLAYERS=3,TACTICS_PER_TEAM=3;
 const CHOICE_STATS=['ritmo','regate'];
 function inferRole(p){
  if(ROLES[p?.role])return p.role;
  const f=p?.pes6?.fields||{},raw=f['registred positions']||f['registered positions']||f.positions||'';
  const pos=String(raw).replace(/★/g,'').trim().split(/[, /]+/)[0].toUpperCase();
  if(['CB','CBT','CWP','SW','SB','WB'].includes(pos))return 'DEF';
  if(['DMF','CMF','AMF','SMF','DM','CM','AM','SM'].includes(pos))return 'MED';
  if(['CF','SS','WF','ST'].includes(pos))return 'DEL';return null;
 }
 function shuffle(input,rng=Math.random){const arr=[...input];for(let i=arr.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];}return arr;}

 /* ---------- Mazo único: jugadores (id numérico) + 3 tácticas (texto) ---------- */
 const isTactic=token=>typeof token==='string';
 const playersIn=list=>list.filter(t=>!isTactic(t));
 const tacticsIn=list=>list.filter(isTactic);
 function validChoice(chosen){return Array.isArray(chosen)&&chosen.length===TACTICS_PER_TEAM&&new Set(chosen).size===TACTICS_PER_TEAM&&chosen.every(t=>!!TACTICS[t]);}
 // Mano inicial de 5 con al menos 3 jugadores; si no, se vuelve a barajar y repartir.
 function newDeck(cards,chosen,rng=Math.random){
  if(!validChoice(chosen))throw new Error('Cada equipo debe elegir 3 tácticas distintas.');
  const ids=cards.map(c=>c.id);let pile,hand,deals=0;
  do{pile=shuffle([...ids,...chosen],rng);hand=pile.splice(0,HAND_START);deals++;}
  while(playersIn(hand).length<MIN_START_PLAYERS&&deals<1000);
  return {chosen:[...chosen],hand,pile,discard:[],spent:[],selected:null,deals};
 }
 // Al agotarse el mazo, se baraja el descarte (solo contiene jugadores).
 function refill(deck,rng=Math.random){if(!deck.pile.length&&deck.discard.length){deck.pile=shuffle(deck.discard,rng);deck.discard=[];return true;}return false;}
 function draw(deck,rng=Math.random){refill(deck,rng);if(!deck.pile.length)return null;const token=deck.pile.shift();deck.hand.push(token);return token;}
 function needsDiscard(deck){return deck.hand.length>HAND_LIMIT;}
 // Descartar por el límite de mano: el jugador va al descarte; la táctica queda gastada hasta el descanso.
 function discardCard(deck,token){
  const index=deck.hand.indexOf(token);if(index<0)throw new Error('La carta no está en la mano.');
  deck.hand.splice(index,1);if(isTactic(token)){deck.spent.push(token);if(deck.selected===token)deck.selected=null;}else deck.discard.push(token);
 }
 function playPlayer(deck,id){
  const index=deck.hand.indexOf(id);if(index<0||isTactic(id))throw new Error('El jugador no está en la mano.');
  deck.hand.splice(index,1);deck.discard.push(id);
 }
 // La táctica jugada queda gastada y se roba una carta al momento.
 function playTactic(deck,type,rng=Math.random){
  const index=deck.hand.indexOf(type);if(index<0||!isTactic(type))throw new Error('La táctica no está en la mano.');
  deck.hand.splice(index,1);deck.spent.push(type);return draw(deck,rng);
 }
 // Regla de emergencia: si no hay jugadores en la mano, se revelan cartas hasta sacar uno.
 // Las tácticas reveladas vuelven al fondo del mazo.
 function ensurePlayer(deck,rng=Math.random){
  if(playersIn(deck.hand).length)return null;
  const revealed=[];let player=null;
  while(player==null){refill(deck,rng);if(!deck.pile.length)break;const token=deck.pile.shift();if(isTactic(token))revealed.push(token);else player=token;}
  deck.pile.push(...revealed);if(player!=null)deck.hand.push(player);
  return {player,revealed};
 }
 // Descanso: las tácticas gastadas vuelven al mazo y se baraja.
 function recoverSpent(deck,rng=Math.random){const back=deck.spent.length;deck.pile=shuffle([...deck.pile,...deck.spent],rng);deck.spent=[];deck.selected=null;return back;}
 // Cambio de tácticas en el descanso: las retiradas salen de mano/mazo/gastadas y se roba una carta
 // por cada una que estuviera en la mano. Las nuevas entran en el mazo y se baraja.
 function changeTactics(deck,chosen,rng=Math.random){
  if(!validChoice(chosen))throw new Error('Elige 3 tácticas distintas.');
  const removed=deck.chosen.filter(t=>!chosen.includes(t)),added=chosen.filter(t=>!deck.chosen.includes(t));
  if(!removed.length)return {removed,added,replaced:0};
  let replaced=0;
  for(const type of removed){
   const h=deck.hand.indexOf(type);if(h>=0){deck.hand.splice(h,1);replaced++;}
   deck.pile=deck.pile.filter(t=>t!==type);deck.spent=deck.spent.filter(t=>t!==type);
   if(deck.selected===type)deck.selected=null;
  }
  deck.pile=shuffle([...deck.pile,...added],rng);deck.chosen=[...chosen];
  for(let i=0;i<replaced;i++)draw(deck,rng);
  return {removed,added,replaced};
 }
 // Integridad: cada jugador y cada táctica elegida aparece exactamente una vez.
 function deckProblems(deck,cards){
  const problems=[],all=[...deck.hand,...deck.pile,...deck.discard,...deck.spent];
  const ids=cards.map(c=>c.id),count=t=>all.filter(x=>x===t).length;
  for(const id of ids)if(count(id)!==1)problems.push('Jugador '+id+' aparece '+count(id)+' veces');
  for(const type of deck.chosen)if(count(type)!==1)problems.push('Táctica '+type+' aparece '+count(type)+' veces');
  if(all.length!==ids.length+deck.chosen.length)problems.push('Número de cartas incorrecto: '+all.length);
  if(deck.discard.some(isTactic))problems.push('Hay tácticas en el descarte');
  if(deck.spent.some(t=>!isTactic(t)))problems.push('Hay jugadores entre las tácticas gastadas');
  return problems;
 }

 /* ---------- Campo, bonus y movimiento ---------- */
 function zone(ball,side){const homeZone=ball<=3?'DEL':ball>=7?'DEF':'MED';return side==='A'?homeZone:homeZone==='MED'?'MED':homeZone==='DEL'?'DEF':'DEL';}
 // El bonus de zona solo existe en las casillas de duelo (1-9); nunca al disparar.
 function zoneBonus(card,ball,side){if(ball<1||ball>9)return 0;return card?.role===zone(ball,side)?1:0;}
 function eligible(type,stat,side,initiator,shot){const attack=side===initiator;
  if(type==='colocado')return shot&&attack;
  if(shot)return false;
  if(type==='pared')return attack&&stat==='pase';
  if(type==='desborde')return attack&&CHOICE_STATS.includes(stat);
  return ['presion','cobertura','fuera'].includes(type)&&!attack;
 }
 function bonus(type,stat,side,initiator,shot){return eligible(type,stat,side,initiator,shot)&&TACTICS[type]?.kind==='bonus'?TACTICS[type].amount:0;}
 // Total de una carta de campo: valor + zona (solo duelos) + táctica.
 function parts(card,{side,stat,ball,type=null,initiator,shot=false}){
  const base=Number(card?.[stat])||0,zoneValue=shot?0:zoneBonus(card,ball,side),tactic=bonus(type,stat,side,initiator,shot);
  return {base,zone:zoneValue,tactic,total:base+zoneValue+tactic};
 }
 function movement(ball,winner,amount,defenderTactic,defender){
  let travel=amount,effect='';
  if(winner!==defender&&defenderTactic==='cobertura'){travel=Math.max(1,travel-2);effect='Cobertura reduce el avance en 2 (mínimo 1).';}
  let dest=Math.max(0,Math.min(10,ball+(winner==='A'?-travel:travel)));
  if(winner!==defender&&defenderTactic==='fuera'&&(dest===0||dest===10)){dest=dest===0?2:8;effect='Fuera de juego: retrocede 2 casillas y no hay disparo todavía.';}
  return {ball:dest,effect,travel:Math.abs(dest-ball)};
 }
 // Resultado de un duelo de campo a partir de los totales (dados incluidos).
 function duelOutcome({ball,initiator,totalA,totalB,types={}}){
  const diff=totalA-totalB;
  if(!diff)return {diff,winner:null,ball,turn:initiator==='A'?'B':'A',shot:false,effect:''};
  const winner=diff>0?'A':'B',defender=initiator==='A'?'B':'A',move=movement(ball,winner,Math.abs(diff),types[defender]||null,defender);
  return {diff,winner,ball:move.ball,turn:winner,shot:move.ball===0||move.ball===10,effect:move.effect};
 }
 // Disparo: gol si el tiro supera al portero; si el portero gana por 3 o más, ataca el rival.
 function shotOutcome({initiator,shotTotal,saveTotal}){
  const goal=shotTotal>saveTotal,other=initiator==='A'?'B':'A';
  return {goal,turn:goal||saveTotal-shotTotal>=3?other:initiator,ball:5};
 }
 // Casillas 4 y 6: "Ritmo o Regate", elige el atacante. El tablero es simétrico.
 function board(center){
  const stats=['defensa','fisico','pase','choice',center,'choice','pase','fisico','defensa'];
  return [{key:0,label:'Tiro A',shoot:true},...stats.map((stat,i)=>stat==='choice'?
   {key:i+1,label:String(i+1),stat:CHOICE_STATS[0],choice:[...CHOICE_STATS]}:
   {key:i+1,label:i===4?'Centro':String(i+1),center:i===4,stat}),{key:10,label:'Tiro B',shoot:true}];
 }
 function cellStat(cells,ball,choice){const cell=cells.find(c=>c.key===ball);if(!cell)return null;if(cell.shoot)return 'tiro';if(cell.choice)return cell.choice.includes(choice)?choice:cell.stat;return cell.stat;}
 const api={ROLES,TACTICS,HAND_START,HAND_LIMIT,MIN_START_PLAYERS,TACTICS_PER_TEAM,CHOICE_STATS,inferRole,shuffle,
  isTactic,playersIn,tacticsIn,validChoice,newDeck,refill,draw,needsDiscard,discardCard,playPlayer,playTactic,ensurePlayer,recoverSpent,changeTactics,deckProblems,
  zone,zoneBonus,eligible,bonus,parts,movement,duelOutcome,shotOutcome,board,cellStat};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;if(root)root.TacticalRules=api;
})(typeof window!=='undefined'?window:null);
