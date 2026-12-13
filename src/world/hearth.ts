import {inReach,type RegionCatalog} from '../../content/seed/regions';
import {white,type InnCrest} from '../contracts/whitebriar';
import {landscapeFor} from '../contracts/landscape';
import {episodeState} from '../contracts/episode';
import type {World} from './store';
import {memories} from './river-lights';

export type InnTale={id:string;label:string;story:string;reply:string;crest:InnCrest;region?:string;eventId?:string};
const firesideReplies:Record<'wheat'|'fern'|'skiff'|'star',string> = {
  wheat:'“小时候，我的第一份差事就是扶好面袋。师傅夸我扶得牢。”她笑了笑。“其实我站着睡着了。”',
  fern:'“我小的时候，以为走丢了就得喊救命。后来发现，喊一声开饭了，林子里准有人答应。”',
  skiff:'“下回见着船家，替我问一句，水上的月亮跟岸上的，是不是同一个价钱？”',
  star:'她用指尖蘸了茶，在桌上写下地名。“等你再回去，替我看看他们过得好不好。”'
};
export const crestNames:Record<InnCrest,string>={
  bells:'双铃',wheat:'麦穗',skiff:'小舟',lamb:'羊角',star:'星芒',fern:'蕨叶'
};

// Keep the guest book local to this playthrough. A downloaded package,
// an overheard rumour or progress on a different save isn't a lived tale.
export function innTales(s:World,c:RegionCatalog):InnTale[] {
  const w=s.whitebriar;
  if(!w?.victory)return [];
  const tales:InnTale[]=[];
  const local=memories(s,c).at(-1);
  if(local) {
    const r=c.get(local.regionId),mood=landscapeFor(r.name,r.episode?.site?.soundscape);
    const crest=mood.kind==='wood'?'fern':mood.kind==='mill'?'wheat':mood.kind==='quay'?'skiff':'star';
    const solved=r.episode && episodeState(r.episode,s.decisions?.[r.id]).steps.find(step=>step.node.trial);
    const memory=solved?.choice.outcome || local.summary.replace(/来了，可以去听听对方怎么说。$/u,'来了。');
    const reply=/邮局|邮馆|邮所|邮站|信局/.test(r.name)?
      '玛菈摸了摸围裙的口袋。“我也留着一封。纸都快磨透了，那句‘今天吃的什么’，我还是舍不得丢。”':
      /风筝|纸鸢/.test(r.name)?'“小时候我也放过。风好大的那天，线断了。第二年，我在隔壁村的梨树上认出了自己的围裙带。”':
      firesideReplies[crest];
    tales.push({id:'road/'+local.contentHash,region:r.id,eventId:local.eventId,label:'讲讲'+r.name,crest,
      story:'「'+r.name+'」　'+memory,reply});
  }
  if(w.vale?.bond)tales.push({id:'lamb',label:'栗米喜欢哪支曲子',crest:'lamb',
    story:'我把找回栗米时的旋律哼了一遍。最后那个音还没出口，桌子底下就有人替我接上了。',
    reply:'“我算是明白了。你俩进门的时候，我喊一声客人，怎么有两位回头。”'});
  if(w.bridgeRun?.landings[2])tales.push({id:'boat',label:'托比和打湿的靴子',crest:'skiff',
    story:'从桥下回来的时候，托比一直攥着我的袖口。上了岸，才发现我也一直攥着他的。',
    reply:'“怪不得他问我会不会补衣裳。那孩子给了我两颗纽扣，嘱咐我挑好看的给你。”'});
  const bread=w.breadSack?.decision?.to;
  if(bread)tales.push({id:'bread',label:'那炉面包',crest:'wheat',
    story:bread==='village'?'还没走到旅店门口，我就闻到了面包香。长凳上，谁都没挪开中间那个空位。':
      '我看见你在面包匣上蒙油布，就想，马跑得快些，他们能吃上热的吗？',
    reply:bread==='village'?'“那个位子当然是给你留的。我可没见过哪个村子，把回来吃饭的人算成客人。”':
      '“我又裹了一层布。等他们吃完要是还热乎，就留着给守夜的人暖手吧。”'});
  tales.push({id:'gate',label:'关门升起的那一刻',crest:'bells',
    story:w.boss.bell?.by==='rowan'?'洛安在墙上敲响了钟。关门升起来，我才发觉自己一直屏着气。':
      '关门升起来的时候，铁链响得厉害。门那头的风吹了我满脸，我忽然想回头看一眼。',
    reply:w.medicine==='given'?'“洛安回来拿布条，说还得学一学你那个结。明早你教他，别告诉他是我说的。”':
      '“从我这扇窗只能看见半截石墙。可那天我听见风，就知道路通了。”'});
  tales.push({id:'home',label:'第一回走进木桥村',crest:'star',
    story:'刚进村的时候，我不知道该往哪儿走。你们旅店的灯，白天也亮着。',
    reply:'“客人总说这盏灯费油。可万一有人想回来，恰好又忘了哪扇门呢？”'});
  return tales;
}

export function restAtInn(s:World,c:RegionCatalog,story:string,priorNights:number) {
  const w=s.whitebriar;
  const host=c.locate(white.mara);
  if(!w?.victory || !host || host.region.id!==white.village || s.player.region!==host.region.id ||
    priorNights!==s.facts.rests || !inReach(s.player,host.place))return;
  return innTales(s,c).find(t=>t.id===story);
}
