export const roadGoals={
  relay:'去记忆城看末班车，弄清那封没寄出的信',
  luggage:'去记忆城行李房，替乘客找回同一只包',
  harbour:'去回潮码头，查旧船信号，陪乘客走完最后一程',
  storm:'去回潮码头，冒雨救人，再陪乘客走完最后一程',
  recital:'去露天乐台，安静听完一场演出，不要战斗',
  echo:'去回声井，循井壁水纹救出守井人',
  boss:'去回声井，亲手击败井底的守卫'
} as const;
export type RoadName=keyof typeof roadGoals;
export const roadName=(words?:string)=>(Object.keys(roadGoals) as RoadName[]).find(k=>roadGoals[k]===words?.trim());
export const signalTrips={
  skyline:'去霓虹高架城，用暗号识别冒牌巡航车，不要战斗',
  spire:'去云海风铃塔，敲三拍辨认哪一艘是载人的云舟',
  relayRing:'去轨道环站，发识别信号接回失联的穿梭舱'
} as const;
const verbs={signal:/暗号|三拍|密信号|密语信号|假拍|辨[船灯]|识别信号|对(?:接|上)?口令|引开窃听|secret (?:signal|knock)|three (?:beats|knocks)/i,
  power:/供电|送电|通电|配电|接电|电路|转电|试电|电闸|电源|调电|修电|分电|电力|接通|点亮/,
  listening:/(?<!窃|偷|监)听(?!见|取|到)|旁听|看演出|听完|观看|观演|欣赏|看乐队/,rescue:/救|营救|护送|援救|解救/,
  boss:/打败|击败|打倒|决斗|挑战|打怪|打斗|打架|战斗|交战|击退|讨伐|战胜|作战|击杀|迎战|攻打|斩|动刀|杀|打[龙王狼]|boss/i,
  quiet:/安静|宁静|和平|不动手|免战|非战|静静|静听|静看|从容/};
export function wishes(words:string){
  const yes:string[]=[],no:string[]=[];
  for(const clause of words.replace(/(?:但我想|但是|而是|只想|只要|然后|可是|同时|还想|不过|并且想|又想|而要|却想|也想)/g,'，')
    .split(/[，。！？；,.!?;\n]/u)){
    if(!clause.trim())continue;
    const i=clause.search(/不(?:去|到|要|能|用|需|许|要我|愿|必|想|打|动|战|斗|杀|再|可|做|允许|希望)|(?<![识辨分告区离特个类差性等鉴惜])别|拒绝|禁止|免去|避免|不要再|无战|不能|不可|禁止|谢绝|杜绝|无需|不准|毋须|免战|非战/);
    if(i!==0)yes.push(i<0?clause:clause.slice(0,i));
    if(i>=0)no.push(clause.slice(i));
  }
  // Hearing a signal isn't a request to attend a performance.
  const matches=(key:string,clause:string)=>verbs[key as keyof typeof verbs]?.test(
    key==='listening'?clause.replace(/听(?:一听|听|清|懂|出|对方的|他们的|双方的)?(?:暗号|三拍|回拍|假拍|识别信号)/g,'暗号'):clause);
  const actions=(clauses:string[])=>Object.keys(verbs).filter(k=>clauses.some(c=>matches(k,c)));
  const positives=actions(yes),forbidden=actions(no);
  const quiet=positives.includes('quiet')||forbidden.includes('boss')||no.some(s=>/战|打|暴力|伤|动手|杀|武器|动刀/.test(s));
  const conflict=positives.some(p=>forbidden.includes(p))||quiet&&positives.includes('boss');
  return {yes,no,positives,forbidden,quiet,conflict,verify:(quote:string,action:string)=>
    !!quote&&yes.some(c=>c.includes(quote))&&positives.includes(action)&&!forbidden.includes(action)&&!!matches(action,quote)};
}
