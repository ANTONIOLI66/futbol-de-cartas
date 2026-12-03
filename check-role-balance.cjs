// Simplified equal-stat sensitivity experiment, not a claim of complete tactical balance.
// v2: mazo único (10 jugadores + 3 tácticas que aquí no se juegan), robo de 1 por turno, límite de 6, disparo sin bonus de zona.
const R=require('./work/site/dist/tactical-rules.js');
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function squad(counts,offset){return Object.entries(counts).flatMap(([role,n])=>Array.from({length:n},()=>({id:++offset,role})));}
const NO_TACTICS=['pared','presion','fuera'];
function game(seed,countsA,countsB){const random=rng(seed),cards={A:squad(countsA,0),B:squad(countsB,100)},decks={A:R.newDeck(cards.A,NO_TACTICS,random),B:R.newDeck(cards.B,NO_TACTICS,random)},score={A:0,B:0};let ball=5,turn=seed%2?'A':'B',shot=false;
 for(let t=0;t<30;t++){
  for(const side of ['A','B']){R.draw(decks[side],random);while(R.needsDiscard(decks[side])){const tac=R.tacticsIn(decks[side].hand);R.discardCard(decks[side],tac.length?tac[0]:R.playersIn(decks[side].hand)[0]);}R.ensurePlayer(decks[side],random);}
  const choose=side=>R.playersIn(decks[side].hand).map(id=>cards[side].find(p=>p.id===id)).sort((a,b)=>R.zoneBonus(b,ball,side)-R.zoneBonus(a,ball,side))[0];
  const die=()=>1+Math.floor(random()*6);
  if(shot){const shooter=choose(turn),attack=7+die(),save=7+die();R.playPlayer(decks[turn],shooter.id);const out=R.shotOutcome({initiator:turn,shotTotal:attack,saveTotal:save});if(out.goal)score[turn]++;turn=out.turn;ball=5;shot=false;}
  else{const a=choose('A'),b=choose('B'),out=R.duelOutcome({ball,initiator:turn,totalA:7+R.zoneBonus(a,ball,'A')+die(),totalB:7+R.zoneBonus(b,ball,'B')+die()});R.playPlayer(decks.A,a.id);R.playPlayer(decks.B,b.id);turn=out.turn;ball=out.ball;shot=out.shot;}
 }return score;
}
const standard={DEF:4,MED:3,DEL:3};
for(const counts of [standard,{DEF:3,MED:4,DEL:3},{DEF:3,MED:3,DEL:4}]){
 let wins=0,losses=0,draws=0,goalsA=0,goalsB=0;const N=5000;
 for(let i=1;i<=N;i++){const s=game(i*7919,counts,standard);goalsA+=s.A;goalsB+=s.B;if(s.A>s.B)wins++;else if(s.A<s.B)losses++;else draws++;}
 console.log(JSON.stringify({experiment:'Equal stats 7, no tactics, greedy zone choice, 30 turns, alternating initial attack',roles:counts,games:N,wins,draws,losses,goalsA:goalsA/N,goalsB:goalsB/N}));
}
