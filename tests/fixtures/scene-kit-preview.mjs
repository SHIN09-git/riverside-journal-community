import {white} from '../../src/contracts/whitebriar.ts';

export function kitPreview(request,kitId,variant) {
  const station=kitId.includes('roadside');
  const stage={slot:'stage',id:'stage',name:'木台的琴架',text:'琴架朝着台下的空地。',role:'sign',persona:null,
    fixture:{kind:'music-stage',initial:'playing',changes:[]}};
  const person={slot:station?'reception':'musician',id:station?'host':'artist',name:station?'守驿人周玲':'乐手秦舟',
    role:'resident',text:station?'路口的车多，进来些说话。':'我今天拿的是木琴。',persona:null,fixture:null};
  const effects={next:null,land:null,open:false,visitor:null,witness:null};
  const choice=station?{
    label:'问路牌的位置',outcome:'守驿人指了指土路旁的牌子，说过了弯还能看见。',action:{kind:'decision'},
    pay:null,gain:null,...effects
  }:{
    action:{kind:'fixture',operation:'rest-stage',from:null,cost:null,followup:null},flavor:null,...effects
  };
  return {
    name:station?'土路驿站':'灯下庭院',english:station?'A Roadside Station':'The Lantern Court',
    arrival:station?'树下站着接待客人的周玲。':'大厅外传来琴声。木台和听众区在前面。',
    basisIndex:0,possibility:'先到现场看看。',
    sceneKitPlan:{kitId,variant,overrides:[]},
    experiencePlan:{scope:'entry_fragment',goal:'选择现场接下来的活动。',connection:'这里可以开始一段后续旅程。',
      earlyLead:null,firstAction:{nodeId:'first',choiceIndex:0},remainingWork:['继续本地活动，留下能够回访的结果。']},
    episode:{
      choiceContract:'choice-actions/v1',anchor:request.journey?.anchorId ?? white.gate,route:null,changes:[],playContract:null,
      site:{open:true,passage:'到现场看看',people:station?[person]:[stage,person],encounters:[]},
      moments:[{id:'first',at:'local/'+(station?'host':'stage'),on:'choice',tile:null,reading:null,
        text:station?'守驿人放下手上的账本，听你说话。':'台上奏起了琴曲。',choices:[choice]}]
    }
  };
}
