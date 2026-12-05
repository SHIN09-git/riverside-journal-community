// Authored solely for repeatable mock runs and regression tests. The real author supplies its own TS.
export function sampleMechanic(request) {
  const clue = request.activity.clues.findIndex(c => c.text.includes('双闸'));
  const ports=request.activity.world.ports ?? [];
  const from=ports.find(p=>p.region==='woods'),to=ports.find(p=>p.region==='road');
  const through=from && to && /从林地.*北驿/.test(request.story?.detail ?? '');
  return {
    _mechanic: true, name: '分汊石渠', english: 'Forked Channel', arrival: through?'林地旧沟的两扇木闸旁有一条石堤，另一头通往北驿。':'井岸的旧渠沿着石堤通到两扇木闸。',
    basisIndex: Math.max(0, clue), possibility: '循着玩家想亲手调闸的口信，沿井岸去看分汊的渠水。',
    anchor: 'seed/town/elder', passage: '沿井岸去分汊石渠', route: through?{from:from.id,to:to.id,label:'分汊石渠堤道'}:null,
    width: 18, height: 13, ground: 'g',
    banks: [{x:3,y:6,w:6,h:1,tile:'w'},{x:9,y:6,w:6,h:1,tile:'w'}],
    device: {x:8,y:8,name:'双闸绞盘',text:'木柄上刻着五道凹口。石桩浸没时，还能沿西岸绕过去。'},
    crossing: {x:8,y:6,w:2,h:1,initial:'s'},
    state: [
      {key:'upper',min:0,max:100,initial:40},{key:'lower',min:0,max:100,initial:40},
      {key:'inlet',min:0,max:4,initial:0},{key:'outlet',min:0,max:4,initial:0}
    ],
    controls: [{key:'inlet',label:'进水闸'},{key:'outlet',label:'排水闸'}],
    cases: {inlet:'inlet',outlet:'outlet',upper:'upper',lower:'lower',crossing:'stones',
      examples:[{inlet:0,outlet:0,ticks:1,field:'upper',expected:40}]},
    sourceText: `import type {MechanicInput, MechanicResult} from '@riverside/interaction';
export function evaluate(i: MechanicInput): MechanicResult {
  const s = {...i.state};
  const action = i.action;
  if (action.kind === 'interact') s[action.targetId] = action.value;
  for (let n = 0; n < i.deltaTicks; n++) {
    const flow = Math.max(0, Math.min(3, Math.floor((s.upper - s.lower) / 6)));
    const upper = Math.max(0, Math.min(100, s.upper + s.inlet * 2 - flow));
    const lower = Math.max(0, Math.min(100, s.lower + flow - s.outlet * 2));
    if (upper === s.upper && lower === s.lower) break;
    s.upper = upper;
    s.lower = lower;
  }
  const expected = i.view.land.stones, tile = s.lower >= 55 ? 'w' : 's';
  const commands: MechanicResult['commands'] = [];
  if (tile !== expected) commands.push({kind:'patchLand',targetId:'stones',expected,tile});
  return {nextState:s,commands,ui:{
    status:'进闸 '+s.inlet+' 档，排闸 '+s.outlet+' 档',
    trend: s.inlet > s.outlet ? '上游正往渠里送水' : s.outlet ? '渠水正向下游排去' : '两闸已合',
    risk:tile === 'w' ? '石桩没入水面，沿岸绕行' : '石桩露出，可以过渠',
    meters:[{key:'upper',label:'上池',value:s.upper,min:0,max:100},{key:'lower',label:'下池',value:s.lower,min:0,max:100}]
  }};
}`
  };
}
