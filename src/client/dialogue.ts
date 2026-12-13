import {paperPicture} from './ui-ink';
import { SUPPLIES, type Place } from '../../content/seed/regions';
import { elderRoutes } from '../contracts/story';
import { outcomeText, type World } from '../world/store';
import {isWhitePerson,whitePortrait} from './white-art';
import { personArt } from './characters';
import { btn, choices, say } from './panels';
import { escapeHtml } from './text';
import {personSkin} from '../../content/seed/people';
import {roadStamp} from './road-stamps';
import {consignments,type CargoKind} from '../contracts/water-day';
import {cargoBalance,deliveredCargo} from '../world/freight';
import {river} from '../../content/seed/water-day';
import {serviceOpen} from '../world/patches';
import {waterLabels} from '../world/water-day';

// Authored text stays plain. Only the controls contain markup from the game.
// Keep all options discoverable on short windows and at the largest text
// size. The cue occupies its own row; it never overlays a reply.
export function followReadingScroll(dialog:HTMLDialogElement) {
  const body=dialog.querySelector<HTMLElement>('#dialog-body')!;
  const cue=dialog.querySelector<HTMLButtonElement>('#read-scroll')!;
  let frame=0;
  const measure=()=>{
    frame=0;
    const visible=dialog.open && dialog.dataset.layout==='conversation' && body.clientHeight>0;
    const below=body.scrollHeight-body.clientHeight;
    const needs=visible && below>cue.offsetHeight+4;
    if(cue.hidden===needs)cue.hidden=!needs;
    if(!needs)return;
    const tail=body.scrollTop+4>=below;
    const label=tail?'回到上面 ↑':'向下翻看 ↓';
    if(cue.textContent!==label)cue.textContent=label;
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
  const observer=new ResizeObserver(schedule);
  observer.observe(body);
  new MutationObserver(schedule).observe(body,{childList:true,subtree:true,characterData:true});
  body.addEventListener('scroll',schedule,{passive:true});
  body.addEventListener('toggle',schedule,true);
  cue.addEventListener('click',()=>{
    const step=Math.max(48,body.clientHeight-48);
    body.scrollTop=body.scrollTop+4>=body.scrollHeight-body.clientHeight ? 0 : body.scrollTop+step;
    measure();
  });
}

export type Dialogue = {
  lines: string[];
  notes: string[];
  replies: string[];
  moreReplies:string[];
  memories:string[];
  composer?: string;
  waybill?: boolean;
  context?: string;
  retelling?: string;
  shop?: { title: string; goods: string };
};
export const dialogue = (): Dialogue => ({ lines: [], notes: [], replies: [], moreReplies:[], memories:[] });

export function freightBook(s:World,page:'list'|CargoKind) {
  const talk=dialogue(),day=s.waterDay!;
  if(page==='list') {
    talk.lines.push('到货簿按担记数。挑一张货单，可以只从这担兑货。');
    for(const {kind} of deliveredCargo(day)) talk.replies.push(btn('cargo:'+kind,consignments[kind].name));
    talk.moreReplies.push(btn('cargo:back','合上到货簿'));
    return talk;
  }
  const spec=consignments[page],lot=day.shipments[page]!,balance=cargoBalance(day,page);
  talk.lines.push(spec.origin);
  const payment=spec.item==='grain'?'herb':'grain',have=s.player.bag[payment];
  const open=serviceOpen(s,river.freight);
  talk.notes.push(balance+'你带着'+have+(payment==='herb'?'株草药。':'份粮食。')+(open?'':'货台已收摊。'));
  if(lot.remaining!==undefined) talk.replies.push(btn('water:'+spec.barter+':'+page,
    waterLabels[spec.barter],true,!open || !have || lot.remaining<spec.amount));
  talk.replies.push(btn('cargo:list','翻看别的货单'),btn('cargo:back','合上到货簿'));
  return talk;
}

export function speakerSkin(person?: Place) {
  if(!person) return;
  const id=person.id.startsWith('seed/white/') ? person.id.split('/').at(-1) : undefined;
  return id && isWhitePerson(id) ? id : personSkin(person);
}
type Skin = NonNullable<ReturnType<typeof speakerSkin>>;
const portraits = new Map<Skin, string>();

export function composeReply(id: string, label: string, hint: string, limit: number, send: string, value = '') {
  return '<label for="' + id + '">' + escapeHtml(label) + '</label><div class="talk-input-row">' +
    '<input id="' + id + '" maxlength="' + limit + '" placeholder="' + escapeHtml(hint) +
    '" value="' + escapeHtml(value) + '">' + send + '</div>';
}

export function elderDialogue(talk: Dialogue, s: World, revising = false) {
  if(revising) {
    talk.lines.push('“改主意啦？那我照你现在的打算去打听。”');
    askDestination(talk);
    return;
  }
  const grain = s.player.bag.grain;
  if (s.quest.stage === 'available') {
    talk.lines.push(s.elderLead?'“回来啦。上回托我打听的事，我还记着。”':
      '“芦湾的药船两天没靠岸，梯田那边也在等新麦。你惦记哪件事，说来听听。”');
    if(!s.elderLead) talk.notes.push('婆婆脚边搁着一个空筐，想请人从东林带回三份野麦。');
  } else if (s.quest.stage === 'declined') {
    talk.lines.push(s.elderLead?'“麦子的事我另作打算。你上回问的去处，我还记着。”':'“收麦我另作打算。你想往哪儿走？”');
  } else if (s.quest.stage === 'active') {
    talk.lines.push(grain < SUPPLIES
      ? '“往镇东走，金黄的麦穗一眼就能认出来。凑齐三份再回来吧。”'
      : '“够煮一锅粥了。要是你路上缺口粮，就留给自己。陶叔也在摊上收粮。”');
    talk.notes.push('行囊中的粮食　' + grain + ' / ' + SUPPLIES);
    talk.replies.push(btn('donated', '捐出 3 份粮食', true, grain < SUPPLIES),
      btn('kept', '留作自己的口粮', false, grain < SUPPLIES));
    if (!s.elderLead) talk.lines.push('“芦湾的药船、梯田的粮仓，你想先打听哪边？”');
  } else {
    talk.notes.push(outcomeText[s.quest.outcome]);
    if (!s.elderLead)
      talk.lines.push('“说起上回的野麦，梯田的粮仓还想再收一些。芦湾的药船也一直没靠岸。你想去看看哪一边？”');
    else if (!talk.lines.length) talk.lines.push('“回来啦。路上还顺利吗？”');
  }
  if (!s.elderLead) askDestination(talk);
  else talk.replies.push(btn('reconsider', '婆婆，我改主意了'));
  if (s.quest.stage === 'available') talk.replies.push(btn('accept', '先替你收麦'), btn('decline-supplies','这趟不帮忙收麦'), btn('close', '稍后再来'));
  if (s.quest.stage === 'active') talk.moreReplies.push(btn('decline-supplies','这趟收麦我做不了了'));
  if (s.quest.stage === 'declined') talk.moreReplies.push(btn('accept','我现在可以帮你收麦'));
  if (s.quest.stage === 'complete') talk.replies.push(btn('donate', '再捐 1 份粮食', false, grain < 1), btn('close', '结束交谈'));
}
function askDestination(talk:Dialogue) {
  talk.replies.push(btn('lead-reeds',elderRoutes.reeds.label,true),btn('lead-terraces',elderRoutes.terraces.label));
  talk.composer=composeReply('elder-intent','我有自己的打算','比如，想找个药师，一起照看林地的药苗',100,btn('lead-custom','告诉婆婆'));
}

const note = (text: string) => '<p class="detail">' + escapeHtml(text) + '</p>';
const disclosure=(label:string,html:string)=>html?'<details class="talk-disclosure"><summary>'+label+'</summary><div>'+html+'</div></details>':'';
export function inlineDialogue(talk: Dialogue) {
  const primary=talk.replies.join('');
  return talk.lines.map(say).join('')+talk.notes.map(note).join('')+(primary?choices(primary):'')+(talk.composer ?? '')+
    disclosure('询问其他事情',talk.moreReplies.join(''))+disclosure('回顾往事',talk.memories.join(''));
}

export class DialoguePages {
  page=0;
  private count=1;
  private key='';
  update(talk: Dialogue) {
    const key=JSON.stringify(talk.lines);
    if(this.key!==key) this.page=0;
    this.key=key;
    this.count=Math.max(1,talk.lines.length);
  }
  move(step: number) {
    const next=this.page+step;
    if(next<0 || next>=this.count) return false;
    this.page=next;
    return true;
  }
  get last() { return this.page===this.count-1; }
  get label() { return this.count>1 ? (this.page+1)+' / '+this.count : ''; }
}

const lastMarkup = new WeakMap<HTMLElement, string>();
function fill(slot: HTMLElement, html: string) {
  if (lastMarkup.get(slot) === html) return;
  slot.innerHTML = html;
  lastMarkup.set(slot, html);
}

export function renderDialogue(body: HTMLElement, name: string, skin: Skin | undefined, talk: Dialogue, pages: DialoguePages, portrait?: string) {
  if (!body.querySelector('.talk-reading')) {

    body.innerHTML =
      '<section class="talk-reading" tabindex="0" aria-labelledby="talk-speaker">' +
      '<div class="talk-portrait"><img alt=""></div>' +
      '<div class="talk-text"><small id="talk-context" hidden></small><div class="talk-heading"><h2 id="talk-speaker">' + escapeHtml(name) + '</h2>' +
      '<button type="button" id="listen-line" data-act="listen-line" hidden>听这句</button></div>' +
      '<div id="talk-lines" aria-label="人物台词" aria-live="polite"></div><aside id="talk-notes" aria-label="剧情与任务提示"></aside></div></section>' +
      '<div id="talk-update" class="talk-update" role="status"></div>' +
      '<div id="waybill-progress" class="talk-update" role="status" hidden></div>' +
      '<div id="talk-pages" class="talk-pages"></div><div id="talk-invitation"></div>' +
      '<section class="talk-interaction" aria-label="交谈操作">' +
      '<div class="talk-controls"><div id="talk-options"></div><div id="talk-compose"></div><div id="talk-shop"></div>'+
      '<details class="talk-disclosure" hidden><summary>询问其他事情</summary><div id="talk-more"></div></details>'+
      '<details class="talk-disclosure" hidden><summary>回顾往事</summary><div id="talk-memories"></div></details></div></section>';
  }
  if (!portrait && skin) {
    portrait=portraits.get(skin);
    if(!portrait) {
      portrait=paperPicture(isWhitePerson(skin) ? whitePortrait(skin) : personArt(skin));
      portraits.set(skin,portrait);
    }
  }
  const portraitImage=body.querySelector<HTMLImageElement>('.talk-portrait img')!;
  portraitImage.parentElement!.hidden=!portrait;
  if(portrait && portraitImage.getAttribute('src')!==portrait) portraitImage.src=portrait;
  const slot = (id: string) => body.querySelector<HTMLElement>('#' + id)!;
  const focus = document.activeElement instanceof HTMLElement && body.contains(document.activeElement)
    ? document.activeElement : undefined;
  pages.update(talk);
  const context=slot('talk-context');
  context.hidden=!talk.context;
  if(context.textContent!==(talk.context ?? '')) context.textContent=talk.context ?? '';
  const speaker=slot('talk-speaker');
  if(speaker.textContent!==name) speaker.textContent=name;
  fill(slot('talk-lines'),talk.lines[pages.page] ? say(talk.lines[pages.page]) : '');
  fill(slot('talk-notes'),pages.last ? talk.notes.map(note).join('') : '');
  slot('waybill-progress').hidden=!talk.waybill;
  fill(slot('talk-pages'), pages.label ?
    btn('reading-prev','上一段',false,pages.page===0)+'<span aria-live="polite">'+pages.label+'</span>'+
    (pages.last?'':btn('reading-next','继续阅读',true)) : '');
  const controls=body.querySelector<HTMLElement>('.talk-interaction')!;
  controls.hidden=!pages.last;
  const options=slot('talk-options');
  fill(options,talk.replies.join(''));
  const suggestions=options.querySelectorAll<HTMLButtonElement>('button[data-act^="opening:interest:"]');
  options.toggleAttribute('data-itineraries',!!suggestions.length);
  for(const button of suggestions) {
    const stamp=roadStamp(button.dataset.act!.split(':')[2]);
    if(stamp && !button.style.getPropertyValue('--stamp'))button.style.setProperty('--stamp','url('+stamp+')');
  }
  options.toggleAttribute('data-paired',!suggestions.length && !talk.composer && !talk.shop && options.childElementCount>=2 &&
    [...options.children].every(option=>(option.textContent?.length??0)<=22));
  for(const [key,html] of [['talk-more',talk.moreReplies.join('')],['talk-memories',talk.memories.join('')]]) {
    const content=slot(key),details=content.parentElement as HTMLDetailsElement;
    details.hidden=!html;
    if(!html) details.open=false;
    fill(content,html);
  }
  // A changed hint must not replace the input while it has focus or contains a draft.
  const composer=slot('talk-compose');
  const input=composer.querySelector<HTMLInputElement>('input:not([data-gate])');
  if(!input || !(focus===input || input.value!==input.defaultValue)) fill(composer,talk.composer ?? '');
  fill(slot('talk-shop'), talk.shop ?
    '<h4>' + escapeHtml(talk.shop.title) + '</h4>' + talk.shop.goods : '');
  if (focus?.dataset.act && !focus.isConnected) {
    const replacement = body.querySelector<HTMLElement>('[data-act="' + CSS.escape(focus.dataset.act) + '"]:enabled');
    (replacement ?? body.querySelector<HTMLElement>('.talk-reading'))?.focus({ preventScroll: true });
  }
}
