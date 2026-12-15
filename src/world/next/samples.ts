// Authored content only. Selection is by an explicit offer, never by matching
// words from a player's wish. Delete this file and the same general tools can
// still compile arbitrary pair/v1, graph or module/v1 JSON.
import {body,type Body,type PixelPart,type Proposal,type Screen,type Stop,type WorldSpec} from './contract';
import {current,last,nowIn,type Book} from './book';
import {fixture as f,map,movement as a,state as n} from './tools';

const coastal:WorldSpec={
  id:'strand',title:'退潮海岸',version:1,origin:null,technology:'海风鼓动土窑，余火决定下一炉。',society:'夜班人把面包托给熟识的街坊。',
  subject:'余火与人情',scene:'coast',sound:'surf',palette:['#254146','#397c83','#79c4b4','#f9d692','#d56f50'],
  rules:[{id:'hearth',law:'最后一捧热炭只能烘一炉面包。',observable:'provision'}],requires:['provision'],bans:['tower'],
  carry:['message'],knowledge:'witness-or-delivery'
};
const city:WorldSpec={
  id:'mneme',title:'雾港城',version:1,origin:'strand',technology:'售电亭提取记忆，断电时未保存的回忆会消散。',society:'每到夜班交接，居民要在诊所和列车之间共享最后一条回路。',
  subject:'靠记忆供电',scene:'metro',sound:'pulse',palette:['#0c1735','#18375d','#1e8398','#91ffe0','#ff697e'],
  rules:[{id:'charge',law:'同一段记忆只能供一条回路。',observable:'power'}],requires:['power','transport'],bans:['oven','house','mill'],
  carry:['message'],knowledge:'witness-or-delivery'
};
const water:WorldSpec={
  id:'inlet',title:'织水圩',version:1,origin:null,technology:'藕塘与船闸共用一条涨潮渠。',society:'农人等水浇田，渡夫靠水高行船。',
  subject:'一渠两用',scene:'delta',sound:'reeds',palette:['#193c46','#337c83','#80c5a1','#ffd77c','#e9854a'],
  rules:[{id:'tide',law:'田埂放水后船槽会变浅，深水只维持一回。',observable:'current'}],requires:['current','transport'],bans:['tower','rail'],
  carry:['message'],knowledge:'witness-or-delivery'
};
const sampleArm:PixelPart={id:'turnstile',version:1,author:'Riverside',license:'MIT',credit:'原创检票闸机 • Riverside',
  colors:['#10182c','#6277a5','#86ffda','#f95b77','#cbece9'],cadence:420,method:'gate',solid:true,layers:[
    {name:'casing',frames:[['0000000000000000','0000000000000000','0555000000000550','5222500000005225','1222100000001221',
      '1555100000001551','1222100000001221','1111100000001111']]},
    {name:'arm',frames:[['0000000000000000','0000000000000000','0000000000000000','0444000000000440','0000554455445000',
      '0000111111111000','0000000000000000','0000000000000000'],
    ['0000500000000000','0000500000000000','0000300000000000','0333300000000330','0000100000000000',
      '0000000000000000','0000000000000000','0000000000000000']]}
  ]};
const propose=(b:Book,w:WorldSpec,arrival:string,transport?:string):Proposal=>({
  mode:b.worlds[w.id]?'continue':'new',world:b.worlds[w.id]??{...w,origin:nowIn(b)},basis:b.order?.parent?[b.order.parent]:last(b)?[last(b)!.id]:[],arrival,...(transport&&{transport})
});
function station(p:Proposal,id:string,title:string,goal:string,custom:Pick<Stop,'type'|'map'|'states'>&Partial<Stop>):Body{
  return body.parse({proposal:p,stop:{schema:1,id,district:id,world:p.world.id,title,goal,start:'start',references:p.basis,
    ruleIds:p.world.rules.map(r=>r.id),...custom}});
}
export function bakery(b:Book){
  const p=propose(b,coastal,'退潮了，面包房门口只剩一排湿脚印。');
  return station(p,'kiln','面包出炉前','到海堤边找老柯。最后一炉留给谁？',{
    type:'decision',map:map([f('baker','oven',10,4,'面包窑','老柯','趁火还亮，把最后一块面团推给我？'),
      f('shop','house',4,3,'面包房'),f('berth','boat',18,3,'海夜号'),f('post','lamp',15,6,'码头灯')]),
    states:[n('start','风快把火吹灭了。把面团留给老柯，还是烤给渡船上的人？',{on:['baker'],traffic:'moored'},[
      a('bread','baker','bake','把面包送给老柯','老柯不用饿着肚子守夜。船上就没有了。','given','hearth','grain','commit'),
      a('crew','baker','send','托他送去渡船','渡夫能吃上热面包。老柯还得等一炉。','sent','hearth','grain','commit')]),
      n('given','老柯掰下半只面包，用油纸包好。窗里亮起一盏灯。',{on:['shop','post'],people:1,cue:'chime',traffic:'moored'},[],
        {fact:'bread-given',description:'老柯收下了我烤给他的面包。',grant:'paper-wrap',witnesses:['baker']}),
      n('sent','渡船上的人举起面包，朝你挥了挥手。',{on:['berth'],people:4,cue:'low',traffic:'moving'},[],
        {fact:'bread-sent',description:'老柯把最后一炉面包送上渡船。',grant:'shell',witnesses:['baker']})]
  });
}
export function relay(b:Book) {
  const p=propose(b,city,'跨海列车滑进站台。桥下，居民把昨夜的梦交给售电亭。','train');
  const maps=map([f('nurse','clinic',4,4,'夜诊所','林医生','再断一次，她就记不起回家的站名了。'),
    f('train','rail',19,3,'跨海末班车'),f('switch','relay',11,5,'配电站','夜班电工','电只够送到一边。你可以先接上看看，拉下总闸才作数。'),
    f('dealer','kiosk',16,5,'售电亭','收梦人','他用十岁的夏天，换了一张站票。'),
    f('lights','lamp',7,6,'站台灯'),{id:'ticket',role:'custom',at:[19,6],name:'检票闸机',part:'turnstile'}],
    {walls:[[1,2],[2,2],[8,2],[9,2],[10,2],[11,2],[12,2],[13,2],[14,2],[15,2],[17,7]],parts:[sampleArm]});
  const clinic:Partial<Screen>={on:['switch','nurse','lights'],people:5,traffic:'waiting',cue:'low',proof:['station-word']};
  const train:Partial<Screen>={on:['train','ticket','switch','dealer'],open:['ticket'],people:1,traffic:'moving',cue:'high',proof:['last-driver']};
  const left=a('wire-a','switch','connect','试接诊所','能保住病人的记忆，最后一班车将停运。还可以改接。','a','charge','power');
  const right=a('wire-b','switch','connect','试接末班车','夜班工人能回家，病人的站名会消失。还可以改接。','b','charge','power');
  return station(p,'junction','只够一盏灯','在配电站试看两条回路，最后拉下总闸。',{
    type:'decision',map:maps,states:[
      n('start','记忆电量只剩一格。诊所和列车，一次只能亮一边。',{on:['dealer'],people:6,traffic:'waiting'},[left,right]),
      n('a','诊所的窗亮了。站台上，夜班的人还在等。',clinic,[{...right,mode:'recover'},
        a('hold','switch','allocate','锁定诊所回路','保住病人的站名，工人今晚步行。','care','charge','power','commit')]),
      n('b','车轮又转了。病房的灯灭了，最后一个字在屏幕上闪烁。',train,[{...left,mode:'recover'},
        a('go','switch','allocate','放行末班车','让工人赶上车，诊所会失去这段记忆。','ride','charge','power','commit')]),
      n('care','她轻声念出一个站名：“七号栈桥。”',clinic,[],
        {fact:'clinic-lit',description:'保住了诊所的记忆。失踪乘客留下“七号栈桥”的线索。',grant:'slip',witnesses:['nurse','switch'],follow:'compare'}),
      n('ride','检票闸机抬起，司机探身说：“我见过那个失踪的孩子。”',train,[],
        {fact:'train-left',description:'末班车按时发出。司机愿意指认失踪乘客。',grant:'stub',witnesses:['dealer','switch'],follow:'track'})],
    module:{id:'two-circuits',version:1,stateVersion:1,read:p.basis,tests:[
      {actions:['wire-a','wire-b','go'],expect:'train-left'},{actions:['wire-b','wire-a','hold'],expect:'clinic-lit'}]}
  });
}
export function testimony(b:Book) {
  const loc=current(b);
  const fact=b.events.filter(e=>e.place===b.current && e.type==='result').at(-1);
  const follow=loc?.draft.stop.states.find(x=>x.id===loc.node)?.result?.follow;
  if(!fact || !follow)throw Error('上一站的选择还没落定。');
  const compare=follow==='compare';
  const p=propose(b,city,'顺着站台往东走，隔着雨帘，你看见了失物招领窗。');
  if(!p.basis.includes(fact.id))p.basis.push(fact.id);
  const line=compare?'她只记得七号栈桥。看看哪张寄存条对得上。':'司机说孩子上了最后一班车。把那晚的车次排一排。';
  const verb=compare?'compare':'track';
  const v:Partial<Screen>=compare?{on:['desk','pilot'],traffic:'waiting',people:5,proof:['word']}:
    {on:['line','pilot'],traffic:'moving',people:2,proof:['driver']};
  const retry=a('again','desk','inspect','重看两份证据','保留刚找到的证据。','clue','charge','none','recover');
  const wrong=a('wrong','desk',verb,compare?'灯塔 • 17号':'前一班 • 22:10','先对照寄存记录，不会丢掉线索。','wrong','charge','time','error');
  const correct=a('correct','desk',verb,compare?'栈桥 • 07号':'末班 • 23:40','找回寄存的包，交由值班员暂存。','found','charge','testimony','commit');
  return station(p,'lost','雨夜失物处',compare?'拿记住的站名核对寄存单。':'顺着末班车的时间追查司机。',{
    type:'puzzle',premise:{event:fact.id,fact:fact.code!,method:verb},map:map([f('desk','archive',9,4,'寄存柜','值班员',line),f('line','rail',18,3,'东线车次板'),
      f('pilot','kiosk',5,5,'记忆读卡器'),f('sign','lamp',15,6,'雨灯')]),
    states:[n('start',line,v,[wrong,correct]),
      n('wrong',compare?'纸背印着一座桥，灯塔条上却是圆顶。':'22:10 的司机已换班。穿夜班服的是后一个。',{...v,proof:['stamp','contrast'],cue:'danger'},[retry]),
      n('clue','再看一遍，别忘了刚发现的不同。',{...v,proof:['stamp','contrast'],cue:'low'},[correct]),
      n('found','柜门打开了。包里是两张回海边的票。',{...v,on:[...v.on!,'sign'],cue:'chime'},[],
        {fact:'bag-returned',description:compare?'靠保住的站名找到了孩子的包。':'顺着末班车司机的证词找到了孩子的包。',witnesses:['desk'],grant:'return-ticket'})]
  });
}
export function waterworks(b:Book){
  const p=propose(b,water,'顺潮入圩，水车一格一格转。水渠的木牌只剩半截。','ferry');
  const canal=map([f('wheel','mill',6,3,'水车'),f('sluice','sluice',11,5,'分水板','画船人','先探水底。要放船，得先收起拦网。'),
    f('ferry','boat',18,3,'苇船'),f('rice','field',3,5,'新秧'),f('gate','gate',17,5,'船闸')]);
  return station(p,'canal','禾田与苇船','探清水位，再决定把一潮水送去哪儿。',{
    type:'decision',map:canal,states:[
      n('start','木牌上画了两道水痕。',{traffic:'moored'},[
        a('sound','sluice','inspect','探一探流速','潮来得快，先量水深，不会开闸。','sound','tide')]),
      n('sound','水只够浮起一条船。田埂上已经裂开了。',{level:2,traffic:'moored',proof:['depth']},[
        a('fields','sluice','allocate','先放水入田','新秧有救，渡夫得等到天亮。','green','tide','water','commit',['depth']),
        a('net','gate','inspect','到东边收起拦网','暂时拦住田渠，开出船道。','open','tide','time')]),
      n('open','拦网收起，渡夫举起船篙等你点头。',{on:['gate'],open:['gate'],level:3,traffic:'moored',cue:'low'},[
        a('send','gate','send','让渡船先行','开闸送船。田地将错过今晚的水。','gone','tide','water','commit'),
        a('reset','gate','close','再放下拦网','回到分水板重新分配。','sound','tide','none','recover')]),
      n('gone','木船划过芦苇，水面又低了下去。',{on:['gate','ferry'],open:['gate'],people:1,level:1,traffic:'moving',cue:'high'},[],
        {fact:'ferry-crossed',description:'开闸送走了渡船，田埂仍然干着。',witnesses:['sluice']}),
      n('green','第一滴水钻进田缝，水车咔嗒一声转了。',{on:['rice','wheel'],people:4,level:3,traffic:'moored',cue:'chime'},[],
        {fact:'rice-watered',description:'把潮水分给了秧苗，渡船停在原地。',witnesses:['sluice']})]
  });
}
export function simpleAuthor(b:Book) {
  const p=propose(b,{...water,id:'upper',title:'坡上盐田'},'坐渡船到达盐田，盐工和摆渡人都在等水。','right');
  return {format:'pair/v1',proposal:p,id:'salt',district:'basin',title:'盐与水',goal:'一股水，往哪儿放？',
    speaker:'盐工',line:'盐池再晒一天就裂了，船也还搁着。',verb:'allocate',control:'sluice',cost:'water',options:[
      {label:'放进盐池',benefit:'水没过盐池，盐工收起锄头。',price:'渡船明早才能走。',fact:'salt-filled',role:'field',property:'盐池'},
      {label:'放行渡船',benefit:'船浮起来了，渡夫解开缆绳。',price:'盐池要再晒一天。',fact:'boat-ready',role:'boat',property:'渡船'}
    ]};
}
export function refuge(b:Book){
  const p=propose(b,{...coastal,id:'music',title:'风栖台',scene:'upland',sound:'bells',rules:[{id:'resonate',law:'静下来，风弦才会回响。',observable:'performance'}],
    requires:['performance']},'坐摆渡船到坡下，石阶尽头传来风琴声。','ferry');
  return station(p,'concert','风停以后','在木台前歇一会儿，听风拨弦。',{type:'quiet',
    map:map([f('harp','stage',11,4,'风弦台','弦师','你只要坐一会。风来的时候，琴会替你说话。'),f('ferry','boat',3,2,'山脚渡船')]),
    states:[n('start','木廊里的弦轻轻振动。',{},[a('listen','harp','rest','坐下听风','不收费。曲终仍能沿原路返回。','song','resonate','none','quiet')]),
      n('song','风从身后穿过。最高的一根弦，响得最晚。',{on:['harp'],cue:'rhythm',people:1},[],
        {fact:'heard',description:'在风栖台听完一段风弦。',witnesses:['harp']})]});
}
export function watch(b:Book){
  const p=propose(b,{...coastal,id:'rock',title:'风塔',scene:'upland',sound:'bells',rules:[{id:'signal',law:'守塔人亮灯时先躲，背过身才可敲响铜铃。',observable:'hazard'}],
    requires:['hazard']},'摆渡船把你送到坡下。塔顶响起急促的铜铃。','ferry');
  return station(p,'tower','灯下空隙','看清扫过地面的灯光，躲开，再摇铃回应。',{type:'action',
    map:map([f('guard','sentry',10,4,'守塔人','守塔人','灯照过来的时候，先站到石柱后面去。'),f('ferry','boat',3,2,'摆渡船')]),
    states:[n('start','橙色的光扫过石阶。先避开巡灯。',{cue:'danger',on:['guard']},[
      a('duck','guard','dodge','躲进石柱后','避开灯扫过的台阶。','safe','signal','risk')]),
    n('safe','守塔人背过身去。铜铃就在你手边。',{cue:'low'},[
      a('ring','guard','counter','敲响铜铃','让守塔人收起巡灯。','end','signal','none','commit')]),
    n('end','回应的铃声从河对岸飘来。',{cue:'chime',people:1},[],
      {fact:'tower-open',description:'敲响了铜铃，巡灯收起。',witnesses:['guard']})]});
}
