// Deterministic examples for offline playtests. Production episodes are authored from the live world.
import {millEpisode} from './sample-mill.mjs';
import {sampleFrontier} from './sample-frontier.mjs';
export function sampleEpisode(request,feedback) {
  if(request.activity.world.frontier) {
    const draft=sampleFrontier(request);
    if(draft.capabilityGap) throw Object.assign(Error(draft.reason ?? '本地演示作者等待旅人实际办妥这项悬赏或调查。'),{capabilityGap:true});
    return draft;
  }
  const { clues, world } = request.activity, basisIndex = clues.length - 1, basis = clues[basisIndex];
  const elder = 'seed/town/elder', trader = 'seed/town/merchant', woods = 'seed/woods/sign';
  const pick = (label, outcome, extra = {}) => ({ label, outcome, next: null, pay: null, gain: null, open: false, land: null, witness: null, visitor: null, ...extra });
  const memory = (at,text) => ({ at,text });
  const base = { basisIndex, possibility: '因为' + basis.text.slice(0,65) + '，当地人改变了原来的安排。' };
  const bed='seed/river/seedbed',freight='seed/road/freight';
  const mill='seed/river/wheel';
  if(request.story?.choice==='custom' && /磨轮|木销/.test(request.story.detail) && world.valley?.services &&
     world.valley.serviceOverrides?.[mill]!==false)
    return {...base,name:'磨轮的松销',english:'The Loose Pin',arrival:'谷生把一枚磨光的木销放在磨轮边，请你来听听轮轴。',
      episode:millEpisode({divertWater:!world.valley.services[mill]})};
  if(request.story?.choice==='custom' && /分岔岭/.test(request.story.detail) && world.roads) {
    const from=world.ports?.find(p=>p.region==='woods'),to=world.ports?.find(p=>p.region==='road');
    if(from && to) return {...base,name:'分岔岭',english:'The Dividing Ridge',arrival:'林地北口与北驿之间通了一道山脊。沿林地的山口能登岭。',
      episode:{anchor:elder,route:{from:from.id,to:to.id,label:'分岔岭山道'},
        site:{width:16,height:13,ground:'s',open:true,passage:'翻过分岔岭',
          patches:[{x:7,y:0,w:3,h:13,tile:'p'}],props:[{kind:'rock',x:4,y:5,variant:0},{kind:'pine',x:12,y:6,variant:1}],
          people:[{id:'cairn',name:'药锅与麻绳的路签',role:'sign',x:10,y:5,text:'南坡那口锅要送去苗床。北坡的绳工正招呼人去货台。'}]},
        moments:[{id:'leave-ridge',on:'traverse',at:'site',text:'南坡有人扛锅往苗床走，北坡的脚夫带着麻绳下驿站。你想看看哪一边？',choices:[
          pick('从南坡下到苗床','你和扛锅人一起走到林口。何青支好了炉子，身上有草药就能请她制膏。',
            {via:'own-a',witness:memory('seed/river/grower','山路通了，那口能熬药的锅是从南坡运来的。')}),
          pick('沿北坡下到货台','你沿北坡走到驿站。绳工鲁川把绳圈挂上货台，停在柜边等下一担货。',
            {via:'own-b',visitor:{id:'cord-maker',near:freight,name:'绳工鲁川',role:'worker',text:'绳圈晒干了。换药的粮袋我来扎口。'}})]}],
        changes:[...(world.valley?.services?.[bed]===false?[{node:'leave-ridge',option:0,kind:'service',service:bed,expected:false,open:true}]:[]),
          {node:'leave-ridge',option:1,kind:'evidence',at:freight,key:'rope',text:'绳头打着山路上见过的双结，压在换粮的货单下。'}]}};
  }
  if (request.story?.choice) {
    const reeds = request.story.choice === 'reeds';
    const name = reeds ? '芦湾分水塘' : request.story.choice === 'terraces' ? '梯田粮仓水渠' : '白鹭旧渠';
    return { ...base, name, english: 'The Divided Waters', arrival: '桑婆婆指向井后的田埂，沿旧渠可以走到' + name + '。',
      episode: { anchor: elder, site: { width: 24, height: 16, ground: 'g', open: true, passage: '沿旧渠走进' + name,
        patches: [{ x: 8,y: 0,w: 2,h: 12,tile:'w' }, {x:0,y:12,w:24,h:2,tile:'p'}],
        people: [{ id:'wheel', name:'分水绞盘', role:'sign', x:12,y:7, text:'两道闸槽共用一只绞盘。' },
          {id:'grower', name:'育苗人秋禾',role:'resident',x:5,y:7,text:reeds?'药船要来，浅塘和药苗都等着这道水。':'苗床和磨坊都等着这道水。'}],
        props: [{kind:'garden',x:3,y:5,variant:0},{kind:reeds?'boat':'lodge',x:18,y:5,variant:0}] },
        moments:[{ id:'water',at:'wheel',on:'choice',text:'两边都在等水。把绞盘转向哪边？',choices:[
          pick('把水引入苗圃','旧渠的水进了苗圃，秋禾铺好了一段能直接走过的小桥。',{next:'cross',land:{x:8,y:7,w:2,h:1,tile:'b'},witness:memory('grower','你开的水渠救活了这畦药苗。')}),
          pick('给磨坊蓄水','磨坊留下了第一袋新粉，浅渠铺成了石路。',{gain:{item:'grain',amount:2},land:{x:8,y:10,w:2,h:1,tile:'c'},witness:memory(trader,'磨坊又能开磨了，你带来的新粉我认得。')})] },
          {id:'cross',at:'site',on:'reach',tile:{x:8,y:7},text:'踩上渠西侧的新桥面，可以看清苗圃里刚冒头的青叶。',choices:[
            pick('走过桥面','你从新桥走到了苗圃一侧，记下了刚破土的药苗。',{witness:memory('grower','你也从桥上看见药苗了。等这茬发叶，我就给镇里送去。')})]}] } };
  }
  const suffix = request.previous.length ? '·' + request.number : '';
  const basisEvent=request.activity.causalEvents?.findLast(e=>basis.eventId?e.eventId===basis.eventId:e.text.slice(0,140)===basis.text);
  if(basisEvent?.kind==='choice_committed' && basisEvent.targetIds.includes(mill) && world.workAfterOpening?.some(w=>w.id===mill+'#bake'))
    return {...base,name:'磨坊的第一炉',english:'The First Batch',arrival:'磨轮歇工以后，谷生削好一枚新销，搁在磨边等你。',
      episode:millEpisode({repair:true})};
  if(basisEvent?.kind==='region_entered' && basisEvent.payload.firstPassage && basisEvent.payload.to==='road') {
    if(basisEvent.payload.connectionId==='seed/link/north-ridge') {
      const lookout='seed/road/lookout';
      return {...base,name:'望台上的风带',english:'A Ribbon on the Lookout',arrival:'北坡的风把布带吹过了望台的栏杆。',
        episode:{anchor:lookout,site:null,moments:[{id:'wind',on:'reach',at:lookout,tile:null,
          text:'走近北驿的望台，看看北坡吹过来的风把布带挂在了哪边。',choices:[
            pick('看栏杆上的风带','你走到望台下，布带正朝西展开。候风人石苇拎着背篓来到台下。',
              {next:'leave',visitor:{id:'watcher',near:lookout,name:'候风人石苇',role:'worker',text:'西边这条布带一伸直，我就知道该带人上北坡了。'}})]},
          {id:'leave',on:'traverse',at:'road',tile:null,text:'望过风，你可以沿镇路回家，也可以跟着北坡的风下到林地。',choices:[
            pick('走镇路回镇','你离开北驿，沿镇路回到河岸镇。',{via:'seed/link/town-road'}),
            pick('从北坡下林地','你沿北坡下山，重新走进林地。',{via:'seed/link/north-ridge'})]}]}};
    }
    if(basisEvent.payload.connectionId==='seed/link/old-canal' && world.work?.some(w=>w.id===freight+'#barter-grain'))
      return {...base,name:'旧渠边的湿粮袋',english:'The Canal Grain Sacks',arrival:'北驿货台卸下几只湿了底的粮袋，驮粮的人正在换绳。',
        episode:{anchor:freight,site:null,moments:[{id:'retie',on:'work',at:freight+'#barter-grain',
          text:'在北驿货台用一株草药换两份粮，看看脚夫怎样扎起湿粮袋。',choices:[
            pick('在货台换粮','你接过两份干粮。脚夫趁袋底变轻，给它套上了一副双股草绳。')]}],
          changes:[{node:'retie',option:0,kind:'evidence',key:'cord',at:freight,text:'新粮袋口换上了双股草绳，绳头系在货台的木钉上。'}]}};
  }
  if(basisEvent?.kind==='mechanism_crossed') {
    const machine=world.mechanisms?.find(m=>m.moduleId===basisEvent.payload.moduleId && m.crossed?.[basisEvent.payload.land]===basisEvent.eventId);
    const reel=world.places.find(p=>p.region===machine?.region && p.id===basisEvent.targetIds[1]);
    const adjustment=[...request.activity.causalEvents,...(request.relatedHistory ?? [])].find(e=>e.kind==='mechanism_adjusted' &&
      e.payload.moduleId===machine?.moduleId && basisEvent.causeEventIds.includes(e.eventId ?? e.id));
    const handover=adjustment && reel && reel.id+'#adjust/'+adjustment.payload.control;
    if(handover && world.work?.some(w=>w.id===handover)) return {...base,name:'石渠的下一班',english:'The Next Gatekeeper',
      arrival:'绞盘旁挂起了交班牌。有人想学你刚才放水的办法。',episode:{anchor:reel.id,site:null,
        moments:[{id:'handover',on:'work',at:handover,text:'回到绞盘，把刚才用过的闸再换一个开度，给接班的人看看。',
          choices:[pick('换个开度交班','木柄压过下一道刻痕。阿枣把量绳系在绞盘旁，接过了这一班。',
            {visitor:{id:'keeper',near:reel.id,name:'守闸人阿枣',role:'worker',text:'刚才那一档我看清了。下一拨背篓人过来，我在这里看水。'}})]}]}};
    if(reel) return {...base,name:'北驿的过渠路签',english:'A Waymark for the Porters',arrival:'北驿货台挂出一块空路签，背药篓的脚夫想知道石阶上哪里能落脚。',
      episode:{anchor:freight,site:null,moments:[{id:'waymark',on:'choice',at:freight,
        text:'你踩过石阶，认得石缝的宽窄。可以把走法画给脚夫，也可以请扎绳人去绞盘边指路。',choices:[
          pick('把落脚处画在货签上','你用炭条在货签上圈出能落脚的石头，脚夫把这张图挂在货台。',
            {witness:memory(freight,'这张图照着你亲脚走过的石阶画的。')}),
          pick('请扎绳人去绞盘边指路','扎绳人收起麻绳，到绞盘边等背药篓的人。',
            {visitor:{id:'guide',near:reel.id,name:'扎绳人阿枣',role:'worker',text:'窄的那块石头我认得。等水退下去，我就在这里给背篓人指路。'}})]}],
        changes:[{node:'waymark',option:0,kind:'evidence',key:'steps',at:freight,text:'货签上用炭条圈出了石阶的落脚处。'}]}};
  }
  if(feedback?.includes('操作顺序') && basisEvent?.kind==='resources_gathered' && basisEvent.payload.item==='grain' &&
      world.work?.some(w=>w.id===freight+'#barter-herb')) {
    const sale=request.recentPlay?.findLast(p=>p.name.startsWith('林缘的留种地') && p.anchor===woods &&
      p.lastAction?.nodeId==='seed' && p.lastAction.state==='resolved' && request.planningFacts?.choices[p.lastAction.regionId]?.[0]===1)?.lastAction;
    if(sale?.eventId) return {...base,name:'两笔药账',english:'Two Entries in the Ledger',
      arrival:'木牌上钉着你卖鲜叶的收条，下面多了陶叔的字迹。他想收新麦，北驿货台还有一株药可以换。',
      authorBasis:{causes:[basisEvent.eventId,sale.eventId],reads:[]},
      episode:{anchor:woods,site:null,moments:[{id:'exchange',on:'work',at:freight+'#barter-herb',text:'若愿意，带一份新麦到北驿货台换一株药。林地木牌上的旧收条也会补上一笔。',choices:[
        pick('两笔各自入账','麦粮过了秤，你接过一株草药。伙计抄好第二笔交易，捎回林地。',{
          witness:memory(woods,'上次是你卖鲜叶给药铺，这次是一份麦粮换回一株药。两笔账各记各的。')})]}],
        changes:[{kind:'evidence',key:'second-entry',at:woods,node:'exchange',option:0,text:'旧收条下面添了一行：北驿收麦一份，付药一株。'}]}};
  }
  if(basisEvent?.kind==='world_reacted' && basisEvent.payload.nodeId==='leave-ridge') {
    const forest=basisEvent.payload.option===0,at=forest?bed:freight;
    const name=forest?'炉边的第一盒药':'货台上的新绳结';
    return {...base,name,english:forest?'The First Ointment':'A Knot for Cargo',arrival:forest?'何青把锅底擦净，等着第一株入锅的药。':'鲁川在货台旁绕好了第一根扎袋绳。',
      episode:{anchor:at,site:null,moments:[{id:'use',on:'work',at:at+(forest?'#make-balm':'#barter-grain'),
        text:forest?'用自己的草药在苗床煨一盒膏，看看这口锅的火候。':'在北驿用一株草药换两份粮，看看脚夫怎么收拢袋口。',
        choices:[pick('察看留下的印记',forest?'锅底留下了一圈浅褐色药痕。':'装好粮的袋口第一次用上了双结。',
          {witness:memory(at,forest?'第一锅药膏熬好了，锅把还带着谷里运来时的草绳。':'第一袋用新绳扎好的粮，在你这次兑货时过了秤。')})]}]}};
  }
  const log='seed/woods/timber', gate='seed/river/sluice';
  if(basisEvent?.kind==='world_reacted' && basisEvent.payload.nodeId==='bridge') {
    const porter=basisEvent.payload.opportunityId.replace(/\/scene$/,'/porter');
    if(world.people?.some(p=>p.entityId===porter && p.currentRegion==='road'))
      return {...base,name:'回程的空筐',english:'The Empty Pannier',arrival:'北驿货台卸了药根。阿青在找回程能带的东西。',
        episode:{anchor:porter,site:null,moments:[{id:'return-load',at:porter,on:'choice',text:'阿青把空筐放在你脚边。回苗床的路上，要她替你带上一株草药吗？',choices:[
          pick('托她带一株草药回苗床','阿青背起药筐回到了林地药畦。',{pay:{item:'herb',amount:1},witness:memory(porter,'我把你装进筐里的草药一并背回来了。')}),
          pick('让她先在货台歇脚','阿青把扁担放平，在货台看着空筐。',{witness:memory(porter,'我这趟歇在北驿。空筐还在这里。')})]}],
          changes:[{kind:'move-resident',person:porter,from:'road',near:'seed/river/seedbed',node:'return-load',option:0}]}};
  }
  if(basisEvent?.kind==='clue_found' && basisEvent.payload.clueId==='town-mark' &&
    [gate+'#nursery',log+'#bridge'].every(id=>world.work?.some(w=>w.id===id))) {
    return {...base,name:'过渠的药担',english:'A Crossing for the Porters',
      arrival:'井渠的红泥印也留在送药人的扁担上。赶路的人想知道，东渠来水后怎样把药担送过河。',
      episode:{anchor:'seed/river/ruler',site:null,changes:[{kind:'evidence',key:'porter-pole',node:'bridge',option:0,at:freight,
        text:'药担经过杉木桥，北驿的交货木牌上添了一笔红泥印。'}],moments:[
        {id:'east-water',on:'work',at:gate+'#nursery',text:'若把三槽闸的水分给苗圃，送药人便能从苗床起担。',choices:[
          pick('东渠来水','水淌进苗床，送药人把药根拢在湿布里。',{next:'bridge'})]},
        {id:'bridge',on:'work',at:log+'#bridge',text:'送药人等一条有桥面的路。林地旧渠西侧有一根带绳的杉木。',choices:[
          pick('药担过桥','担绳擦过杉木。送药人阿青把空扁担立在北驿货台旁。',{
            visitor:{id:'porter',near:freight,name:'送药人阿青',role:'worker',text:'那担药过杉木桥时，我走在后头扶筐。'},
            witness:memory(freight,'货台的木柱旁多了一根有红泥印的扁担。')})]}
      ]}};
  }
  const workAvailable=id=>world.work?.some(w=>w.id===id);
  if(basisEvent?.kind==='supplies_exchanged' && basisEvent.payload.selectedLoad==='carriers' && workAvailable(log+'#bridge')) {
    return {...base,name:'脚夫留在渠边的绳套',english:'The Porters’ Sling',arrival:'备用药上的草绳打了个双套。脚夫用它画出了杉木搭岸的位置。',
      episode:{anchor:freight,site:null,moments:[{id:'rig-log',on:'work',at:log+'#bridge',
        text:'从林地旧渠的西岸推杉木。搭成桥，绕北坡的脚夫就多一条路。',
        choices:[pick('让绳套绷住木桥','杉木横过水沟。脚夫把备用药的双套绳扣留在桥桩上。',{
          witness:memory(log,'桥桩上留着北坡脚夫捆备用药的双套结。')})]}]}};
  }
  if(basisEvent?.kind==='supplies_exchanged' && basisEvent.payload.selectedLoad==='nursery') {
    return {...base,name:'苗圃药签上的空格',english:'A Space on the Nursery Label',arrival:'苗圃药签的背面有两格，一格抄货号，一格夹药样。林地苗床旁也压着一本这样的册子。',
      episode:{anchor:freight,site:null,moments:[{id:'sample',on:'choice',at:bed,
        text:'林地苗床旁的药簿缺一份北驿来的样药。留一株，验药人会来对叶脉。也可以只抄货号，把药留给自己。',
        choices:[pick('留一株给验药人','你把一株草药夹进簿页。验药人方芩走到苗床边，拿起药样对照。',{
          pay:{item:'herb',amount:1},visitor:{id:'herb-clerk',near:bed,name:'验药人方芩',role:'worker',text:'我来把北驿的货号和苗床的叶脉对一对。'},
          witness:memory('herb-clerk','册子里夹着你留的那株药。我把货号和叶脉对上了。')}),
          pick('只抄货号，把药带走','你抄下北驿货号，把草药收回行囊。留样的一格还是空的。',{
            witness:memory(bed,'册子写了北驿来的货号，样药一格空着。')})]}],
        changes:[{kind:'evidence',key:'sample',at:bed,node:'sample',option:1,text:'药簿里记下了北驿货号，夹药的纸条还空着。'}]}};
  }
  if((basisEvent?.kind==='shipment_arrived' || basisEvent?.kind==='clue_found' && basisEvent.payload.clueId==='cargo-mark') &&
    workAvailable(freight+'#compare-cargo')) {
    return {...base,name:'驿单上的绕路',english:'The Detour on the Waybill',arrival:'北驿货台的旧签上画着一条绕坡的线，连着井渠水尺上那道泥印。',
      episode:{anchor:freight,site:null,moments:[{id:'compare',on:'work',at:freight+'#compare-cargo',
        text:'看过井渠水尺和北驿的旧货签后，把两处水痕对一对。',choices:[
          pick('核出旧担的绕行路线','你把绕行的那一段描在旧签背面，后来的人也能在货台查到。',{
            witness:memory(freight,'这张货签背面的绕行线，是你对着井渠的水痕描出来的。')})]}]}};
  }
  if(basisEvent?.kind==='water_allocated' && basisEvent.payload.to==='nursery' && workAvailable(bed+'#make-balm')) {
    return {...base,name:'湿畦的第一钵药',english:'The First Salve',arrival:'水刚进林地的药畦，何青把研钵摆在了湿润的畦边。',
      episode:{anchor:'seed/river/grower',site:null,moments:[{id:'grind',on:'work',at:bed+'#make-balm',
        text:'带一株草药到刚浇过的苗床，和着清水研成药膏。',choices:[
          pick('研好第一钵','何青把湿磨的法子记在了畦牌上。',{
            witness:memory(bed,'畦牌上画着叶片沾水后进研钵的模样，墨迹已经干了。')})]}]}};
  }
  if (basis.kind === 'change' && /新桥走到/.test(basis.text)) {
    return { ...base,name:'桥上的第一批行人',english:'The First Crossing',arrival:'河岸镇的陶叔在找能给过桥人送干粮的人。',
      episode:{anchor:trader,site:null,moments:[{id:'supply',at:trader,on:'choice',text:'桥通了。陶叔想让第一队行人顺便给苗圃捎些东西。',choices:[
        pick('出一份口粮','第一队行人带上了你的口粮。',{pay:{item:'grain',amount:1},witness:memory(trader,'那份干粮我记在你的名字下。')}),
        pick('替行人指路','你把桥头的岔路告诉了陶叔，他把走法写到了木牌上。',{witness:memory(woods,'去苗圃的人，请沿新桥直走。')})]}]} };
  }
  if (basis.kind === 'gather' || /苗圃|药苗|采得/.test(basis.text)) {
    return { ...base, name:'林缘的留种地' + suffix, english:'A Patch Left to Seed', arrival:'林地木牌旁有人留下了空的育苗盘和一张药铺收条。',
      episode:{anchor:woods,site:null,moments:[
        {id:'seed',at:woods,on:'choice',text:'最后一株草药可以留种，也有人在收鲜叶。',choices:[
          pick('留一株草药做种','你把草药留在育苗盘里，等过一夜再看。',{pay:{item:'herb',amount:1},next:'night'}),
          pick('把鲜叶卖给药铺','药铺收走鲜叶，林地的木牌改贴了收购价。',{pay:{item:'herb',amount:1},gain:{item:'gold',amount:3},witness:memory(trader,'今天药铺的鲜叶是你供的。')})]},
        {id:'night',at:'town',on:'rest',text:'药种需要过一夜，到渡口营火歇脚即可。',choices:[
          pick('药种发芽','一夜过去，育苗盘长出新叶。苗师阿葵搬到林地木牌旁，分给你两株草药。',{gain:{item:'herb',amount:2},visitor:{id:'gardener',near:woods,name:'苗师阿葵',role:'resident',text:'我会在这里照看这盘新苗。'},witness:memory(woods,'木牌下那盘新苗，是你亲手留下的。')})]}]} };
  }
  return { ...base, name:'驿道的火种' + suffix, english:'Signal on the Ridge', arrival:'北路望台升起一缕灰烟，有人在问林间的路能不能走。',
    episode:{anchor:'seed/road/lookout',site:null,moments:[
      {id:'signal',at:'woods',on:'victory',text:'林地的苔团守着旧营地，击退它，山上的人便能通过。',choices:[
        pick('营地解围','苔团退走，巡路人穿过营地，在望台留下了火种。',{next:'fire',witness:memory(woods,'巡路人已经穿过这片林子。')})]},
      {id:'fire',at:'seed/road/lookout',on:'choice',text:'望台有了火种，你要让谁先看到信号？',choices:[
        pick('向河岸镇点灯','镇里认出了平安灯，桑婆婆知道林路已经通了。',{witness:memory(elder,'昨夜看见你点的平安灯，我才敢叫孩子走林路。')}),
        pick('给行商引路','陶叔的驮队沿灯火穿过了林道。',{gain:{item:'gold',amount:2},witness:memory(trader,'多亏那盏灯，我的货在雨前进了镇。')})]}]} };
}
