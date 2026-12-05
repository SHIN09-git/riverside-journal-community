import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import { z } from 'zod';
import { proactiveDraft } from '../src/server/destination.mjs';
import { destinationPrompt } from '../src/server/journey-agent.mjs';
import { elderRoutes } from '../src/contracts/story.ts';
import { checkPayload } from '../src/contracts/content.ts';
import { newWorld, sceneErrand, WorldStore } from '../src/world/store.ts';

// Both models see the same two player decisions. The second is from a previously played voyage.
export function sceneRequest(route) {
  const opening = route === 'opening';
  const story = opening
    ? {
        origin: 'town',
        place: '河岸镇',
        speaker: '桑婆婆',
        detail: elderRoutes.reeds.detail,
        choice: 'reeds'
      }
    : {
        origin: 'river/previous/landing',
        place: '芦药湾',
        speaker: '老周',
        detail: '船工说，北边石滩的双鱼药箱是旧船留下的，退潮时能捡到里面的配方页。',
        after: { title: '认准药船', task: 'inspect', returnTo: 'elder' }
      };
  const evidence = opening
    ? [{ kind: 'quest', text: story.detail }]
    : [
        { kind: 'find', text: '望台下的石柱露出第二道刻痕，浅船已经能过。' },
        { kind: 'quest', text: '告诉阿芦水已退过第二道刻痕，领到 3 金币船脚。' },
        { kind: 'talk', text: '在河岸镇走访货郎陶叔。' },
        { kind: 'travel', text: '动身去渡口，准备搭船去芦药湾。' }
      ];
  return {
    story,
    previous: opening ? [] : ['芦药湾'],
    activity: { region: 'town', clues: evidence.slice(-1), evidence },
    donated: opening ? 0 : 3,
    quest: opening ? 'active' : 'donated',
    number: opening ? 1 : 2
  };
}

const base = JSON.parse(
  await readFile(new URL('../content/authoring/ferry-sample.json', import.meta.url), 'utf8')
);
const compact = proactiveDraft
  .pick({ name: true, featureName: true, featureText: true })
  .extend({ errand: proactiveDraft.shape.errand.omit({ task: true, returnTo: true }) });

export function sceneProfile(tier, request, feedback) {
  if (tier === 'reuse') {
    const opening = Boolean(request.story.choice);
    const prompt = [
      '你为中文像素 RPG 写能直接游玩的新一站。只输出所需 JSON，不使用工具。',
      JSON.stringify({ story: request.story, previous: request.previous }),
      '游戏已备好地图、商人、船工、价格和奖励。新地名不可重复。写现场看得见的地标和新的差事，兑现上一站提出的具体实物。每句尽量 8 至 25 字。',
      opening
        ? '这是芦岸药船。船工请玩家就地调查地标，回镇向桑婆婆交差，地标须写到药。'
        : '这是北边石滩。船工请玩家向当地掌柜打听双鱼药箱和配方页，回镇向陶叔交差。',
      'request 说清行动及收信人，finding 要有发现，reply 是收信人的回话，onward 给下一站留下具体东西和缘由。',
      feedback && '上次候选未通过：' + feedback
    ]
      .filter(Boolean)
      .join('\n\n');
    return {
      shape: compact,
      prompt,
      expand: (d) => ({
        ...base,
        ...d,
        english: opening ? 'Reed Landing' : 'Stone Landing',
        landscape: opening ? 'reedbank' : 'quay',
        feature: opening ? 'boat' : 'log',
        arrival: d.featureText,
        rumor: d.errand.request,
        basisIndex: 0,
        possibility: request.story.detail,
        errand: { ...d.errand, task: opening ? 'inspect' : 'ask', returnTo: opening ? 'elder' : 'merchant' }
      })
    };
  }
  const extra =
    tier === 'rich'
      ? [
          '这份候选供细写版本使用。把上一站的一个具体物证贯穿抵达、调查和回话，让玩家凭物证得出尚未明说的新信息。',
          '让掌柜和船工各有一种能从措辞辨认的营生或习惯；捐粮对白要体现捐粮具体改变了谁的处境。',
          '差事要能由现有交互完成，交差解决眼前问题，另用一件可辨识的实物引出下一站，并说明为何现在要去。关键对白可以写两句，每个字段仍遵守游戏字数限制。'
        ].join('\n')
      : '';
  return {
    shape: proactiveDraft,
    prompt: [destinationPrompt(request, feedback), extra].filter(Boolean).join('\n\n'),
    expand: (draft) => draft
  };
}

// The browser-ready clock stops before this replay. Exercise the same quest handlers as a player.
export async function verifyPlayableErrand(built) {
  const descriptor = JSON.parse(await readFile(path.join(built, 'descriptor.json'), 'utf8'));
  const files = new Map(
    await Promise.all(
      descriptor.payloadFiles.map(async (f) => [f.path, await readFile(path.join(built, f.path))])
    )
  );
  const pack = await checkPayload(descriptor, files);
  const store = new WorldStore(
    Object.assign(newWorld(descriptor.validation.testedBaseBuildId), descriptor.manifest.target)
  );
  assert.equal((await store.activate(pack, async () => {})).phase, 'active');
  const region = pack.region.id;
  const q = sceneErrand(pack.region);
  const approach = (id, person) =>
    Object.assign(store.state.player, { region: id, x: person.x, y: person.y + 1 });
  approach(region, q.giver);
  assert.ok(store.takeErrand().ok);
  approach(region, q.objective);
  assert.ok(store.interact(q.objective.id).ok);
  assert.equal(store.state.errands[region], 'found');
  approach(q.returnTo === 'guide' ? region : 'town', q.receiver);
  const gold = store.state.player.gold;
  assert.ok(store.reportErrand(region, q.receiver.id).ok);
  assert.equal(store.state.player.gold - gold, 2);
  assert.equal(store.state.errands[region], 'done');
  const lead = store.leadFrom(region);
  assert.equal(lead.detail, q.onward);
  return { name: pack.region.name, title: q.title, task: q.task, returnTo: q.returnTo, onward: lead.detail };
}
