(function(root){
  'use strict';
  const STATS=['ritmo','fisico','defensa','regate','pase','tiro'];
  const KEEPERS=['parada','reflejos','juego_aereo','uno_contra_uno'];
  const value=(card,stat)=>Number(card?.[stat])||0;
  const max=(cards,stat)=>Math.max(0,...cards.map(c=>value(c,stat)));
  // Enumerate every equally likely pair of d6, rather than sampling or predicting the next roll.
  function duelOdds(base,other){
    let win=0,tie=0,loss=0;const margins=[];
    for(let a=1;a<=6;a++)for(let b=1;b<=6;b++){
      const diff=base+a-other-b;margins.push(diff);
      if(diff>0)win++;else if(diff===0)tie++;else loss++;
    }
    return {win:win/36,tie:tie/36,loss:loss/36,margins};
  }
  function shotChance(base,keeper){return KEEPERS.reduce((sum,k)=>sum+duelOdds(base,value(keeper,k)).win,0)/4;}
  function resetHorizon(minute,cardsLeft,noHalfReset=false){
    const boundary=noHalfReset?90:minute<45?45:90;
    return Math.max(0,Math.min(3,cardsLeft-1,Math.ceil((boundary-minute)/3)-1));
  }
  function futureWeights(ctx,outcomes,horizon){
    const weights={},end=Math.max(...ctx.board.map(c=>c.key));
    for(const outcome of outcomes)for(let step=0;step<horizon;step++){
      const pos=Math.max(0,Math.min(end,outcome.ball+outcome.direction*step));
      const cell=ctx.board.find(c=>c.key===pos),stat=cell?.shoot?'tiro':cell?.stat;
      if(stat)weights[stat]=(weights[stat]||0)+outcome.weight*[1,.55,.3][step];
      if(cell?.shoot)break;
    }
    return weights;
  }
  function opportunityCost(cards,candidate,weights){
    const remaining=cards.filter(c=>c.id!==candidate.id),parts={};let cost=0;
    for(const stat of STATS){const drop=Math.max(0,max(cards,stat)-max(remaining,stat));parts[stat]=drop*(weights[stat]||0);cost+=parts[stat];}
    return {cost,parts};
  }
  function choose(ctx){
    const cards=ctx.cards||[];if(!cards.length)return null;
    const horizon=resetHorizon(ctx.minute,cards.length,ctx.noHalfReset),direction=ctx.direction||1;
    const end=Math.max(...ctx.board.map(c=>c.key)),center=Math.floor(end/2);
    const opponents=ctx.opponents?.length?ctx.opponents:[{[ctx.stat]:5,tiro:5}];
    const strongest=max(opponents,ctx.stat);
    // When attacking first, estimate a distribution of plausible replies from the public hand.
    // The user's selected card is not an input to this branch.
    const replies=ctx.role==='defense'&&ctx.knownOpponent?[{card:ctx.knownOpponent,weight:1}]:
      opponents.map(card=>({card,weight:Math.exp((value(card,ctx.stat)-strongest)/1.7)}));
    const total=replies.reduce((s,r)=>s+r.weight,0);replies.forEach(r=>r.weight/=total);
    const evaluations=cards.map(card=>{
      const remaining=cards.filter(c=>c.id!==card.id);
      const nextCards=remaining.length?remaining:(ctx.roster||cards);
      let immediate=0,win=0,tie=0;const outcomes=[];
      if(ctx.role==='shot'){
        win=shotChance(value(card,'tiro'),ctx.opponentKeeper);immediate=win*22;
        // A shot returns the ball to centre, so assess the next midfield phase too.
        outcomes.push({ball:center,direction,weight:.5},{ball:center,direction:-direction,weight:.5});
      }else{
        const halftimeNext=!ctx.noHalfReset&&ctx.minute+3===45;
        const nextGoal=shotChance(max(halftimeNext?(ctx.roster||nextCards):nextCards,'tiro'),ctx.opponentKeeper);
        for(const reply of replies){
          const opponentsLeft=opponents.filter(p=>p.id!==reply.card.id);
          const nextOpponents=halftimeNext||!opponentsLeft.length?(ctx.opponentRoster||opponents):opponentsLeft;
          const opponentGoal=shotChance(max(nextOpponents,'tiro'),ctx.ownKeeper);
          const odds=duelOdds(value(card,ctx.stat),value(reply.card,ctx.stat));win+=odds.win*reply.weight;tie+=odds.tie*reply.weight;
          for(const margin of odds.margins){
            const weight=reply.weight/36,moveDirection=margin>0?direction:margin<0?-direction:ctx.role==='defense'?direction:-direction;
            const dest=Math.max(0,Math.min(end,ctx.ball+moveDirection*Math.abs(margin))),travel=Math.abs(dest-ctx.ball);
            const onShot=dest===0||dest===end,canShoot=ctx.minute+3<90;
            const reward=margin>0?6+.45*travel+(onShot&&canShoot?5*nextGoal:0):
              margin<0?-6-.55*travel-(onShot&&canShoot?5*opponentGoal:0):(ctx.role==='defense'?1:-1);
            immediate+=weight*reward;
            outcomes.push({ball:dest,direction:moveDirection,weight});
          }
        }
      }
      const weights=futureWeights(ctx,outcomes,horizon),reserve=opportunityCost(cards,card,weights);
      // No conservation tax when this is the final card or the next turn resets the hand.
      // Future play is uncertain: cap its price so hoarding cannot overwhelm a dangerous current duel.
      const cost=Math.min(4,reserve.cost*1.35);
      return {card,win,tie,immediate,cost,parts:reserve.parts,score:immediate-cost};
    }).sort((a,b)=>b.score-a.score||b.win-a.win||value(b.card,ctx.stat)-value(a.card,ctx.stat)||a.card.id-b.card.id);
    const best=evaluations[0],highest=max(cards,ctx.stat),reserveStat=STATS.reduce((a,b)=>(best.parts[b]||0)>(best.parts[a]||0)?b:a,'ritmo');
    let reason='equilibra la probabilidad del duelo y el valor de la mano restante';
    if(!horizon)reason=ctx.minute>=87?'prioriza esta última jugada; no queda otra antes del final':ctx.noHalfReset?'gestiona las cartas disponibles en mano':cards.length===1?'gasta la última carta; el mazo se recupera después':'prioriza esta jugada; el descanso restablece el mazo';
    else if(value(best.card,ctx.stat)<highest){
      const stronger=evaluations.find(e=>value(e.card,ctx.stat)===highest);
      const saved=STATS.reduce((a,b)=>((stronger?.parts[b]||0)-(best.parts[b]||0))>((stronger?.parts[a]||0)-(best.parts[a]||0))?b:a,'ritmo');
      if((stronger?.parts[saved]||0)-(best.parts[saved]||0)>.05)reason='reserva recursos de '+saved+' para las próximas casillas';
    }else if(best.cost<.05&&cards.some(c=>STATS.some(s=>value(c,s)>value(best.card,s))))reason='usa una respuesta eficaz sin gastar otros especialistas';
    else if(ctx.role==='shot')reason='busca el gol considerando los cuatro atributos posibles del portero';
    return {card:best.card,win:best.win,tie:best.tie,score:best.score,reserveCost:best.cost,horizon,reason,reserveStat,
      estimate:ctx.role==='attack',role:ctx.role,stat:ctx.stat,version:'hand-planner-v1'};
  }
  /* ---------------- Modo táctico ---------------- */
  // Precio de gastar una táctica: depende de cuántas quedan sin gastar esta parte y de los turnos
  // que faltan para el descanso o el final. Al principio de cada parte es caro; al final, casi gratis.
  const TACTIC_PRICE=2.6;
  function turnsLeftInHalf(minute){const boundary=minute<45?45:90;return Math.max(1,Math.round((boundary-minute)/3));}
  function tacticCost(minute,tacticsLeft){
    const turns=turnsLeftInHalf(minute),left=Math.max(1,tacticsLeft);
    if(turns<=left)return 0;
    // pressure: turnos sobrantes frente a tácticas; time: baja a 0 en los últimos turnos de la parte.
    const pressure=1-left/turns,scarcity=1+.3*(3-left),time=Math.min(1,(turns-1)/10);
    return TACTIC_PRICE*pressure*scarcity*time;
  }
  // Probabilidad de que el atacante (total conocido) llegue a la línea de tiro sin tácticas defensivas,
  // y valor esperado de Cobertura / Fuera de juego frente a ese ataque.
  function defensiveValue(rules,type,{ball,attacker,attackTotal,defendTotal,opponentGoal}){
    const defender=attacker==='A'?'B':'A';let reach=0,value=0;
    for(let a=1;a<=6;a++)for(let b=1;b<=6;b++){
      const margin=attackTotal+a-defendTotal-b;if(margin<=0)continue;
      const plain=rules.movement(ball,attacker,margin,null,defender),withTactic=rules.movement(ball,attacker,margin,type,defender);
      const plainShot=plain.ball===0||plain.ball===10,tacticShot=withTactic.ball===0||withTactic.ball===10;
      if(plainShot)reach++;
      value+=((plainShot&&!tacticShot)?5*opponentGoal+1:0)+.55*Math.max(0,plain.travel-withTactic.travel);
    }
    return {reach:reach/36,value:value/36};
  }
  // Decisión completa de la CPU en el modo táctico: jugador, táctica opcional y (en las casillas
  // de elección) el atributo. Al atacar no conoce la carta rival; al defender conoce el ataque.
  function chooseTactical(ctx){
    const rules=ctx.rules,side=ctx.side,other=side==='A'?'B':'A',shot=!!ctx.shot;
    const initiator=ctx.role==='defense'?other:side,direction=side==='B'?1:-1;
    const hand=ctx.hand||[];if(!hand.length)return null;
    const stats=ctx.role==='attack'&&ctx.statOptions?.length?ctx.statOptions:[ctx.stat];
    const cost=tacticCost(ctx.minute,ctx.tacticsLeft??(ctx.tactics||[]).length);
    const opponentGoal=shotChance(max(ctx.opponentRoster||ctx.opponents||[],'tiro'),ctx.ownKeeper);
    const results=[];
    for(const stat of stats){
      const shadow=(p,s,type)=>({...p,[stat]:rules.parts(p,{side:s,stat,ball:ctx.ball,type,initiator,shot}).total});
      const known=ctx.known?shadow(ctx.known.card,other,ctx.known.type):null;
      const options=[null,...new Set((ctx.tactics||[]).filter(type=>rules.eligible(type,stat,side,initiator,shot)))];
      for(const type of options){
        const decision=choose({cards:hand.map(p=>shadow(p,side,type)),stat,role:ctx.role,knownOpponent:known,
          opponents:(ctx.opponents||[]).map(p=>shadow(p,other,null)),roster:ctx.roster,opponentRoster:ctx.opponentRoster,
          opponentKeeper:ctx.opponentKeeper,ownKeeper:ctx.ownKeeper,board:ctx.board,ball:ctx.ball,direction,minute:ctx.minute,noHalfReset:true});
        let score=decision.score,extra=null;
        if(type)score-=cost;
        if(type==='cobertura'||type==='fuera'){
          // Se guardan para cuando el rival puede llegar a la línea de tiro.
          if(!known)continue;
          extra=defensiveValue(rules,type,{ball:ctx.ball,attacker:other,attackTotal:known[stat],defendTotal:decision.card[stat],opponentGoal});
          if(extra.reach<=0)continue;
          score+=extra.value*1.6;
        }
        results.push({type,stat,decision,score,extra});
      }
    }
    results.sort((a,b)=>b.score-a.score||(a.type?1:0)-(b.type?1:0));
    const pick=results[0],card=hand.find(p=>p.id===pick.decision.card.id);
    let reason=pick.decision.reason;
    if(pick.type)reason+='; usa '+rules.TACTICS[pick.type].name+(cost<.3?' (queda poco para el '+(ctx.minute<45?'descanso':'final')+')':'');
    else if((ctx.tactics||[]).length)reason+='; guarda sus tácticas';
    return {card,type:pick.type,stat:pick.stat,tacticCost:cost,decision:{...pick.decision,reason,card:undefined,cardId:card.id,tactic:pick.type,stat:pick.stat}};
  }
  // Elección de las 3 tácticas según la plantilla (y el marcador en el descanso).
  function pickTactics(roster,{scoreDiff=0}={}){
    const avgTop=(stat,n=3)=>{const v=roster.map(p=>value(p,stat)).sort((a,b)=>b-a).slice(0,n);return v.reduce((s,x)=>s+x,0)/Math.max(1,v.length);};
    const avg=stat=>roster.reduce((s,p)=>s+value(p,stat),0)/Math.max(1,roster.length);
    const scores={
      presion:1.0+.15*(6.5-avg('defensa')),
      desborde:.95+.12*(Math.max(avgTop('ritmo'),avgTop('regate'))-7),
      pared:.8+.15*(avgTop('pase')-7),
      fuera:.85+.15*(6.5-avg('defensa')),
      cobertura:.7+.1*(6.5-avg('fisico')),
      colocado:.9+.15*(avgTop('tiro')-7)
    };
    if(scoreDiff<0){scores.pared+=.25;scores.desborde+=.25;scores.colocado+=.3;}
    if(scoreDiff>0){scores.fuera+=.25;scores.cobertura+=.3;scores.presion+=.15;}
    return Object.keys(scores).sort((a,b)=>scores[b]-scores[a]).slice(0,3);
  }
  // Descarte por límite de mano: la carta de menor valor esperado.
  function chooseDiscard({hand,tactics=[],minute,tacticsLeft,rules}){
    const players=hand||[],stats=STATS.filter(s=>s!=='tiro');
    // Valor de un jugador: lo que aporta frente al resto de la mano en cada atributo, más su tiro.
    const playerValue=p=>{const others=players.filter(o=>o.id!==p.id);
      return stats.reduce((s,stat)=>s+Math.max(0,value(p,stat)-max(others,stat)+1)*(stat==='pase'||stat==='defensa'?1.1:1),0)+.4*value(p,'tiro')+.2*value(p,'ritmo')+.2*value(p,'regate');};
    const turns=turnsLeftInHalf(minute);
    if(tactics.length&&(players.length<=(rules?.MIN_START_PLAYERS||3)||turns<=1)){
      // Pocas cartas de campo o la parte acaba: se suelta la táctica menos útil.
      const order=['cobertura','fuera','pared','colocado','desborde','presion'];
      return {token:[...tactics].sort((a,b)=>order.indexOf(a)-order.indexOf(b))[0],kind:'tactic'};
    }
    const worst=[...players].sort((a,b)=>playerValue(a)-playerValue(b)||a.id-b.id)[0];
    return {token:worst.id,kind:'player'};
  }
  const api={choose,duelOdds,shotChance,resetHorizon,futureWeights,opportunityCost,tacticCost,turnsLeftInHalf,defensiveValue,chooseTactical,pickTactics,chooseDiscard};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.CardAI=api;
})(typeof window!=='undefined'?window:null);
