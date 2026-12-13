import {speech} from './recordings';
import {vale,sing,melody,bellLabel} from '../contracts/moon-vale';
import {valeLead} from '../world/moon-vale';
import type {World} from '../world/store';
import {dialogue} from './dialogue';
import type {RegionCatalog} from '../../content/seed/regions';
import {keepsake} from '../world/moon-vale';
import {btn} from './panels';

export function valeDialogue(s:World,at:string,catalog?:RegionCatalog) {
  const w=s.whitebriar,v=w?.vale;
  if(!w?.victory || ![vale.trail,vale.camp,vale.north,vale.south,vale.tree,vale.island].some(id=>id===at)) return;
  const t=dialogue();
  if(at===vale.trail) {
    t.lines.push(v?.bond?'铃铛一响，栗米先往南跑了两步，回头等你。':
      v?'雾里还藏着那首寻羊的小调。':'铃里塞着纸条。「捡到一只耳朵尖沾了梨汁的小羊，请送回月铃谷。别给它吃梨了。求你。」');
    t.notes.push(v?.bond?'回羊圈喝热奶或换旅铃。':'南墙下有一条山径。随时可从谷口往西回关。');
    t.replies.push(btn('passage:'+vale.id,v?'回月铃谷':'沿铃声下谷',true),btn('close','留下'));
    return t;
  }
  if(!v) return;
  if(at===vale.island && v.call) {
    t.lines.push('亭柱上留着两行字。「天黑了，替没回家的人留一盏灯。要是回来得晚，就给我带个故事。」');
    const gifts=(v.finds ?? []).flatMap(f=>{
      const site=catalog?.all[f.region];
      return site?[site.name+'　'+keepsake(site)]:[];
    });
    if(gifts.length) {
      t.lines.push('栗米挨个嗅过挂在檐下的东西。在这儿，走得再远也有记号。');
      t.notes.push('你们带回了 '+gifts.length+' 件纪念物。',...gifts.slice(-5));
    } else t.notes.push('给栗米系上青铃，在关外留意星芒。你们找到的纪念物会挂在这里。');
  } else if(at===vale.camp) {
    if(!v.call) {
      t.lines.push(speech.lost.text);
      t.lines.push(speech.bells.text);
      t.notes.push('先去北坡或南岸都行。避开攻击等一等，动物自己会走开。打退它们，铃声会变。');
      t.notes.push(valeLead(s).text);
    } else {
      t.lines.push(v.bond?'栗米！你又长胖了。给我看看，还戴着那只'+bellLabel(v.bell!)+'哪。':
        speech.found.text);
      t.notes.push('青铃能在有线索的关外地点找到纪念物和金币。铜铃能在每处关外地点替你挡 1 点伤害。可回来换铃。');
      if(v.bell!=='seek') t.replies.push(btn('white:vale-seek','系青铃，陪我寻宝',true));
      if(v.bell!=='shield') t.replies.push(btn('white:vale-shield','系铜铃，陪我护路',!!v.bell));
    }
    if(s.player.hp<6) t.replies.push(btn('white:vale-rest','喝一碗热羊奶，回满体力'));
  } else if(at===vale.tree) {
    if(v.call) {
      t.lines.push('一颗梨砸在你脚边。小羊一动不动，假装没看见。');
      t.notes.push(v.bond?'栗米已经认得回家的路了。':'湖面浮起一行白石。可以穿过湖心亭，向西送栗米回去。');
    } else if(!v.air?.heard || !v.brook?.heard) {
      t.lines.push('树洞里有咀嚼声。你弯下腰，一只小蹄子把半颗梨推了出来。');
      t.notes.push('要让小羊出来，得用这里的两只空铃，敲出北坡和南岸的曲子。',valeLead(s).text);
    } else {
      const tune=melody(v);
      t.lines.push('一大一小两只铃垂在梨树下。先敲北坡的两声，再敲南岸的两声。');
      t.notes.push('风铃「'+sing(tune.slice(0,2))+'」　水铃「'+sing(tune.slice(2))+'」');
      t.notes.push('已敲　'+[...v.tune.map(n=>sing([n])),...Array(4-v.tune.length).fill('◇')].join('　'));
      t.replies.push(btn('white:vale-low','咚　大铃',true),btn('white:vale-high','叮　小铃'));
      if(v.tune.length) t.replies.push(btn('white:vale-clear','从头再来'));
    }
  } else {
    const wind=at===vale.north,mark=wind?v.air:v.brook;
    t.lines.push(!mark?(wind?'有东西在坡上刨土，风铃抖个不停。':'半空的翅影遮住了水面，水铃没入波纹里。'):
      wind?mark.outcome==='quiet'?'卷角兽伏在梨花里打盹。风把铃声送上了山坡。':'卷角兽跑远了。风从铃上的小裂缝里漏过。':
      mark.outcome==='quiet'?'晶翅蛾合拢翅膀。两滴水珠悬在铃沿。':'一片碎翅压低了水铃。');
    if(!mark) t.notes.push(wind?'过北桥往西，引卷角兽冲过来。往旁边让开，收剑等它吃梨，或趁机反击。':
      '到南桥西边，先留在光圈中央，外圈散去再走一步。也可以击退晶翅蛾。');
    else if(!mark.heard) t.replies.push(btn(wind?'white:vale-wind':'white:vale-water',wind?'听风铃的前半句':'听水铃的后半句',true));
    else t.notes.push((wind?'前半句　':'后半句　')+sing(wind?melody(v).slice(0,2):melody(v).slice(2)),valeLead(s).text);
  }
  t.replies.push(btn('close','离开'));
  return t;
}
