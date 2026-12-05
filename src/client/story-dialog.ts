import type { Place } from '../../content/seed/regions';
import { offerableErrand, reportableErrand, sceneErrand, type WorldStore } from '../world/store';
import { btn } from './panels';
import { dialogue } from './dialogue';
import {episodesForQuestion} from '../world/episodes';
import {river} from '../../content/seed/water-day';
import {resolveActiveGoal} from '../world/goals';

export type FerryRoute = { id: string; hash: string; name: string; origin?: string; landmark?: string };

export function expectedOrigin(world: WorldStore, routes: FerryRoute[], reported?: string) {
  if (reported) return reported;
  const s = world.state,
    here = s.player.region;
  if (here !== 'town') return s.errands?.[here] ? here : undefined;
  const returned = Object.entries(s.errands ?? {})
    .reverse()
    .find(
      ([id, step]) =>
        step === 'done' && !routes.some((r) => r.origin === id && s.facts.visited.includes(r.id))
    );
  return returned?.[0] ?? (s.elderLead ? 'town' : undefined);
}

export function storyDialog(
  world: WorldStore,
  person: Place,
  routes: FerryRoute[],
  reported?: string,
  passage?: string
) {
  const s = world.state,
    here = world.catalog.get(s.player.region),
    stage = s.errands?.[here.id];
  const talk = dialogue();
  const errands=s.activePackages.flatMap(ref=>{
    const region=world.catalog.all[ref.regionId];
    if(!region?.story) return [];
    const id=region.id, progress=s.errands?.[id];
    const quest=progress==='found'?reportableErrand(s,world.catalog,id):
      progress?sceneErrand(region,world.catalog):offerableErrand(s,world.catalog,id);
    if(!quest || ![quest.giver.id,quest.objective.id,quest.receiver.id].includes(person.id)) return [];
    return [{id,progress,quest}];
  });
  const tracked=errands.length>0?resolveActiveGoal(s,world.catalog).detail?.goal.id:undefined;
  const priority=({id,progress,quest}:typeof errands[number])=>id===reported?4:id===tracked?3:
    progress==='found' && quest.receiver.id===person.id?2:!progress && quest.giver.id===person.id?1:0;
  errands.sort((a,b)=>priority(b)-priority(a));
  for(const {id,progress,quest:q} of errands) {
    if(id===reported && progress==='done' && q.receiver.id===person.id) {
      talk.lines.push('“'+q.reply+'”');
      talk.notes.push('你收下了两枚金币。');
    } else if(progress==='found' && q.receiver.id===person.id) {
      talk.replies.push(btn('report-'+id,'交差：'+q.title,true));
    }
    if(q.giver.id===person.id) {
      if(!progress) {
        talk.lines.push('“'+q.request+'”');
        talk.notes.push(q.action+'，'+q.report+'。办完能领两枚金币。');
        talk.replies.push(btn('take-errand:'+id,'我来帮忙：'+q.title,true));
      } else if(progress==='active') {
        talk.notes.push(q.action+'。');
      } else if(progress==='found' && q.receiver.id!==person.id) {
        talk.notes.push(q.report+'。');
      }
      if(progress && id!==reported) talk.lines.push('“'+q.onward+'”');
    }
    if(q.objective.id===person.id && progress==='found') talk.notes.push(q.finding,q.report+'。');
  }
  const boatman = world.ferryCrew()?.id === person.id;
  if (boatman || ['elder', 'merchant', 'speaker'].includes(person.kind)) {
    const unseen = routes.filter((r) => !s.facts.visited.includes(r.id));
    const expected = expectedOrigin(world, routes, reported);
    const question=expected==='town' && s.intentEvents?.[river.elder];
    const fulfilled = question?episodesForQuestion(s,world.catalog,question).size>0:
      expected && s.activePackages.some(r => world.catalog.get(r.regionId).episodeOrigin === expected);
    const waitingForShip = !!expected && !fulfilled && !routes.some((r) => r.origin === expected);
    const route =
      (boatman && routes.find((r) => r.id === passage && r.id !== here.id)) ||
      (expected && unseen.find((r) => r.origin === expected)) ||
      (!waitingForShip && here.id === 'town' && unseen[0]);
    if (route) {
      const clue = route.landmark && route.origin ? '靠岸就能看见' + route.landmark + '。' : '';
      const news = boatman
        ? '“我这趟去' + route.name + '。' + clue + '要跟我走吗？”'
        : '“刚有人从' + route.name + '回来。' + clue + '阿芦认得路，去镇西南渡口找他就行。”';
      if (boatman || here.id === 'town') {
        talk.lines.push(news);
        talk.replies.push(boatman ? btn('sail-' + route.hash, '坐你的船去' + route.name, true)
          : btn('meet-ferry-' + route.hash, '去渡口找阿芦'));
      }
    } else if (waitingForShip && boatman && here.id !== 'town' && stage === 'done') {
      talk.lines.push('“你上回捎来的话我记着。有消息了，我就告诉你。”');
    } else if (here.id === 'town' && waitingForShip && (person.id===river.elder || !s.intentEvents?.[river.elder])) {
      const waiting =
        expected !== 'town'
          ? '你打听的事还没回音。'
          : (s.elderLead === 'reeds' ? '芦湾药船' : s.elderLead === 'terraces' ? '梯田粮仓' : '你跟婆婆说的那件事') + '还没传来消息。';
      if(person.id===river.elder && s.intentEvents?.[river.elder])
        talk.lines.push('“'+waiting+'等有了准信，我再告诉你。”');
      else if (s.quest.stage === 'active')
        talk.lines.push(
            '“' +
              waiting +
              (s.player.bag.grain < 3 ? '东林的麦子这时候正好收。”' : '三份新麦凑齐了，正好可以交粮。”')
        );
      else if (!boatman && !s.ferryErrand) {
        talk.lines.push('“' + waiting + '阿芦倒是缺个人替他看看北路的水痕。你若顺路，去渡口问问他。”');
        talk.replies.push(btn('find-ferry', '去问阿芦水痕的事'));
      } else if (s.ferryErrand === 'requested')
        talk.lines.push('“' + waiting + '北路东望台能看清水位，阿芦还等着那句准话呢。”');
      else talk.lines.push('“' + waiting + '回头我也替你留意着。”');
    }
  }
  return talk;
}
