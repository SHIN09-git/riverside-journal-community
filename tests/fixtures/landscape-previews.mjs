import {white} from '../../src/contracts/whitebriar.ts';
import {kitPreview} from './scene-kit-preview.mjs';

const samples=[
  ['tide-lanterns',white.inscription,'灯船夜市','旧货摊贩陶九','摊边的湿木箱','夜市认领簿','断了漆的箱子是今天从水里捞的。','查一下失物'],
  ['mill-island',white.seal,'白沫渠旧磨坊','搬运工苇娜','水轮下的破麻袋','桥头赈粮簿','昨天的麻袋又漏了。你看见水边的白印没？','核对发粮数'],
  ['fern-gully',white.rowan,'回声苔林','猎人白蔷','林下的爪印','遗落的围巾','林子里有两种爪印。你看到大的那种了吗？','问清来路'],
  ['quarry-pool',white.gate,'翠盐矿坑','凿石匠卯一','石沿的缆绳','旧矿洞口的风灯','从前敲一下墙能听到三声。现在多了一声。','听听回音'],
  ['winter',white.passSignal,'大雪松林','守路人三田','林边的风灯','过山的登记簿','外面雪下得很急，你靴子都湿透了吧？','问问雪后的小路'],
  ['spring',white.passCrank,'桃花谷','花农小满','绑在树下的丝带','梢头的风铃','刚才有个姑娘来讨一把花瓣。她说是带去给海看的。','问问她走了多久'],
  ['star-oasis',white.bellRope,'沙海候星驿','寻泉人赛拉','井边的铜铃','商队的行程簿','井底有一串脚印。可从昨晚起，我们就没打上来过一滴水。','向她借一盏灯']
];

export const landscapes=samples.map(([label,anchor,name,keeper,object,ledger,hook,button],index)=>({
  label,anchor,goal:'去'+name+'找'+keeper+'，'+button+'。',interaction:'host',
  make(request) {
    const d=kitPreview(request,index<2?'kit/river-town/v1':'kit/wild-trail/v1',
      label==='winter'?'fern-gully':label==='spring'?'lantern-ridge':label);
    d.name=name;d.arrival=keeper+'站在路旁。';
    const [npc]=d.episode.site.people;
    npc.name=keeper;npc.text=hook;npc.role=index===0?'trader':'worker';
    d.episode.site.people.push(...[[object,'trail'],[ledger,'notice']].map(([name,slot])=>({
      id:slot,slot,name,role:'sign',text:'雨水已经干了。',persona:null,fixture:null
    })));
    const moment=d.episode.moments[0];
    moment.text=hook;moment.choices[0].label=button;moment.choices[0].outcome='你记下了'+keeper+'的证词。';
    return d;
  }
}));
