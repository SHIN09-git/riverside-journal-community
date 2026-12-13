import {test} from 'node:test';
import {ShorePlay} from '../src/client/shore-play.ts';
import {shoreParts} from '../src/contracts/shore-work.ts';
import {Rubbing} from '../src/client/rubbing.ts';
import {RoutinePlay} from '../src/client/routine-play.ts';
import assert from 'node:assert/strict';
import {handwork,windCourse,hornSong} from '../src/contracts/handwork.ts';
import {beaconReading,beaconState,acceptsTrial} from '../src/contracts/field-trial.ts';

function station(name,text,label,outcome='',kind='decision') {
  const item={id:'one',name,role:'sign'};
  const n={on:'choice',at:'one',text,choices:[{label,outcome,action:{kind}}]};
  const e={site:{people:[item]},moments:[n],choiceContract:'choice-actions/v1'};
  return {item,n,e,choice:n.choices[0],play:(index=0)=>handwork(e,n,index)};
}

test('清除遮挡只取当前选项中的可见文字，铜刻字要逐字取自本段，水下符号要有碑文支持',()=>{
  const {play,n,choice}=station('带灰的铜器','灰尘盖住了铭文。','擦掉灰尘','你逐字读出：“云岭驿馆·春分”。','observe');
  assert.deepEqual(play(),{kind:'rub',material:'bronze',inscription:'云岭驿馆·春分'});
  choice.outcome='刻字旁有人说：“您请”。';assert.deepEqual(play(),{kind:'rub',material:'bronze'});
  choice.outcome='你逐字读出：“<script>”。';assert.equal(play().inscription,undefined);
  choice.outcome='还是看不清铭文。';assert.equal(play(),undefined);
  choice.outcome='露出刻字。';choice.pay={item:'gold',amount:1};assert.equal(play(),undefined);
  delete choice.pay;n.trial='echo';assert.equal(play(),undefined);
  const stone=station('长满海草的石碑','石碑下还有刻线。','拨开海草','画着一口沉铃、一只巨蟹和浮桥。','observe');
  assert.deepEqual(stone.play(),{kind:'rub',material:'kelp'});
  stone.n.reading={paragraphs:['巨蟹在浮桥旁，沉铃压在水下。']};
  assert.deepEqual(stone.play(),{kind:'rub',material:'kelp',tide:true});
  assert.deepEqual(station('岩壁','有一道刻痕。','拂去细沙','刻痕显出来了。').play(),{kind:'rub',material:'rock'});
});
test('擦拭按实际覆盖计算，抬手不能跨栏画线，单次快速拖动、键盘和混用都能完成',()=>{
  for(const reverse of [false,true]){
    const b=new Rubbing();b.stroke(NaN,25);b.stroke(-1,-1);b.lift();
    assert.equal(b.progress,0);const start=reverse?159:30,end=reverse?30:159;
    b.stroke(start,40);b.lift();b.stroke(end,40);
    assert.equal(b.finished(1),false);assert.equal(b.done,false);
    b.stroke(start,40);assert.equal(b.done,true);
    assert.equal(b.stroke(end,40),false);
  }
  const b=new Rubbing();
  for(const invalid of [-1,4,.4,NaN])assert.equal(b.section(invalid),false);
  assert.equal(b.section(2),true);assert.equal(b.section(2),false);
  assert.equal(b.progress,36);
  b.stroke(35,40);b.stroke(80,40);assert.ok(b.finished(0));assert.ok(!b.finished(1));
  b.section(1);assert.equal(b.done,true);
});
test('手上动作来自本站选定的正向决定，不能借后面的选择替换现在的行动',()=>{
  for(const [task,at,text,label,outcome] of [
    ['apple','苹果篮','面皮边留一指，沾了蜜就捏不拢。','摆好苹果，刷蜜封口','一片接一片的苹果排在面皮上。'],
    ['scallion','青葱捆','收口压在底下。','捣碎葱花，拌进薯泥，卷起','卷好后把缝压到底下。'],
    ['honey','烤箱','蜜泡起来了。','移到炉口','面团烘成栗子色。'],
    ['crust','面包窑','一头已经烤黄。','翻转再烘，敲敲底','两边咚咚响。'],
    ['bell','水下的沉钟','听得见蟹钳的响声。','拉到底后放开','大蟹抱住了铜钟。'],
    ['circle','深蓝旗','海豹在冰上绕内圈。','沿外圈绕一圈','它和我并肩滑回来了。'],
    ['weave','红色三角旗','看着海豹的尾巴。','交替换边三回','在冰上交错三次。'],
    ['curtain','冰上白星','海豹停了下来。','敲两下鞋跟再鞠躬','它回了两下。']
  ]){
    const {play,n,choice,item}=station(at,text,label,outcome);
    assert.deepEqual(play(),{kind:'routine',task});
    n.choices.unshift({...choice,label:'放弃，'+label});assert.equal(play(),undefined);
    assert.deepEqual(play(1),{kind:'routine',task});
    for(const patch of [{gain:'herb'},{open:true},{witness:'elder'},{land:{}},{visitor:{}},
      {action:{kind:'observe'}},{outcome:'没能完成。'+outcome},{label:'请别人替我'+label}]){
      n.choices[1]={...choice,...patch};assert.equal(play(1),undefined,task+JSON.stringify(patch));
    }
    n.choices[1]=choice;item.fixture={kind:'gate'};assert.equal(play(1),undefined);
  }
  assert.equal(station('红旗','这是冰面上的长尾龙。','看尾巴，交替换边三次','完成交错').play(),undefined);
  assert.equal(station('沉钟','霜很重。','拉到底再放开','没人听见钟声。').play(),undefined);
});

test('八种练习在每一步都留有解法，错误输入不推进，不依赖动画计时，完成后不能再结算',()=>{
  for(const task of ['apple','scallion','honey','crust','bell','circle','weave','curtain']){
    const ways=(p,level=0)=>{
      assert.ok(level<8);assert.ok(p.tip.length===3&&p.tip.every(s=>!!s));
      assert.equal(p.tap(-1),undefined);assert.equal(p.tap(p.card.keys.length),undefined);
      if(p.done){for(let i=0;i<p.card.keys.length;i++)assert.equal(p.tap(i),undefined);return 1;}
      let count=0;
      for(let i=0;i<p.card.keys.length;i++){
        const another=Object.assign(new RoutinePlay(task,0),p);
        const result=another.tap(i);
        if(result==='miss'){
          assert.equal(another.step,p.step);assert.equal(another.mask,p.mask);assert.equal(another.done,false);
          assert.ok(another.miss);
        }else{assert.ok(result);assert.ok(!another.miss);count+=ways(another,level+1);}
      }
      assert.ok(count>0,task+' '+p.step);return count;
    };
    for(let i=-4;i<=11;i++){
      const p=new RoutinePlay(task,i);
      assert.equal(ways(p),task==='apple'?12:task==='bell'?[3,5,8][p.depth-3]:1);
    }
  }
});

test('查验窗霜和管阀须由所选动作与本步结果同时支持，不能根据场景名猜案情',()=>{
  const pane=station('温室北窗','张开窗子。','同时摸摸玻璃内外的白霜','外面是暖的，里面结了冰。','observe');
  assert.deepEqual(pane.play(),{kind:'pane'});
  pane.choice.outcome='窗外的玻璃结着冰，里面却暖。';
  assert.equal(pane.play(),undefined);
  pane.choice.label='不摸玻璃，离开';
  pane.choice.outcome='外面是热的，里面是冷的。';
  assert.equal(pane.play(),undefined);
  const pipe=station('铜管拉柄','蓝盆在下面。','保持蓝盆不动，拉闭、推开、再拉闭','一簇雪从管口涌出。雪停了。');
  assert.deepEqual(pipe.play(),{kind:'valve',cloth:false});
  pipe.choice.label='关阀，打开，重新关好';
  pipe.n.text='下面铺了黑布。';
  assert.deepEqual(pipe.play(),{kind:'valve',cloth:true});
  for(const outcome of ['水还在流。','雪花从管口钻出来，关不住。','管口飞出雪花，重新闭好后仍在落。']){
    pipe.choice.outcome=outcome;assert.equal(pipe.play(),undefined);
  }
});

test('拼画沿用眼前的物证，不擅自指定编号或揭露后续答案',()=>{
  const item=station('晒信的铜夹','半幅画在风里晃。第三只铜夹下有两颗鞋钉。','拿靴尖挨个对上','第三幅的蓝线接上了。','observe');
  assert.deepEqual(item.play(),{kind:'join',slot:2,boot:true});
  for(const line of ['第六幅才是对的。','第十幅才有鞋钉。','第三幅和第四幅都能拼上。']){
    item.choice.outcome=line;assert.equal(item.play(),undefined);
  }
  item.choice.outcome='把这些画都拼起来。';
  for(const text of ['半幅画的笔触很熟悉。','第0张半幅画','第八幅画是半幅画','第三张和第四张各是半幅画。']){
    item.n.text=text;assert.equal(item.play(),undefined);
  }
  item.n.text='把半张画放回第四枚铜夹。';
  assert.deepEqual(item.play(),{kind:'join',slot:3,boot:false});
});

test('近景只承接所选动作，放弃、付费、转场、机关、正式考验和旧契约都不劫持',()=>{
  const {e,n,item,play,choice}=station('山间放飞台','风向正好。','迎风放线，让纸船飞起来');
  n.choices.unshift({...choice,label:'收起船，放弃这次放飞'});
  assert.equal(play(),undefined);assert.equal(play(2),undefined);assert.equal(play(-1),undefined);
  assert.deepEqual(play(1),{kind:'launch',fish:false});
  for(const patch of [{gain:{}},{pay:{}},{via:{}},{open:true},{land:{}},{visitor:{}},{action:{kind:'observe'}},
    {label:'告诉她怎样放飞船'},{label:'等着他放飞纸船'},{label:'不要放飞纸船'},{label:'请人帮我放飞船'}]){
    n.choices[1]={...choice,...patch};assert.equal(play(1),undefined,JSON.stringify(patch));
  }
  n.choices[1]=choice;
  for(const patch of [{trial:'beacon'},{on:'work'},{at:'other'}])assert.equal(handwork(e,{...n,...patch},1),undefined);
  assert.equal(handwork({...e,choiceContract:undefined},n,1),undefined);
  for(const edit of [{role:'worker'},{fixture:{kind:'lamp'}}]){
    e.site.people=[{...item,...edit}];assert.equal(play(1),undefined);
  }
  const build=station('纸鸢铺的工作台','放下纸船。','糊好两面帆，给船画条鱼');
  assert.deepEqual(build.play(),{kind:'frame',fish:true});
});

test('纸船航线有起落，每处都有且只有一种拉法，收放都要用，风向和落点可重复',()=>{
  const cases=new Set();
  for(let seed=-1024;seed<=1024;seed++){
    const course=windCourse(seed);
    assert.deepEqual(course,windCourse(seed));assert.equal(course.length,6);
    let at=2;
    for(const point of course){
      assert.equal(at,point.start);assert.ok([1,2,3,4].includes(point.end));
      assert.ok(Math.abs(point.push)<=1);
      assert.deepEqual([-1,0,1].filter(n=>point.start+point.push+n===point.end),[point.move]);
      at=point.end;
    }
    const y=course.map(p=>p.end);
    assert.ok(new Set(y).size>=3);
    for(const a of [1,-1])assert.ok(course.some(p=>p.move===a));
    cases.add(JSON.stringify(course));
  }
  assert.ok(cases.size>=6);
});

test('低音、弱回声、远处干扰与静音提示共用节拍，不替玩家选船',()=>{
  const {play,choice}=station('石岸号谱','西口铜号呜、呜、呜——，第二声轻。东口锡号嘟、嘟、嘟——，被盖住了。','把两边的号声记下来','','observe');
  const chart=play();
  assert.equal(chart.action,'chart');
  assert.deepEqual(hornSong(chart,0).map(m=>[m.kind,m.soft]),[['short',false],['short',true],['long',false]]);
  assert.equal(hornSong(chart,1).at(-1).kind,'haze');
  choice.label='先查西边的号声';
  assert.equal(play(),undefined);
  const turn=station('左听号筒','石壁传来铜号呜、呜、呜——。','把筒口转离石壁，单听西航道','呜、呜——，一短一长。','observe').play();
  assert.equal(turn.action,'turn');assert.equal(hornSong(turn,0).length,3);assert.equal(hornSong(turn,1).length,2);
  const reverse=station('石岸号谱','东口锡号嘟、嘟、嘟——，第二声轻。西口铜号呜、呜——，被盖住了。','把两边的号声记下来').play();
  assert.deepEqual(reverse.tracks.map(t=>[t.side,t.soft,t.distant]),[['west',undefined,true],['east',1,false]]);
  assert.equal(station('石岸号谱','东西两口先后传来号声。呜、呜——。嘟、嘟、嘟——。','记下两边的号声').play(),undefined);
  assert.equal(station('左听号筒','石壁传来铜号呜、呜、呜——。','把筒口转离石壁，单听西航道','呜——、呜。').play(),undefined);
  const counter=station('东口听号筒','摆锤与锡号。','听完两轮，跟摆锤数拍','嘟、嘟、嘟——嗒。嗒。嗒。嘟、嘟、嘟——','observe');
  const count=counter.play(),song=hornSong(count,0);
  assert.equal(count.action,'count');assert.equal(count.beats,3);
  assert.deepEqual(song.map(s=>s.kind),['short','short','long','tick','tick','tick','short','short','long']);
  assert.ok(song.every((s,i)=>!i||song[i-1].at+song[i-1].ms<s.at));
  for(const outcome of ['只有海浪','嘟、嘟——','两轮一模一样，都是两短一长。','十一拍后重复两短一长。']){
    counter.choice.outcome=outcome;assert.equal(counter.play(),undefined);
  }
});

test('沿海手艺能实际操作、可纠错，纸船顺序与海浪轻重都留给玩家',()=>{
  const paths={
    ship:[[1,0,2,3],[0,1,2,3]],gauge:[[0,2,1]],inner:[[1,2,1,1,2,1]],outer:[[0,2,0,0,2,0]],
    surf:[[1,1,0,2],[0,0,1,2]],net:[[0,1,0,1,2,0,1,2]],shoal:[[0,0,2,1,0,2,1,2]]
  };
  for(const part of Object.keys(shoreParts))for(const sequence of paths[part]){
    const p=new ShorePlay(part);
    for(const [i,k] of sequence.entries()){
      const nope=part==='ship'?(i===1?sequence[0]:(k+2)%4):part==='surf'&&i<3?2:(k+1)%3;
      assert.equal(p.tap(nope),false);
      assert.ok(p.message);
      assert.equal(p.step,i);
      assert.equal(p.tap(k),true);
      assert.ok(p.tip.every(Boolean));
    }
    assert.ok(p.done);
    assert.equal(p.tap(0),undefined);
    assert.deepEqual(p.notes,sequence);
  }
  const station1=station('旧街的浮子潮尺','第一道铜钉','用浮子走过的刻度量出间隔','浮子从第一道铜钉走到第三道','observe');
  assert.deepEqual(station1.play(),{kind:'shore',task:'gauge'});
  station1.choice.outcome='失败了。';
  assert.equal(station1.play(),undefined);
  station1.choice.outcome='浮子从第一道铜钉走到第三道';
  station1.choice.pay={item:'grain',amount:1};
  assert.equal(station1.play(),undefined);
});

test('灯盘读数和进度同源，校正现状，保留回忆、提示与旁白',()=>{
  const seed=8802010,steps=[0,4,6,8];
  const sample='内港亮了一盏灯。灯盘上九朵浪花还暗着，东口又响起两短一长。';
  const values=[3,4,5,6,9];
  for(let i=0;i<values.length;i++){
    const moves=steps.slice(0,i),lights=beaconState(seed,moves).lights;
    assert.equal(lights,values[i]);
    assert.equal(acceptsTrial('beacon',seed,moves),i===4);
    const text=beaconReading(sample,lights);
    assert.ok(text.endsWith('，东口又响起两短一长。'));
    assert.ok(text.includes(i===4?'九盏灯都亮了':lights+'盏亮着'));
  }
  for(const t of ['昨晚，灯盘上九朵浪花还暗着。','请把九盏灯都点亮。','“灯盘上九朵浪花还暗着。”','灯盘上九朵浪花暗了六朵。'])
    assert.equal(beaconReading(t,5),t);
});
