import {riverWorkSites as sites} from '../../src/contracts/water-day.ts';

const choice=(label,outcome,next=null)=>({label,outcome,next,pay:null,gain:null,land:null,open:false,visitor:null,witness:null});

export function millEpisode({repair=false,divertWater=false}={}) {
  const at=sites.mill;
  const first={id:'wheel',on:'choice',at,
    text:repair?'木楔还卡在磨轮里。谷生说，拔楔可以试磨一炉。':'磨轮的木销松了。谷生把木楔搁在石槽边，等你拿主意。',
    choices:repair?[
      choice('换销拔楔，试磨一炉','谷生托起轮缘，你把新销敲紧，拔出木楔。','bake'),
      choice('让轮子继续歇着','你把新销放回谷生手边，木楔仍卡在轮里。')
    ]:[
      choice('打入木楔，让磨轮停下','你把木楔打进石槽。磨轮停了下来。'),
      choice('暂时让磨轮继续转','你把木楔放在窗台上，磨轮照常转动。')
    ]};
  const changes=[{node:'wheel',option:0,kind:'service',service:at,expected:!repair,open:repair}];
  const moments=[first];
  if(divertWater) moments.unshift({id:'start',on:'work',at:sites.gate+'#mill',
    text:'谷生想听磨轮转起来的声音。三槽闸的西槽通往磨坊。',
    choices:[choice('给西槽放水','水推起磨轮。轮轴响了一声，谷生俯身去看木销。','wheel')]});
  if(repair) {
    const done=choice('出炉收磨','两张饼出了炉。谷生接过木楔，停轮检查新销的磨痕。');
    done.witness={at:'seed/river/miller',text:'第一炉饼是你亲手磨的。我还留着换下来的木销。'};
    moments.push({id:'bake',on:'work',at:at+'#bake',text:'去磨轮边，拿一份自己的粮试磨这一炉。',choices:[done]});
    changes.push({node:'bake',option:0,kind:'service',service:at,expected:true,open:false});
  }
  return {anchor:at,site:null,moments,changes};
}
