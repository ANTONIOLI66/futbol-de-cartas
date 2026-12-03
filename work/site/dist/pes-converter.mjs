export const FIELD = {ritmo:'Ritmo',fisico:'Físico',defensa:'Defensa',regate:'Regate',pase:'Pase',tiro:'Tiro'};
export const KEEPER = {parada:'Parada',reflejos:'Reflejos',juego_aereo:'Juego aéreo',uno_contra_uno:'1 contra 1'};
export const RECIPES = {
  ritmo:['Speed','Acceleration'], fisico:['Balance','Stamina','Jump'],
  defensa:['Defence','Response'], regate:['Dribble Accuracy','Dribble Speed','Agility','Technique'],
  pase:['Short Pass Accuracy','Long Pass Accuracy','Technique'], tiro:['Shot Accuracy','Shot Technique','Shot Power'],
  parada:['GK Skills','GK Skills','Response'], reflejos:['GK Skills','Response','Agility'],
  juego_aereo:['GK Skills','Jump','Balance'], uno_contra_uno:['GK Skills','Response','Speed']
};
export function scale(value) {
  const anchors=[[40,1],[50,2],[60,3],[70,5],[80,7],[90,9],[95,10]];
  if(value<=40)return 1;if(value>=95)return 10;
  for(let i=1;i<anchors.length;i++)if(value<=anchors[i][0]){
    const [x,y]=anchors[i-1], [xx,yy]=anchors[i];
    return Math.round(y+(value-x)/(xx-x)*(yy-y));
  }
}
export function parsePES(text) {
  const fields={}, special=[]; let inSpecial=false;
  for(const line of text.split(/\r?\n/)) {
    const trimmed=line.trim();if(!trimmed)continue;
    if(/^special abilities\s*:/i.test(trimmed)){inSpecial=true;continue;}
    const match=trimmed.match(/^([^:]+):\s*(.*)$/);
    if(match){fields[match[1].trim().toLowerCase()]=match[2].trim();inSpecial=false;}
    else if(inSpecial)special.push(trimmed.replace(/^[★*]\s*/,''));
  }
  if(!fields.name)throw new Error('Falta la línea Name: con el nombre del jugador.');
  return {fields,special,raw:text};
}
export function convertPES(text,kind='player') {
  const parsed=parsePES(text), stats={}, averages={}, labels=kind==='keeper'?KEEPER:FIELD;
  for(const key of Object.keys(labels)){
    const values=RECIPES[key].map(label=>{
      const raw=parsed.fields[label.toLowerCase()];
      if(raw===undefined||raw==='')throw new Error(`Falta ${label}: en la ficha PES.`);
      const n=Number(raw.replace(',','.'));
      if(!Number.isFinite(n)||n<1||n>99)throw new Error(`${label} debe estar entre 1 y 99.`);
      return n;
    });
    averages[key]=values.reduce((a,b)=>a+b,0)/values.length;stats[key]=scale(averages[key]);
  }
  return {name:parsed.fields.name,...stats,pes6:{...parsed,conversion:'pes6-cartas-v1',kind,averages,converted_stats:{...stats}}};
}
export function validateDatabase(db,playable=false) {
  if(!db||typeof db!=='object'||!Array.isArray(db.teams))throw new Error('El JSON debe contener una lista teams.');
  if(playable&&db.teams.length<2)throw new Error('Para jugar necesitas al menos 2 equipos completos.');
  const ids=new Set();
  for(const t of db.teams){
    if(!t.team_name?.trim()||typeof t.team_id!=='string'||!t.team_id||ids.has(t.team_id))throw new Error('Cada equipo necesita nombre e identificador único.');
    if(/[<>\"]/.test(t.team_name))throw new Error('El nombre del equipo debe ser texto, sin etiquetas HTML ni comillas dobles.');
    checkImage(t.badge_data);ids.add(t.team_id);
    if(!Array.isArray(t.players)||t.players.length>10)throw new Error(`${t.team_name}: máximo 10 jugadores de campo.`);
    if(playable&&(t.players.length!==10||!t.keeper))throw new Error(`${t.team_name}: necesita 10 jugadores y un portero.`);
    const pids=new Set();
    for(const p of t.players){
      if(!Number.isInteger(p.id)||p.id<1||pids.has(p.id))throw new Error(`${t.team_name}: identificadores de jugadores no válidos o repetidos.`);
      pids.add(p.id);validatePerson(p,FIELD);
    }
    if(t.keeper)validatePerson(t.keeper,KEEPER);
  }
  return db;
}
export function validatePerson(p,labels){
  if(p.role&&!['DEF','MED','DEL'].includes(p.role))throw new Error('Posición no válida: usa DEF, MED o DEL.');
  if(typeof p.name!=='string'||!p.name.trim())throw new Error('Todos los jugadores necesitan un nombre.');
  if(/[<>\"]/.test(p.name)||/[<>\"]/.test(p.avatar||''))throw new Error('El nombre y el avatar deben ser texto, sin etiquetas HTML ni comillas dobles.');
  checkImage(p.photo_data);
  for(const [k,label] of Object.entries(labels))if(!Number.isInteger(p[k])||p[k]<1||p[k]>10)throw new Error(`${p.name}: ${label} debe ser un entero entre 1 y 10.`);
}
function checkImage(value){if(value&&!/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(value))throw new Error('Las imágenes deben estar incrustadas como JPG, PNG o WebP.');}

/* ---------- sofifa: texto copiado de la página de un jugador (español o inglés) ---------- */
// Recetas equivalentes a las de PES 6 para que los equipos de sofifa y de PES queden parecidos.
export const SOFIFA_RECIPES = {
  ritmo:['sprint','acceleration'], fisico:['strength','stamina','jumping'],
  defensa:['def_awareness','reactions'], regate:['dribbling','ball_control','agility'],
  pase:['short_passing','long_passing','vision'], tiro:['finishing','long_shots','shot_power'],
  parada:['gk_diving','gk_handling','reactions'], reflejos:['gk_reflexes','reactions','agility'],
  juego_aereo:['gk_handling','gk_positioning','jumping'], uno_contra_uno:['gk_positioning','reactions','sprint']
};
export const SOFIFA_LABELS = {
  sprint:'Velocidad', acceleration:'Aceleración', strength:'Fuerza', stamina:'Resistencia', jumping:'Salto',
  def_awareness:'Conciencia defensiva', reactions:'Reflejos (movimiento)', dribbling:'Regates', ball_control:'Control del balón',
  agility:'Agilidad', short_passing:'Pases cortos', long_passing:'Pases largos', vision:'Visión', finishing:'Definición',
  long_shots:'Tiros lejanos', shot_power:'Potencia (de tiro)', gk_diving:'Estirada', gk_handling:'Paradas',
  gk_positioning:'Colocación', gk_reflexes:'Reflejos (portero)'
};
const norm=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[.:]/g,'').replace(/\s+/g,' ').trim();
const SECTIONS={ofensiva:'attacking',attacking:'attacking',tecnica:'skill',skill:'skill',movimiento:'movement',movement:'movement',
  potencia:'power',power:'power',mentalidad:'mentality',mentality:'mentality',defensa:'defending',defending:'defending',portero:'goalkeeping',goalkeeping:'goalkeeping'};
const ATTRS={centros:'crossing',crossing:'crossing',definicion:'finishing',finishing:'finishing','precision cabeza':'heading','heading accuracy':'heading',
  'pases cortos':'short_passing','short passing':'short_passing',voleas:'volleys',volleys:'volleys',regates:'dribbling',dribbling:'dribbling',
  efecto:'curve',curve:'curve','precision faltas':'fk_accuracy','fk accuracy':'fk_accuracy','pases largos':'long_passing','long passing':'long_passing',
  'control del balon':'ball_control','ball control':'ball_control',aceleracion:'acceleration',acceleration:'acceleration',velocidad:'sprint',
  'sprint speed':'sprint',agilidad:'agility',agility:'agility',reflejos:'reactions',reactions:'reactions',equilibrio:'balance',balance:'balance',
  potencia:'shot_power','shot power':'shot_power',salto:'jumping',jumping:'jumping',resistencia:'stamina',stamina:'stamina',fuerza:'strength',
  strength:'strength','tiros lejanos':'long_shots','long shots':'long_shots',agresividad:'aggression',aggression:'aggression',intercep:'interceptions',
  interceptions:'interceptions','pos ataque':'att_position','att position':'att_position','attack position':'att_position',vision:'vision',
  penaltis:'penalties',penalties:'penalties',compostura:'composure',composure:'composure','conciencia defensiva':'def_awareness',
  'defensive awareness':'def_awareness',robos:'standing_tackle','standing tackle':'standing_tackle','entrada agresiva':'sliding_tackle',
  'sliding tackle':'sliding_tackle',estirada:'gk_diving','gk diving':'gk_diving',paradas:'gk_handling','gk handling':'gk_handling',
  saques:'gk_kicking','gk kicking':'gk_kicking',colocacion:'gk_positioning','gk positioning':'gk_positioning','gk reflexes':'gk_reflexes'};
const POSITIONS={POR:'GK',GK:'GK',DFC:'DEF',LI:'DEF',LD:'DEF',CAI:'DEF',CAD:'DEF',CB:'DEF',LB:'DEF',RB:'DEF',LWB:'DEF',RWB:'DEF',
  MCD:'MED',MC:'MED',MI:'MED',MD:'MED',MCO:'MED',CDM:'MED',CM:'MED',LM:'MED',RM:'MED',CAM:'MED',
  EI:'DEL',ED:'DEL',SD:'DEL',DC:'DEL',LW:'DEL',RW:'DEL',CF:'DEL',ST:'DEL'};
export function isSofifa(text){return /^\s*\d{1,2}\s+(valoraci[oó]n general|overall rating)\s*$/im.test(text);}
export function parseSofifa(text){
  const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean),num=l=>/^\d{1,2}$/.test(l);
  const ovr=lines.findIndex(l=>/^\d{1,2}\s+(valoraci[oó]n general|overall rating)$/i.test(l));
  if(ovr<1)throw new Error('No encuentro la «Valoración general» del jugador. Copia la página completa de sofifa.');
  const name=lines[ovr-1].replace(/[<>"]/g,'').trim(),overall=Number(lines[ovr].match(/\d+/)[0]);
  const posLine=lines.slice(ovr+1,ovr+8).find(l=>{const t=l.split(/\s+/);return t.length&&t.every(x=>POSITIONS[x.toUpperCase()]);});
  if(!posLine)throw new Error('No encuentro las posiciones del jugador (por ejemplo «EI ED DC»).');
  const positions=posLine.split(/\s+/).map(x=>x.toUpperCase());
  const start=lines.findIndex((l,i)=>i>ovr&&SECTIONS[norm(l)]==='attacking'&&!num(lines[i+1]||''));
  if(start<0)throw new Error('No encuentro los atributos detallados (apartado «Ofensiva»).');
  const attributes={};let section='attacking',i=start+1;
  for(;i<lines.length;i++){
    const l=lines[i],n=norm(l);
    if(/^(estilos de juego|playstyles|play styles|carrera)/.test(n))break;
    if(num(l))continue;
    if(!num(lines[i+1]||'')){if(SECTIONS[n])section=SECTIONS[n];continue;}
    let key=ATTRS[n];if(key==='reactions'&&section==='goalkeeping')key='gk_reflexes';
    if(key&&attributes[key]===undefined)attributes[key]=Number(lines[i+1]);
    i++; // salta el valor actual; el segundo número (si lo hay) se ignora en la siguiente vuelta
  }
  const raw=lines.slice(ovr-1,i).join('\n');
  return {name,overall,positions,role:POSITIONS[positions[0]],attributes,raw};
}
export function convertSofifa(text,kind='player'){
  const parsed=parseSofifa(text),stats={},averages={},labels=kind==='keeper'?KEEPER:FIELD;
  if(kind!=='keeper'&&parsed.role==='GK')throw new Error(`${parsed.name} es portero en sofifa. Créalo con «+ Portero».`);
  if(kind==='keeper'&&parsed.role!=='GK')throw new Error(`${parsed.name} no es portero en sofifa. Créalo con «+ Jugador».`);
  for(const key of Object.keys(labels)){
    const values=SOFIFA_RECIPES[key].map(k=>{const n=parsed.attributes[k];
      if(!Number.isFinite(n)||n<1||n>99)throw new Error(`Falta ${SOFIFA_LABELS[k]} en el texto de sofifa.`);return n;});
    averages[key]=values.reduce((a,b)=>a+b,0)/values.length;stats[key]=scale(averages[key]);
  }
  const role=kind==='keeper'?undefined:parsed.role;
  return {name:parsed.name,...stats,role,pes6:{source:'sofifa',raw:parsed.raw,conversion:'sofifa-cartas-v1',kind,positions:parsed.positions,
    overall:parsed.overall,attributes:parsed.attributes,averages,converted_stats:{...stats}}};
}
