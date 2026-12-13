import assert from 'node:assert/strict';
import path from 'node:path';
import {white} from '../src/contracts/whitebriar.ts';
import {windCourse} from '../src/contracts/handwork.ts';
import {kitPreview} from './fixtures/scene-kit-preview.mjs';

// These use ordinary choice actions. No game-side IDs, flags or task state
// are injected to start, skip or finish a close-up.
function preview(label,anchor,name,steps){
  return {label,anchor,goal:'去'+name+'看看。',make(request){
    const ridge=label==='sails';
    const d=kitPreview(request,ridge?'kit/wild-trail/v1':'kit/river-town/v1',ridge?'lantern-ridge':'tide-lanterns');
    d.name=name;
    d.episode.site.people=steps.map(([slot,title])=>({slot,id:slot,role:'sign',name:title,
      text:'风把一张纸条吹到了脚边。',fixture:null,persona:null}));
    d.episode.moments=steps.map(([slot,,text,label,outcome],i)=>({
      id:i===0?'first':slot,on:'choice',at:'local/'+slot,text,tile:null,reading:null,
      choices:[{label,outcome,next:steps[i+1]?.[0] ?? null,action:{kind:'decision'},
        pay:null,gain:null,land:null,open:false,witness:null,visitor:null}]
    }));
    return d;
  }};
}
export const handworkTrips=[
  preview('letters',white.seal,'海上邮局',[
    ['pier','晒信的铜夹','架上七张半幅画，第三张露出两颗鞋钉。','拿靴尖挨个对上','第三张的鞋底接上了。']
  ]),
  preview('sails',white.inscription,'石崖风筝铺',[
    ['trail','纸鸢铺的工作台','把纸船放在案上。','糊好帆，给船画条鱼','船帆张开了，鱼眼在发亮。'],
    ['lookout','山间放飞台','风吹向对岸。','迎风放线，放飞纸船','船过了最后的风口。']
  ]),
  preview('signals',white.rowan,'回声湾的灯塔',[
    ['notice','石岸号谱','西口铜号呜、呜、呜——，第二声轻。东口锡号嘟、嘟、嘟——，被盖住了。','记下两边的号声','风从西边吹来。'],
    ['pier','左听号筒','石壁传来铜号呜、呜、呜——，第二声很轻。','把筒口转离石壁，单听西航道','呜、呜——，一短一长。'],
    ['cargo','东口听号筒','摆锤和锡号都响了。','听完两轮，跟摆锤数拍','嘟、嘟、嘟——嗒。嗒。嗒。嘟、嘟、嘟——']
  ])
];

export async function checkHandwork({page,object,saved,whenState,dismiss,art,reply,act},region,prefix,data){
  const panel=page.locator('.handwork'),finish=act('beats:finish');
  const steps=region.episode.moments;
  const click=i=>act('beats:pick-'+i).click();
  const choices=s=>s.decisions?.[region.id]??[];
  const shot=name=>page.screenshot({path:path.join(art,data.label+'-'+name+'.png')});
  data.tasks=[];
  for(const [i,step] of steps.entries()){
    await object(prefix+'/'+step.at.split('/').at(-1));
    const locked=await saved();
    const start=async()=>{
      await reply('event:'+region.id+':'+step.id+':0:'+region.contentHash);
      await panel.waitFor();
      assert.equal(await finish.isVisible(),false);
      assert.ok(await act('beats:auto').isVisible());
    };
    await start();
    await page.keyboard.press('1');
    await act('beats:back').click();
    const back=await saved();
    for(const key of ['decisions','player','eventSeq'])assert.deepEqual(back[key],locked[key]);
    await start();
    const canvas=panel.locator('canvas');
    const clean=await canvas.evaluate(c=>Number.isInteger(c.clientWidth/c.width) && c.clientWidth/c.width===c.clientHeight/c.height);
    assert.ok(clean,'整数像素');
    if(data.label==='letters'){
      await click(1);assert.equal(await finish.isVisible(),false);
      const box=await canvas.boundingBox();
      await canvas.click({position:{x:Math.floor(box.width*.36),y:Math.floor(box.height*.22)}});
      assert.match(await panel.innerText(),/对上了/);
    }else if(data.label==='sails' && i===0){
      await click(2);assert.match(await panel.innerText(),/先做/);
      for(const key of ['1','2','3'])await page.keyboard.press(key);
    }else if(data.label==='sails'){
      const course=windCourse(region.seed);
      await click(course[0].move===1?0:2);
      assert.match(await panel.innerText(),/高了|低了/);
      for(const step of course)await click(step.move+1);
    }else{
      const count=i===2?1:2;
      for(let j=0;j<count;j++){
        await click(j);
        await panel.locator('b').filter({hasText:/听清|还有一处/}).waitFor({timeout:8500});
      }
      if(i===1)assert.match(await panel.innerText(),/短 轻短 长.*短 长/);
      if(i===2)assert.match(await panel.innerText(),/短 短 长.*3 拍.*短 短 长/);
    }
    await finish.waitFor();
    await shot(step.id);
    assert.equal(choices(await saved()).length,i);
    await finish.click();
    const state=await whenState(s=>choices(s).length===i+1,'只记一次现场选择');
    assert.equal(choices(state)[i],0);
    await dismiss();
    data.tasks.push({action:step.choices[0].label,cancelKeptProgress:true,chosen:0});
  }
}
