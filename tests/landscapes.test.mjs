import {test} from 'node:test';
import {patrolPool,sealShow,touchedClue,shipSide} from '../src/client/tide-players.ts';
import {bareHooks,displayedClue} from '../src/world/displayed-clue.ts';
import assert from 'node:assert/strict';
import {sceneKits} from '../content/authoring/scene-kits.mjs';
import {RegionCatalog,blocks,distance,same} from '../content/seed/regions.ts';
import {paintLand} from '../src/contracts/episode.ts';
import {landscapeFor,clueFor,sceneLight,tradeAt,tradeFronts} from '../src/contracts/landscape.ts';
import {playhouse} from '../src/contracts/venue.ts';
import {regionLandmarks} from '../src/client/minimap.ts';
import {chartSymbol} from '../src/client/atlas-art.ts';
import {siteScore} from '../src/client/opening-soundscape.ts';
import {firstLight,onRidge} from '../src/client/cloud-ridge.ts';
import {chimes,instrumentJob} from '../src/contracts/field-trial.ts';
import {stringCoda,windowRhythm,followsBeat,intervals} from '../src/contracts/window-rhythm.ts';
import {sceneKitVariants} from '../src/contracts/scene-authoring.ts';
import {authorKitChoices,compileKitSite,matchKit} from '../src/server/site-scenery.mjs';
import {millSeat} from '../src/client/landmarks.ts';
import {haulLine} from '../src/client/quarry-floor.ts';
import {localStyle} from '../src/client/locals-art.ts';
import {combatWarning} from '../src/client/combat-warning.ts';
import {shoal} from '../src/world/waterside.ts';
import {wayside} from '../src/client/upcoming-plan.ts';

test('烤炉、礁湖和冰场的门面、地图、配乐跟随本地行当，不取代乐台或静音',()=>{
  for(const [name,person,kind]of [['柳巷烘焙坊','面包师','bakery'],['海底古镇','珊瑚宫','reef'],['北地海豹冰舞','起滑线','rink']]){
    const site={people:[{name:person}],soundscape:'quiet-field'};
    const r={name,episode:{site,moments:[]}};
    assert.equal(tradeAt(name),kind);assert.equal(tradeAt('新镇',site.people),kind);
    assert.equal(siteScore(r),kind);assert.equal(chartSymbol(r),kind);
    const a={kind:'stall',y:4},b={kind:'lodge',y:6};
    const fronts=tradeFronts(kind,[a,b],true);
    assert.equal(fronts.get(a),kind);
    assert.equal(fronts.has(b),kind==='bakery');
    site.music='another-song';assert.equal(siteScore(r),undefined);delete site.music;
    site.soundscape='intentionally-quiet';assert.equal(siteScore(r),undefined);
    site.soundscape='quiet-field';site.people[0].fixture={kind:'music-stage'};
    assert.equal(siteScore(r),undefined);
  }
  for(const [k,v]of Object.entries({苹果筐:'apples',香葱篮:'scallions',石炉:'oven',手绘食谱:'recipe',
    海螺门:'shellDoor',浮桥绞盘:'bridgeDrum',沉钟:'diveBell',潮汐碑:'tideStone',
    戏箱:'costumes',起滑处:'startLine',白星:'iceStar',蓝旗:'blueFlag',红旗:'redFlag'}))assert.equal(clueFor(k),v);
});

test('水手只在能靠岸的码头边配船。问过价、拒绝交易、其他摊位成交都不能收起锅',()=>{
  const sailor={name:'水手',text:'看我的船。',x:4,y:1,kind:'speaker'};
  const r={places:[sailor],props:[],grid:{terrain:['wwwwwggg','wwwbbbgg']}};
  assert.equal(shipSide(r,sailor),-1);
  assert.equal(shipSide(r,{...sailor,text:undefined}),undefined);
  r.props.push({x:2,y:1});assert.equal(shipSide(r,sailor),undefined);
  r.props=[];r.grid.terrain[1]='gggbbbgg';assert.equal(shipSide(r,sailor),undefined);
  const pot={kind:'sign',id:'river/pot',name:'挂铜锅的灯架'};
  const look={node:{at:'pot'},choice:{label:'查看铜锅',outcome:'写着价钱。'}};
  const take={node:{at:'shop'},choice:{label:'买下铜锅',pay:{item:'gold',amount:1},outcome:'店主卸下铜锅。'}};
  r.places.push(pot);assert.equal(bareHooks(r,[look,take]),pot);
  r.id='river';
  r.episode={moments:[{id:'a',at:'pot',choices:[{...look.choice,next:'b'}]},
    {id:'b',at:'shop',choices:[take.choice,{label:'不买铜锅',outcome:'仍挂着。'}]}]};
  const empty=displayedClue(r,pot,{river:[0,0]});
  assert.equal(empty.id,pot.id);assert.equal(empty.name,'空灯架');assert.match(empty.text,/空钩/);
  assert.equal(displayedClue(r,pot,{river:[0,1]}),pot);
  assert.equal(displayedClue(r,pot,{river:[0]}),pot);
  assert.equal(displayedClue(r,pot,{elsewhere:[0,0]}),pot);
  assert.equal(pot.name,'挂铜锅的灯架');
  assert.equal(bareHooks(r,[look]),undefined);assert.equal(bareHooks(r,[take]),undefined);
  assert.equal(bareHooks(r,[look,{...take,choice:{...take.choice,pay:null}}]),undefined);
  assert.equal(bareHooks(r,[look,{...take,choice:{...take.choice,label:'不买铜锅'}}]),undefined);
  assert.equal(bareHooks(r,[look,{...take,choice:{...take.choice,label:'买下栗子'}}]),undefined);
  r.places.push({...pot,id:'river/other'});assert.equal(bareHooks(r,[look,take]),undefined);
});
test('巨蟹不能穿过桥或陆地去追铃，读档后留在铃所在的水面，普通冰场没有海豹搭档',()=>{
  const r={name:'珊瑚礁',note:'巡夜蟹',places:[{name:'沉铃',kind:'sign',x:11,y:3},{name:'绞索',kind:'sign',x:2,y:2}],
    grid:{width:15,terrain:['ggggggggggggggg','gwwwwwwwwwwwwwg','ggggggggggggggg']}};
  const {left,right,y}=patrolPool(r);
  assert.ok(right-left>100);assert.equal(y,24);
  r.grid.terrain[1]='gwwwwbbwwwwwwwg';
  assert.ok(patrolPool(r).left>7*16);assert.equal(patrolPool(r).right,right);
  r.grid.terrain[1]='gwwwwbbbggggggg';assert.equal(patrolPool(r),undefined);
  r.grid.terrain[1]='gwwwwwwwwwwwwwg';r.note='鱼鳞';assert.equal(patrolPool(r),undefined);
  assert.equal(sealShow({name:'新年冰舞',note:'双人排练'}),false);
  assert.equal(sealShow({name:'海豹歌剧团',note:'双人排练'}),true);
  const step={choice:{label:'敲响沉铃',outcome:'铃声一响，巨蟹夹住铜铃。'}};
  assert.equal(touchedClue('diveBell',step).key,'sunken');
  assert.equal(touchedClue('shellDoor',step),undefined);
  for(const outcome of ['没能拉响闷钟。','没拉动，水里还冒着气泡。','拒绝拉绳。另一边有铃声。']){
    step.choice.outcome=outcome;assert.equal(touchedClue('diveBell',step),undefined);
  }
  step.choice.outcome='没响。';assert.equal(touchedClue('diveBell',step),undefined);
  step.choice={label:'推开贝门',outcome:'门开了。'};
  assert.equal(touchedClue('shellDoor',step).key,'shell');
  step.choice.label='放弃推开贝门';assert.equal(touchedClue('shellDoor',step),undefined);
});

test('办完本站后只推荐能走到的水边，画齐两种鱼再指向星图，战斗和连线时不打断',()=>{
  const {site}=siteWithAllSlots('kit/river-town/v1','tide-lanterns','夏日码头',false,false);
  const r=checkSite(site,'tide-lanterns'),catalog=new RegionCatalog({test:r});
  r.contentHash='port';r.seed=32;
  const s={player:{region:'test'},encounters:{members:{}},facts:{visited:['test']},experienceLedger:{},
    whitebriar:{alarm:true,victory:true,soldiers:[]}};
  assert.equal(wayside(s,catalog)?.act,'sketch:find');
  s.fishBook={torch:{seen:1}};
  assert.equal(wayside(s,catalog)?.act,'sketch:find');
  s.fishBook.sail={seen:1};
  assert.equal(wayside(s,catalog),undefined);
  s.experienceLedger.last={state:'resolved',evidence:'observation',contentHash:'port',regionId:r.id};
  assert.equal(wayside(s,catalog)?.act,'sky:page');
  s.starBook={open:'test',pages:{test:{stamp:'port',figure:2,steps:[0]}}};
  delete s.fishBook;
  assert.equal(wayside(s,catalog),undefined);
  delete s.starBook.open;
  assert.equal(wayside(s,catalog)?.act,'sky:page','能接着画就优先返还上次进度');
  s.encounters.members.guard={regionId:'test',hp:2};
  assert.equal(wayside(s,catalog),undefined);
  s.encounters.members.guard.hp=0;
  s.whitebriar.victory=false;
  assert.equal(wayside(s,catalog),undefined);
});

test('报晓只随当段敲钟的选择生效，练习、改道、读档和他处的琴不会改天色',()=>{
  const rack={name:'晨钟的五弦钟架',kind:'sign',id:'tower/rack'};
  const site={soundscape:'deep-wood',people:[rack]};
  const moments=[
    {id:'start',on:'choice',at:'keeper',choices:[{next:'ring'},{next:null}]},
    {id:'ring',on:'choice',at:'rack',trial:'echo',choices:[{next:null}]}
  ];
  const tower={name:'云海报晓钟楼',id:'top',places:[rack],episode:{site,moments}};
  const dawn={decisions:{top:[0,0]}};
  assert.equal(onRidge(tower),true);
  for(const top of [[],[0],[1]])assert.equal(firstLight(tower,{decisions:{top,other:[0,0]}}),'moon');
  assert.equal(firstLight(tower,dawn),'amber');
  assert.equal(firstLight(tower,{}),'moon');
  assert.equal(firstLight({...tower,name:'云顶大钟楼'},dawn),undefined);
  assert.equal(firstLight({...tower,places:[{...rack,name:'柳木五弦琴'}]},dawn),undefined);
  assert.equal(firstLight({...tower,places:[{...rack,id:'other/rack2'}]},dawn),undefined);
  assert.equal(firstLight({...tower,episode:{site,moments:moments.slice(0,1)}},dawn),undefined);
  assert.equal(instrumentJob('echo',rack.name)[0],'敲钟');
  assert.notEqual(instrumentJob('echo','琴架')[0],'敲钟');
  assert.equal(chimes('balance',rack.name),false);
  assert.ok(chimes('echo','Silver bells'));
  assert.equal(chimes('echo','Bluebells'),false);
});

test('教堂和钟塔在门楼处落地，地图与音乐同源，保留作者要求的安静',()=>{
  const gate={kind:'ruin',y:3},props=[{kind:'stall',y:4},{kind:'lodge',y:5},gate];
  for(const [name,style] of [['蜂蜡大教堂','chapel'],['晓钟塔','belfry']]){
    const site={soundscape:'ruined-post',people:[]},r={name,episode:{site,moments:[]}};
    assert.equal(tradeAt(name),style);
    assert.equal(siteScore(r),style);
    assert.equal(chartSymbol(r),style);
    assert.deepEqual([...tradeFronts(style,props,true)],[[gate,style]]);
    site.soundscape='intentionally-quiet';
    assert.equal(siteScore(r),undefined);
    site.soundscape='quiet-field';
    site.people.push({fixture:{kind:'music-stage'}});
    assert.equal(siteScore(r),undefined);
  }
  assert.deepEqual(['六角蜂巢','日廊的晒翅石','崖边的听声石'].map(clueFor),['comb','sunStone','echoStone']);
});

test('地点、时段、可辨认的线索分别从已发布的地名和物名确定',()=>{
  assert.deepEqual(landscapeFor('灯船夜市'),{kind:'quay',light:'moon'});
  assert.deepEqual(landscapeFor('深林月下的坟场'),{kind:'wood',light:'moon'});
  assert.deepEqual(landscapeFor('白沫渠旧磨坊'),{kind:'mill',light:'sun'});
  assert.deepEqual(landscapeFor('夕阳渡口'),{kind:'quay',light:'amber'});
  const names=['桥头赈粮簿','西渠弯','水轮下的破麻袋','后窗下的拖痕','渠边晾袋台','摊边的湿木箱','西桥墩边的断栏','南岸歇脚石','夜市泊船牌'];
  assert.deepEqual(names.map(clueFor),['ledger','reeds','sacks','trail','rack','chest','planks','stone','waymark']);
  assert.deepEqual(['铜钉悬赏板','旧哨所的路标','北仓的单据箱','云'].map(clueFor),['notice','waymark','coffer',undefined]);
  assert.deepEqual(['倒扣铜锅的灯架','压在栗子筐下的价牌','码头潮尺','下层工牌板','顶梁牵引环','吊篮绞盘','老邮路的松根弯','折断的鹿角'].map(clueFor),
    ['cauldron','price','gauge','badges','pulley','winch','root','horn']);
  assert.equal(authorKitChoices({journey:{goal:'想去隐鹿湾的灯船夜市赎回刨子'}}).kits[0].id,'kit/river-town/v1');
});

test('流式世界按公开地标选行当，雾散、夜景、转述与玩家选择不会把场地偷换',()=>{
  const gate={kind:'ruin',y:4},roof={kind:'entry-grove',y:5};
  const quay=[{kind:'stall',y:7},{kind:'stall',y:10},{kind:'boat',y:4}];
  const sailor={name:'小满',persona:{occupation:'引港员',want:'去邮局学做风筝'}};
  assert.equal(tradeAt('船坞',[sailor]),'pilot');
  assert.equal(tradeAt('山上风筝铺',[sailor]),'kite');
  assert.equal(tradeAt('寄信的邮局',[sailor]),'post');
  assert.equal(tradeAt('信笺林',[{...sailor,persona:{...sailor.persona,occupation:'画师'}}]),undefined);
  assert.deepEqual([...tradeFronts('post',quay,true).entries()],[[quay[0],'post'],[quay[1],'net']]);
  assert.deepEqual([...tradeFronts('pilot',quay,true).values()],['pilot','boathouse']);
  assert.deepEqual([...tradeFronts('kite',[gate,roof],false).entries()],[[roof,'kite'],[gate,'wind-gate']]);
  assert.equal(tradeFronts(undefined,quay,true).size,0);
  assert.equal(tradeFronts('post',quay.slice(2),true).size,0);
  for(const title of ['雾中的港口','烟霭码头','雾港'])assert.equal(landscapeFor(title).light,'mist');
  for(const title of ['雾散后的海湾','晴日的雾港','夜里的雾港','雾港矿井'])assert.notEqual(landscapeFor(title,title.includes('矿井')?'hollow-quarry':undefined).light,'mist');
  assert.deepEqual(['左听号筒','东岸雾号','筝铺的扎船案','峡谷放飞台','铜夹','邮筒','裁剪台','矿车'].map(clueFor),
    ['hornWest','hornEast','kiteBench','kiteRail','clips','mailbox','worktable','cart']);
  assert.equal(localStyle({kind:'speaker',name:'引港员小满'},'reed-cape').job,'pilot');
  assert.equal(localStyle({kind:'speaker',name:'风筝匠竹青'},'braid').job,'kitewright');
});

test('五弦返场只在原琴架补奏，提到琴声、付费或正式考验都不触发',()=>{
  const e={site:{},choiceContract:'choice-actions/v1',moments:[{at:'local/lyre',trial:'echo'}]};
  const c={action:{kind:'decision'},label:'用两根手指当鸟脚，一步踩响一根弦'};
  const n={at:'local/lyre',text:'五根弦就在面前。',on:'choice',choices:[{...c,label:'先送他回去'},c]};
  assert.ok(stringCoda(e,n,1));
  for(const i of [0,2,-1])assert.equal(stringCoda(e,n,i),false);
  for(const edit of [{pay:{}},{open:true},{label:'听木鸟走弦'},{label:'先不走弦，回去报信'},{action:{kind:'observe'}}])
    assert.equal(stringCoda(e,{...n,choices:[{...c,...edit}]},0),false);
  for(const edit of [{at:'local/board'},{trial:'echo'},{on:'work'}])assert.equal(stringCoda(e,{...n,...edit},1),false);
});

test('星井只从眼前的物件取光照和暗号，岔路须先选，不因同名无关物件改变',()=>{
  const night=[{name:'月光下的井沿'}];
  assert.equal(sceneLight('星井绿洲','sun',night),'moon');
  assert.equal(sceneLight('正午的回廊','sun',night),'sun');
  assert.equal(sceneLight('尘封的矿道','grotto',night),'grotto');
  assert.equal(sceneLight('星井绿洲','sun',[{name:'夜光石',text:'月光下的井沿'}]),'sun');
  for(const name of ['月光下的井沿','老井','井','井栏','井台','Winding Well'])assert.equal(clueFor(name),'well');
  for(const name of ['天井','井工的试音簿','井绳','井边的铜铃','矿井口','旧井架','竖井','goodwill'])assert.notEqual(clueFor(name),'well');
  const e={site:{},choiceContract:'choice-actions/v1'};
  const hit={label:'指节敲井沿：笃，笃笃',action:{kind:'decision'}};
  const no={label:'今晚让驼队好好睡一觉',action:{kind:'decision'}};
  const n={on:'choice',text:'风静了。',choices:[no,hit]};
  assert.equal(windowRhythm(e,n),undefined);
  assert.deepEqual(windowRhythm(e,n,1),{well:true,pauseFirst:true,theatre:false,bird:false});
  for(const i of [0,2,-1])assert.equal(windowRhythm(e,n,i),undefined);
  for(const extra of [{gain:'copper'},{pay:{}},{label:'让小沙敲井沿：笃，笃笃'},{label:'敲井沿'},{label:'敲井沿：笃，笃笃还是笃笃，笃？'}])
    assert.equal(windowRhythm(e,{...n,choices:[no,{...hit,...extra}]},1),undefined);
});

test('敲窗只取现场已知的三拍暗号，绝不从结果倒推，也不替玩家做分支选择',()=>{
  const e={site:{},choiceContract:'choice-actions/v1',playContract:{localGoal:'陪木鸟找回家路'}};
  const c={action:{kind:'decision'},label:'照着暗号敲窗，让木鸟答一遍',outcome:'笃，笃笃'};
  const n={on:'choice',choices:[c],text:'头一下慢，后两下快。'};
  assert.deepEqual(windowRhythm(e,n),{pauseFirst:true,theatre:false,bird:true});
  assert.deepEqual(windowRhythm({...e,site:{music:'market-reel'}},{...n,text:'',choices:[{...c,label:'背过手敲窗：笃笃，笃'}]}),
    {pauseFirst:false,theatre:true,bird:true});
  const wood={...c,label:'用指节在木轨上敲出一慢两快的三声'};
  assert.deepEqual(windowRhythm(e,{...n,choices:[wood]}),{rail:true,pauseFirst:true,theatre:false,bird:true});
  for(const extra of [{label:'先不要敲窗'},{label:'听他在木轨上敲三下'},{label:'告诉阿朵可以敲窗'},{label:'在木轨上敲，别敲窗'},{label:'告诉他我会敲门'},{pay:{amount:1}},{action:{kind:'fixture'}},{open:true}])
    assert.equal(windowRhythm(e,{...n,choices:[{...c,...extra}]}),undefined);
  for(const extra of [{text:''},{choices:[c,c]},{text:'笃，笃笃？还是笃笃，笃？'},{on:'enter'},{trial:'echo'}])
    assert.equal(windowRhythm(e,{...n,...extra}),undefined);
  for(const pause of [false,true]){
    for(const rate of [.25,1,4,100]){
      const taps=intervals(pause).map(t=>888+t*rate);
      assert.ok(followsBeat(taps,pause));
      assert.equal(followsBeat(taps,!pause),false);
    }
    for(const times of [[],[1,2,3],[1,1,3],[0,5,Infinity],[4,5,8,10]])assert.equal(followsBeat(times,pause),false);
  }
});

test('同一职业的人物换装不会复用别人的贴图，名字和职业都参与识别',()=>{
  const cook={name:'玛拉',persona:{occupation:'旅店掌柜'}};
  assert.equal(localStyle(cook,'elder').job,'cook');
  const mine=['矿坑领班陶婶','看轨人小岚','支柱工柏叔'].map(name=>localStyle({name},'elder'));
  assert.equal(new Set(mine.map(s=>s.key)).size,3);
  assert.equal(new Set(mine.map(s=>s.cloth)).size,3);
  assert.deepEqual(localStyle({name:'看轨人小岚'},'elder'),mine[1]);
});

test('矿道沿真实矿车和车挡铺设，绕开石柱、积水、封路和线索，断路不画穿墙轨道',()=>{
  const signs=[{kind:'sign',name:'矿车',x:0,y:2},{kind:'sign',name:'止动楔',x:8,y:2},{kind:'sign',name:'工牌',x:3,y:2}];
  const grid={width:9,height:5,terrain:['ccccccccc','cccccwccc','cccccwccc','cccccwccc','cccccbccc'],
    blocked:['000001000',...Array(4).fill('0'.repeat(9))]};
  const r={grid,props:[{kind:'wall-fragment',x:2,y:2}],places:signs};
  const path=haulLine(r);
  assert.deepEqual(path[0],{x:0,y:2});
  assert.deepEqual(path.at(-1),{x:8,y:2});
  assert.deepEqual(haulLine(r),path);
  assert.equal(path.length,13);
  for(const [i,t] of path.entries()){
    if(i) assert.equal(distance(t,path[i-1]),1);
    assert.ok(grid.terrain[t.y][t.x]!=='w' && grid.blocked[t.y][t.x]!=='1');
    assert.ok(!same(t,signs[2])&&!blocks(r.props[0],t));
  }
  assert.ok(path.some(t=>grid.terrain[t.y][t.x]==='b'));
  assert.deepEqual(haulLine({...r,places:signs.slice(1)}),[]);
  grid.terrain[4]='cccccwccc';
  assert.deepEqual(haulLine(r),[]);
});

test('公会的盾灵睁眼，河蟹扬泥，预警和地面标记一致',()=>{
  const player={region:'field',x:2,y:4},foe={regionId:player.region,x:2,y:5,behavior:'mark',hp:3,aim:{x:2,y:4},name:'散落的旧盾灵'};
  const s={player,encounters:{members:{foe}}};
  assert.match(combatWarning(s,'空格'),/独眼.*叉号/);
  player.x--;assert.match(combatWarning(s,'空格'),/红光熄灭/);
  foe.name='芦苇泥蟹';player.x++;assert.match(combatWarning(s,'空格'),/交叉泥印/);
});

function siteWithAllSlots(kitId,variant,name,compass,alternate) {
  const layout=sceneKits[kitId].variants[variant];
  const overrides=[],people=[],encounters=[];
  for(const [slot,s] of Object.entries(layout.slots)) {
    if(alternate && s.alternate) overrides.push({slot,position:'alternate'});
    if(s.role==='encounter') encounters.push({id:slot,slot,behavior:s.behaviors[0]});
    else people.push({id:slot,slot,role:s.role==='person'?'resident':'sign',name:slot,
      ...(s.role==='fixture'&&{fixture:{kind:s.kind,initial:'resting',changes:[]}})});
  }
  const draft={name,arrival:compass?'东北边有一个摊位。':'沿路抵达。',sceneKitPlan:{kitId,variant,overrides},
    episode:{site:{people,encounters,open:true,passage:'走上小路'},route:null,moments:[]}};
  return {draft,site:compileKitSite(draft.episode.site,[],matchKit(draft),draft)};
}
function checkSite(site,label) {
  const {width,height,patches,people,encounters,props}=site;
  const terrain=Array(height).fill(site.ground.repeat(width));
  for(const patch of patches) paintLand(terrain,patch);
  const grid={width,height,terrain,blocked:Array(height).fill('0'.repeat(width))};
  const region={id:'test',grid,props,places:people,exits:[]};
  const catalog=new RegionCatalog({test:region});
  const start={x:Math.floor(width/2),y:height-3};
  const habitat={'mill-island':'mill','tide-lanterns':'tide','lantern-ridge':'grove','fern-gully':'grove','quarry-pool':'cave','star-oasis':'oasis'}[label];
  if(habitat){
    Object.assign(region,{episodeSpawn:start,episode:{site},name:'自选地点'});
    const pool=shoal(catalog,region);
    assert.equal(pool?.water,habitat,label);
    assert.ok(catalog.route('test',start,p=>distance(p,pool.at)===1,encounters),label+' fishing');
  }
  const exit={x:start.x,y:height-1};
  assert.ok(catalog.walkable('test',start),label+' entry');
  assert.ok(catalog.route('test',start,p=>same(p,exit),encounters),label+' exit');
  for(const obj of [...people,...encounters]) {
    assert.notEqual(terrain[obj.y][obj.x],'w',label+' water '+obj.id);
    assert.ok(!props.some(p=>blocks(p,obj)),label+' decor '+obj.id);
    assert.ok(catalog.route('test',start,p=>distance(p,obj)===1,encounters),label+' inaccessible '+obj.id);
  }
  if(site.soundscape==='working-mill') {
    const seat=millSeat(region);assert.ok(seat);assert.equal(terrain[seat.y][seat.x],'w');
  }
  if(site.soundscape==='tidal-quay') {
    assert.ok(props.some(p=>p.kind==='boat'));
    if(site.music!=='market-reel')assert.ok(props.some(p=>p.kind==='stall'));
    assert.ok(terrain.join('').split('w').length>50);
  }
  return region;
}
test('风筝铺和海岸地名会推荐相应的组合，保留作者明确指定的地形',()=>{
  for(const [name,variant] of [['离岛邮局','tide-lanterns'],['北岬角的灯塔','tide-lanterns'],['山脊风筝铺','lantern-ridge'],
    ['纸鸢山','lantern-ridge'],['山顶的旧邮局','sheltered-bend'],['风筝港','tide-lanterns'],['纸鸢绿洲','star-oasis']]){
    const {draft}=siteWithAllSlots('kit/roadside-station/v1','sheltered-bend',name,false,false);
    const plan=matchKit(draft);
    assert.equal(plan.variant,variant,name);
    assert.equal(authorKitChoices({journey:{goal:'我想去'+name}}).kits[0].id,plan.kitId,name);
    draft.arrival='看东岸的树。';assert.equal(matchKit(draft),draft.sceneKitPlan);
  }
});

test('海上双埠、岬角、风岭和花房不动槽位，分支和地形指令优先，地图与音乐同源',()=>{
  const quay='kit/river-town/v1',ridge='kit/wild-trail/v1';
  const patches=new Set();
  for(const [kit,id,name,theme,store]of [[quay,'tide-lanterns','海上邮局','post','邮局'],[quay,'tide-lanterns','雾海灯塔','pilot','引航灯塔'],
    [ridge,'lantern-ridge','纸鸢铺','kite','风筝铺'],
    ['kit/roadside-station/v1','oak-crossroads','日光温室','glass','玻璃花房'],
    ['kit/roadside-station/v1','sheltered-bend','春雨花房','glass','玻璃花房']])for(const alt of [true,false]){
    const {draft,site}=siteWithAllSlots(kit,id,name,true,alt);
    const plan=draft.sceneKitPlan,source=draft.episode.site;
    const original=compileKitSite(source,[],plan);
    assert.notDeepEqual(site.patches,original.patches);
    assert.deepEqual(site.people,original.people);
    assert.deepEqual(site.encounters,original.encounters);
    assert.ok(site.patches.length<=18 && site.props.length<=48);
    patches.add(JSON.stringify(site.patches));
    for(const m of [{tile:{x:7,y:8},choices:[]},{choices:[{land:{x:3,y:4,w:1,h:1,tile:'b'}}]}])
      if(!m.choices.length)assert.deepEqual(compileKitSite(source,[m],plan,draft),original);
      else assert.throws(()=>compileKitSite(source,[m],plan,draft),/超出组合/);
    const region=checkSite(site,id);
    region.name=name;region.episode={site,moments:[]};
    assert.equal(chartSymbol(region),theme);
    assert.equal(siteScore(region),theme);
    assert.ok(regionLandmarks(region).some(o=>o.name===store && Number.isFinite(o.x)));
    for(const prop of site.props){
      const wet=region.grid.terrain[prop.y][prop.x]==='w';
      assert.equal(wet,prop.kind==='boat',name+' '+prop.kind+' '+prop.x+','+prop.y);
    }
    draft.episode.route={};
    assert.deepEqual(compileKitSite(source,[],plan,draft),original);
  }
  assert.equal(patches.size,5);
  assert.deepEqual(['温室东窗','春日花盆','小蓝盆','铜管的拉杆','铜管乐谱'].map(clueFor),
    ['casement','planter','bluepot','valve','ledger']);
  assert.equal(tradeAt('药师家',[{name:'种花人'}]),undefined);
});

test('水上剧团两种舞台保留人物与听众区，船停在水上，回访旧地形不改一格',()=>{
  assert.deepEqual(['台边的空窗框','戏单','卧室的窗框'].map(clueFor),['frame','playbill','window']);
  assert.equal(localStyle({name:'绘窗人阿绫'},'braid').job,'painter');
  assert.equal(localStyle({name:'木匠陶叔',occupation:'走脚工坊的玩具木匠'},'elder').job,'maker');
  assert.deepEqual(['老船长柏叔','琴师芦青','小丑豆帽'].map(name=>localStyle({name},'headcloth').job),['captain','fiddler','jester']);
  const kit='kit/inn-courtyard/v1';
  for(const variant of sceneKitVariants[kit])for(const alt of [false,true]){
    const {draft,site}=siteWithAllSlots(kit,variant,'浮岛戏班',true,alt);
    const plain=compileKitSite(draft.episode.site,[],draft.sceneKitPlan);
    assert.deepEqual(plain.people,site.people);
    assert.equal(plain.soundscape,'roadside-inn');
    assert.equal(site.soundscape,'tidal-quay');
    assert.equal(site.music,'market-reel');
    for(const saved of [site,plain]){
      const r=checkSite(saved,variant);
      r.name=draft.name;r.episode={site:saved};
      const copy=structuredClone(r),show=playhouse(r);
      assert.equal(show.quay,true);
      assert.equal(show.b-show.a+1,variant==='west-stage'?9:10);
      assert.deepEqual(copy,r);
      for(const {x,y,kind} of r.props)if(kind==='boat')assert.equal(r.grid.terrain[y][x],'w');
      r.places=r.places.filter(p=>p.id!=='stage');
      assert.equal(playhouse(r),undefined);
    }
    for(const patch of sceneKits[kit].variants[variant].mutableLand){
      const withAudience=compileKitSite(draft.episode.site,[{choices:[{land:patch}]}],draft.sceneKitPlan,draft);
      assert.deepEqual(withAudience,site);
    }
    assert.deepEqual(compileKitSite(draft.episode.site,[{tile:{x:1,y:1},choices:[]}],draft.sceneKitPlan,draft),plain);
  }
});
for(const [kit,variants] of Object.entries(sceneKitVariants)) if(/river-town|wild-trail/.test(kit)) {
  for(const variant of variants) test(variant+' 主位置和备选位置全占时，入口、出口和互动点互通',()=>{
    for(const alt of [false,true]) checkSite(siteWithAllSlots(kit,variant,'自选地点',false,alt).site,variant);
  });
}
test('写出沙漠目的地能接上绿洲，指定方向或旧坐标不能擅自挪走',()=>{
  for(const name of ['沙海候星驿','骆驼商队的绿洲','The Singing Dunes','月牙泉边的旧营地']){
    const id='kit/roadside-station/v1',v='sheltered-bend';
    const {draft,site}=siteWithAllSlots(id,v,name,false,false);
    assert.equal(site.soundscape,'desert-wind');assert.equal(matchKit(draft).variant,'star-oasis');
    const r=checkSite(site,'star-oasis');
    assert.ok(r.props.some(p=>p.kind==='ruin') && r.props.some(p=>p.kind==='well'));
    draft.arrival='营地的西边有个风铃。';
    assert.equal(matchKit(draft),draft.sceneKitPlan);
  }
  for(const name of ['白沙滩','沙丁鱼市','沙漏边的茶馆']) {
    const {draft}=siteWithAllSlots('kit/roadside-station/v1','sheltered-bend',name,false,false);
    assert.notEqual(matchKit(draft).variant,'star-oasis');
  }
});
test('旧稿选通用驿站时补足地域特征，保留明确的方位、桥面和站点身份',()=>{
  const id='kit/roadside-station/v1';
  for(const variant of sceneKitVariants[id]) for(const name of ['白沫渠旧磨坊','灯船夜市']) for(const alt of [false,true]) {
    const {draft,site}=siteWithAllSlots(id,variant,name,true,alt);
    assert.deepEqual(matchKit(draft),draft.sceneKitPlan);
    const old=compileKitSite(draft.episode.site,[],draft.sceneKitPlan);
    assert.deepEqual(site.people,old.people);
    checkSite(site,variant+name);
    draft.arrival='欢迎';
    assert.equal(matchKit(draft).kitId,'kit/river-town/v1');
    draft.episode.moments=[{tile:{x:1,y:1},choices:[]}];
    assert.deepEqual(matchKit(draft),draft.sceneKitPlan);
    assert.deepEqual(compileKitSite(draft.episode.site,draft.episode.moments,draft.sceneKitPlan,draft),old);
  }
});

test('矿坑绞盘和顶梁牵引环同占一处时，保留原交互并把第二件物品挪到同岸',()=>{
  const kit='kit/wild-trail/v1',variant='quarry-pool';
  const {draft,site}=siteWithAllSlots(kit,variant,'退潮的矿坑',true,true);
  const source=draft.episode.site,plan=draft.sceneKitPlan;
  const second={slot:'rest',name:'顶梁牵引环',id:'brace',role:'sign',fixture:null};
  const add=obj=>compileKitSite({...source,people:[...source.people,obj]},[],plan,draft);
  const extra=add(second),position=extra.people.at(-1);
  assert.deepEqual(extra.people.slice(0,-1),site.people);
  assert.deepEqual(extra.encounters,site.encounters);
  assert.deepEqual(add(second),extra);
  const first=site.people.find(p=>p.id==='rest');
  assert.equal(position.y,first.y);
  assert.ok(!same(position,first)&&distance(position,first)<=2);
  assert.ok(!position.propView);
  checkSite(extra,'吊篮绞盘和顶梁牵引环');
  assert.throws(()=>add({...second,slot:'reception',role:'worker'}),/已占用/);
  assert.throws(()=>add({...second,fixture:{kind:'barred-door'}}),/已占用/);
  assert.throws(()=>add({...second,slot:'shelf'}),/不在选中的构图/);
});
