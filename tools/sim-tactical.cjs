#!/usr/bin/env node
/*
 Simulador del modo táctico: partidos CPU contra CPU con las bases de work/site/dist/datos/.
 Usa exactamente las mismas reglas (tactical-rules.js) y la misma IA (ai-strategy.js) que el juego.

 Uso:  node tools/sim-tactical.cjs [partidos=2000] [--seed=1] [--json]
*/
'use strict';
const fs=require('node:fs'),path=require('node:path');
const DIST=path.join(__dirname,'..','work','site','dist');
const R=require(path.join(DIST,'tactical-rules.js')),AI=require(path.join(DIST,'ai-strategy.js'));
const CENTER_STATS=['ritmo','fisico','pase','regate','defensa'];
const KEEPER_STATS=['parada','reflejos','juego_aereo','uno_contra_uno'];
const FORMATION={DEF:4,MED:3,DEL:3};

function mulberry32(seed){return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}

// Misma normalización que el juego (index.html · normalizeTeam). Si la formación no es 4/3/3,
// el simulador reparte los roles por orden y lo avisa (el juego no deja empezar ese partido).
function normalizeTeam(team,source,warnings){
 const players=(team.players||[]).slice(0,10).map((p,idx)=>({id:Number(p.id)||idx+1,name:p.name||'Jugador '+(idx+1),
  role:R.inferRole(p)||(idx<4?'DEF':idx<7?'MED':'DEL'),provisional:!R.inferRole(p),
  ritmo:+p.ritmo||0,fisico:+p.fisico||0,defensa:+p.defensa||0,regate:+p.regate||0,pase:+p.pase||0,tiro:+p.tiro||0}));
 const provisional=players.filter(p=>p.provisional).length;
 const counts=Object.fromEntries(Object.keys(FORMATION).map(r=>[r,players.filter(p=>p.role===r).length]));
 if(Object.entries(FORMATION).some(([r,n])=>counts[r]!==n)){
  warnings.push(`${team.team_name} (${source}): formación ${counts.DEF}/${counts.MED}/${counts.DEL} no válida para el modo táctico; en la simulación se reparten los roles por orden. Corrígelo en el editor.`);
  players.forEach((p,idx)=>{p.role=idx<4?'DEF':idx<7?'MED':'DEL';});
 }else if(provisional)warnings.push(`${team.team_name} (${source}): ${provisional} jugadores sin rol; se asignan por orden.`);
 const k=team.keeper||{};
 return {name:team.team_name,source,players,keeper:Object.fromEntries(KEEPER_STATS.map(s=>[s,+k[s]||0]))};
}
function loadTeams(){
 const dir=path.join(DIST,'datos'),warnings=[],teams=[];
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json')).sort()){
  const data=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
  for(const team of data.teams||[])teams.push(normalizeTeam(team,file,warnings));
 }
 return {teams,warnings};
}

function newStats(){return {matches:0,goals:0,shots:0,duels:0,ties:0,winsHome:0,draws:0,winsAway:0,
 tactics:{A:[0,0],B:[0,0]},tacticDiscards:0,playerDiscards:0,emergencies:0,emergencyTurns:0,redeals:0,
 tacticKinds:{},maxPerHalf:0,offsideStops:0,coverage:0,handSizes:0,handSamples:0,integrityErrors:0};}

function playMatch(home,away,rng,stats,firstAttacker='A'){
 const d6=()=>1+Math.floor(rng()*6);
 const teams={A:home,B:away};
 const decks={A:R.newDeck(home.players,AI.pickTactics(home.players),rng),B:R.newDeck(away.players,AI.pickTactics(away.players),rng)};
 for(const s of ['A','B'])stats.redeals+=decks[s].deals-1;
 const board=R.board(CENTER_STATS[Math.floor(rng()*CENTER_STATS.length)]);
 const score={A:0,B:0};const usedHalf={A:[0,0],B:[0,0]};
 let ball=5,turn=firstAttacker,shot=false,shooter=null,minute=0;
 const handCards=s=>R.playersIn(decks[s].hand).map(id=>teams[s].players.find(p=>p.id===id));
 const ctxFor=(s,extra)=>{const o=s==='A'?'B':'A';return {rules:R,side:s,hand:handCards(s),tactics:R.tacticsIn(decks[s].hand),
  tacticsLeft:decks[s].chosen.length-decks[s].spent.length,opponents:teams[o].players,roster:teams[s].players,opponentRoster:teams[o].players,
  ownKeeper:teams[s].keeper,opponentKeeper:teams[o].keeper,board,ball,minute,...extra};};
 const half=()=>minute<45?0:1;
 const useTactic=(s,type)=>{if(!type)return;R.playTactic(decks[s],type,rng);usedHalf[s][half()]++;stats.tactics[s][half()]++;stats.tacticKinds[type]=(stats.tacticKinds[type]||0)+1;};
 for(let t=0;t<30;t++){
  // Inicio del turno: cada equipo roba 1; límite de 6; regla de emergencia para quien debe jugar.
  for(const s of ['A','B']){
   R.draw(decks[s],rng);
   while(R.needsDiscard(decks[s])){const pick=AI.chooseDiscard({hand:handCards(s),tactics:R.tacticsIn(decks[s].hand),minute,tacticsLeft:decks[s].chosen.length-decks[s].spent.length,rules:R});
    R.discardCard(decks[s],pick.token);if(pick.kind==='tactic')stats.tacticDiscards++;else stats.playerDiscards++;}
  }
  let emergency=false;
  for(const s of shot?[shooter]:['A','B']){const e=R.ensurePlayer(decks[s],rng);if(e){stats.emergencies++;emergency=true;}}
  if(emergency)stats.emergencyTurns++;
  for(const s of ['A','B']){stats.handSizes+=decks[s].hand.length;stats.handSamples++;}
  if(shot){
   const s=shooter,o=s==='A'?'B':'A',pick=AI.chooseTactical(ctxFor(s,{role:'shot',stat:'tiro',shot:true}));
   const total=R.parts(pick.card,{side:s,stat:'tiro',ball,type:pick.type,initiator:s,shot:true}).total+d6();
   const save=teams[o].keeper[KEEPER_STATS[Math.floor(rng()*4)]]+d6();
   const out=R.shotOutcome({initiator:s,shotTotal:total,saveTotal:save});
   R.playPlayer(decks[s],pick.card.id);useTactic(s,pick.type);
   stats.shots++;if(out.goal){score[s]++;stats.goals++;}
   ball=out.ball;turn=out.turn;shot=false;shooter=null;
  }else{
   const init=turn,def=init==='A'?'B':'A',cell=board.find(c=>c.key===ball);
   const attack=AI.chooseTactical(ctxFor(init,{role:'attack',stat:R.cellStat(board,ball,null),statOptions:cell.choice||null}));
   const stat=attack.stat;
   const defense=AI.chooseTactical(ctxFor(def,{role:'defense',stat,known:{card:attack.card,type:attack.type}}));
   const played={[init]:attack,[def]:defense},totals={};
   for(const s of ['A','B'])totals[s]=R.parts(played[s].card,{side:s,stat,ball,type:played[s].type,initiator:init}).total+d6();
   const types={A:played.A.type,B:played.B.type};
   const out=R.duelOutcome({ball,initiator:init,totalA:totals.A,totalB:totals.B,types});
   if(/Fuera de juego/.test(out.effect))stats.offsideStops++;if(/Cobertura/.test(out.effect))stats.coverage++;
   for(const s of ['A','B']){R.playPlayer(decks[s],played[s].card.id);useTactic(s,played[s].type);}
   stats.duels++;if(!out.winner)stats.ties++;
   ball=out.ball;turn=out.turn;if(out.shot){shot=true;shooter=out.winner;}
  }
  for(const s of ['A','B']){const problems=R.deckProblems(decks[s],teams[s].players);if(problems.length){stats.integrityErrors++;throw new Error('Mazo incoherente: '+problems.join('; '));}}
  minute+=3;
  if(minute===45)for(const s of ['A','B']){
   R.recoverSpent(decks[s],rng);
   const diff=s==='A'?score.A-score.B:score.B-score.A,choice=AI.pickTactics(teams[s].players,{scoreDiff:diff});
   R.changeTactics(decks[s],choice,rng);
  }
 }
 stats.matches++;stats.maxPerHalf=Math.max(stats.maxPerHalf,...usedHalf.A,...usedHalf.B);
 if(score.A>score.B)stats.winsHome++;else if(score.A<score.B)stats.winsAway++;else stats.draws++;
 return score;
}

function run({matches=2000,seed=1}={}){
 const {teams,warnings}=loadTeams(),rng=mulberry32(seed),stats=newStats(),pairs=[];
 for(const a of teams)for(const b of teams)if(a!==b)pairs.push([a,b]);
 const perPair={};
 for(let i=0;i<matches;i++){
  const [home,away]=pairs[i%pairs.length],key=home.name+' – '+away.name;
  const before=stats.goals,score=playMatch(home,away,rng,stats,i%2?'B':'A');
  const p=perPair[key]||(perPair[key]={matches:0,goalsHome:0,goalsAway:0});p.matches++;p.goalsHome+=score.A;p.goalsAway+=score.B;
  void before;
 }
 const m=stats.matches,per=(x)=>x/m;
 return {matches:m,seed,teams:teams.map(t=>t.name),warnings,
  goalsPerMatch:per(stats.goals),shotsPerMatch:per(stats.shots),conversion:stats.goals/Math.max(1,stats.shots),
  results:{home:stats.winsHome/m,draw:stats.draws/m,away:stats.winsAway/m},
  tacticsPerTeamHalf:{A:[per(stats.tactics.A[0]),per(stats.tactics.A[1])],B:[per(stats.tactics.B[0]),per(stats.tactics.B[1])]},
  maxTacticsInOneHalf:stats.maxPerHalf,tacticKinds:Object.fromEntries(Object.entries(stats.tacticKinds).map(([k,v])=>[k,per(v)])),
  tacticsDiscardedByLimitPerMatch:per(stats.tacticDiscards),playerDiscardsPerMatch:per(stats.playerDiscards),
  emergencies:stats.emergencies,emergencyTurnsPct:stats.emergencyTurns/(30*m),redealsPerMatch:per(stats.redeals),
  averageHand:stats.handSizes/stats.handSamples,tiesPct:stats.ties/Math.max(1,stats.duels),
  offsideStopsPerMatch:per(stats.offsideStops),coveragePerMatch:per(stats.coverage),perPair,integrityErrors:stats.integrityErrors};
}

function pct(x){return (x*100).toFixed(1).replace('.',',')+' %';}
function num(x,d=2){return x.toFixed(d).replace('.',',');}
function report(r){
 const lines=[];
 lines.push(`Simulación del modo táctico · ${r.matches} partidos CPU contra CPU · semilla ${r.seed}`);
 lines.push(`Equipos: ${r.teams.join(', ')}`);
 for(const w of r.warnings)lines.push('AVISO: '+w);
 lines.push('');
 lines.push(`Goles por partido ........ ${num(r.goalsPerMatch)}   (objetivo 2-2,5)`);
 lines.push(`Tiros por partido ........ ${num(r.shotsPerMatch)}`);
 lines.push(`Conversión de tiros ...... ${pct(r.conversion)}   (objetivo 50-55 %)`);
 lines.push(`Resultados ............... local ${pct(r.results.home)} · empate ${pct(r.results.draw)} · visitante ${pct(r.results.away)}`);
 lines.push(`Empates en duelos ........ ${pct(r.tiesPct)}`);
 lines.push(`Tácticas usadas (media por equipo y parte, objetivo ≤3):`);
 lines.push(`   Local:     1ª ${num(r.tacticsPerTeamHalf.A[0])} · 2ª ${num(r.tacticsPerTeamHalf.A[1])}`);
 lines.push(`   Visitante: 1ª ${num(r.tacticsPerTeamHalf.B[0])} · 2ª ${num(r.tacticsPerTeamHalf.B[1])}`);
 lines.push(`   Máximo en una parte: ${r.maxTacticsInOneHalf}`);
 lines.push(`   Por tipo (por partido, ambos equipos): ${Object.entries(r.tacticKinds).sort((a,b)=>b[1]-a[1]).map(([k,v])=>R.TACTICS[k].name+' '+num(v)).join(' · ')}`);
 lines.push(`   Fuera de juego que evita un tiro: ${num(r.offsideStopsPerMatch)} por partido · Cobertura que reduce avance: ${num(r.coveragePerMatch)}`);
 lines.push(`Descartes por límite de mano (por partido): jugadores ${num(r.playerDiscardsPerMatch)} · tácticas ${num(r.tacticsDiscardedByLimitPerMatch)}`);
 lines.push(`Veces sin jugador (regla de emergencia): ${r.emergencies} (${pct(r.emergencyTurnsPct)} de los turnos)`);
 lines.push(`Repartos iniciales repetidos por partido: ${num(r.redealsPerMatch)} · mano media ${num(r.averageHand)} cartas`);
 lines.push(`Errores de integridad del mazo: ${r.integrityErrors}`);
 lines.push('');lines.push('Por enfrentamiento (goles medios local – visitante):');
 for(const [k,v] of Object.entries(r.perPair))lines.push(`   ${k}: ${num(v.goalsHome/v.matches)} – ${num(v.goalsAway/v.matches)} (${v.matches} partidos)`);
 return lines.join('\n');
}

if(require.main===module){
 const args=process.argv.slice(2),matches=Number(args.find(a=>/^\d+$/.test(a))||2000),seed=Number((args.find(a=>a.startsWith('--seed='))||'--seed=1').slice(7));
 const result=run({matches,seed});
 console.log(args.includes('--json')?JSON.stringify(result,null,1):report(result));
}
module.exports={run,playMatch,loadTeams,mulberry32,report};
