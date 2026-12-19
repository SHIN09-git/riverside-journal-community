import type {RegionCatalog} from '../../content/seed/regions';
import {shortTrips} from '../contracts/coast';
import {chapterInvitation,currentChapter,openOffer,seenInvitations,type Invitation} from '../world/chapters';
import type {World,WorldStore} from '../world/store';
import {escapeHtml as esc} from './text';

export function hasOrder(s:World) {
  return s.upcomingPlan?.parentChapterRoot===currentChapter(s)?.rootEventId &&
    !!s.upcomingPlan && ['binding','queued'].includes(s.upcomingPlan.status);
}
function card(i:Invitation,book:boolean,ended:boolean,local:boolean,follow:boolean) {
  const {lead,link,spot,speaker}=i;
  const trip=i.trip && shortTrips[i.trip];
  const name=speaker.place.name,who=speaker.region.episode?.field&&speaker.place.id.endsWith('/desk')
    ?name+'旁的路条':local&&!book?name:name+'留下的路条';
  const act=(key:string,title:string)=>'<button class="action" data-act="offer-'+key+':'+esc(link.triggerEventId)+'">'+esc(title)+'</button>';
  const first=trip?.single??(ended?'从这里出发':'好，下一站去这里');
  return '<section class="invitation" aria-label="途中邀约" data-offer="'+esc(link.triggerEventId)+'">'+
    '<p class="invitation-line"><b>'+esc(who)+'</b>'+esc(trip?.body??lead.words)+'</p>'+
    '<div class="invitation-place">出发处　'+esc(spot.region.name)+' · '+esc(spot.place.name)+'</div>'+
    '<div class="invitation-answers">'+(trip&&follow?act('follow',trip.follow):'')+act('now',first)+
    (book?'':act('later',trip?.later??'先忙眼前的事'))+act('refused',trip?.no??'谢绝这次邀请')+'</div></section>';
}
export function bookOffers(s:World,c:RegionCatalog,follow=true) {
  if(hasOrder(s))return '';
  const offers=seenInvitations(s,c);
  const here=chapterInvitation(s,c);
  if(openOffer(here) && !here.record)offers.push(here);
  return offers.map(i=>card(i,true,!!currentChapter(s)?.result,false,follow && s.shortTrip?.state!=='active')).join('');
}
export class InvitationView {
  private observer?:IntersectionObserver;
  private presenting?:string;
  constructor(private world:WorldStore) {}
  inline(slot:HTMLElement,ready:boolean,issuer?:string,outcome?:string) {
    const {state:s,catalog:c}=this.world;
    const invite=ready && !hasOrder(s) ? chapterInvitation(s,c):undefined;
    if(openOffer(invite) && !currentChapter(s)?.result && (!invite.record||this.presenting===invite.link.triggerEventId)) {
      const {triggerEventId,issuerId}=invite.link;
      const live=issuer===issuerId, carried=invite.speaker.region.id!==s.player.region;
      if(outcome==='episode:outcome:'+triggerEventId || !outcome && (live||carried)) {
        if(slot.firstElementChild?.getAttribute('data-offer')!==triggerEventId)slot.innerHTML=card(invite,false,false,live,this.world.allowTrips && s.shortTrip?.state!=='active');
        this.presenting=triggerEventId;
        return;
      }
    }
    this.presenting=undefined;
    slot.replaceChildren();
  }
  disconnect() {
    this.presenting=undefined;
    this.observer?.disconnect();
  }
  observe(root:HTMLElement) {
    this.observer?.disconnect();
    const nodes=[...root.querySelectorAll<HTMLElement>('[data-offer] .invitation-line')];
    if(!nodes.length)return;
    const observer=this.observer=new IntersectionObserver(entries=>{
      for(const e of entries){
        if(!e.isIntersecting || !e.target.isConnected || !e.target.closest('dialog[open]'))continue;
        const trigger=e.target.closest<HTMLElement>('[data-offer]')!.dataset.offer!;
        if(document.hidden || !e.intersectionRect.height || getComputedStyle(e.target).visibility!=='visible')continue;
        observer.unobserve(e.target);
        if(!this.world.state.invitations?.some(i=>i.triggerEventId===trigger))
          void this.world.perform(d=>d.noteInvitation(trigger,'seen')).catch(()=>{/* Retry on the next visible render. */});
      }
    },{threshold:.15});
    for(const el of nodes)observer.observe(el);
  }
}
