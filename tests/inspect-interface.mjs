// Evaluate in the game browser. Deliberately skip Phaser's world and its terrain.
// The HUD, mini-map, scaled menu icons, dialog illustrations, and inlaid frames are UI.
export async function inspectInterface() {
 const ink=s=>{
   const el=document.querySelector(s);
   if(!el||!el.clientWidth)return;
   const c=getComputedStyle(el);
   return {font:parseFloat(c.fontSize),line:parseFloat(c.lineHeight),color:c.color,h:el.clientHeight,w:el.clientWidth,left:el.getBoundingClientRect().left};
 };
 const dialog=document.querySelector('dialog[open]');
 const controls=[...document.querySelectorAll('dialog[open],dialog[open] *,#game, #game *')].filter(e=>
   !e.closest('#phaser,.world-shade') && e.getClientRects().length);
 const bad=[...(dialog||document).querySelectorAll('button,.speech,.detail,#talk-speaker,#dialog-body,summary,p,.invitation-line,.invitation-place,.paper-message,[aria-live]')]
   .filter(e=>!e.matches('.atlas-pin,input')&&e.clientWidth>0&&e.scrollWidth>e.clientWidth+3)
   .map(e=>[e.id||e.parentElement?.id,e.className||e.dataset.page||e.parentElement?.className,(e.innerText||e.textContent||'').slice(0,30)]);
 const greens=new Set(), images=new Map();
 const inspect=(r,g,b)=>g>r&&g-r>(b-r)*.60;
 let pictures=0,pixels=0;
 function picture(el,id) {
   const w=el.naturalWidth||el.width,h=el.naturalHeight||el.height;
   if(!w||!h)return;
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
   const ctx=canvas.getContext('2d');
   ctx.drawImage(el,0,0);
   const p=ctx.getImageData(0,0,w,h).data;
   pixels+=w*h;pictures++;
   for(let k=0;k<p.length;k+=4) {
     if(p[k+3]>31&&inspect(p[k],p[k+1],p[k+2])){
       greens.add('pic '+id+' '+p.slice(k,k+3).join(','));
       break;
     }
   }
 }
 for(const el of controls){
   const id=el.id||el.className||el.parentElement?.className||el.tagName;
   if(el.matches('canvas,img')&&el.clientWidth&&el.clientHeight){
     if(el instanceof HTMLImageElement){
       if(!el.src)continue;
       await el.decode();
     }
     picture(el,id);
   }
   for(const pseudo of [null,'::before','::after']){
     const c=getComputedStyle(el,pseudo);
     if(pseudo&&c.content==='none')continue;
     for(const key of ['color','backgroundColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outlineColor','backgroundImage','borderImageSource','boxShadow','textShadow','accentColor','fill','stroke','scrollbarColor']){
       const val=c[key]||'';
       for(const [,r,g,b]of val.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)){
         if(inspect(+r,+g,+b)) greens.add(id+' '+key+' '+[r,g,b].join(','));
       }
       if(key==='backgroundImage'||key==='borderImageSource'){
         for(const [,url]of val.matchAll(/url\("([^"]+)"\)/g))images.set(url,id+' '+key);
       }
     }
   }
 }
 for(const [url,id]of images) {
   const img=new Image();
   img.src=url;await img.decode();
   picture(img,id);
 }
 return {green:[...greens].slice(0,10),controls:controls.length,pictures,pixels,
   body:ink('#talk-lines .speech'),note:ink('#talk-notes .detail'),speaker:ink('#talk-speaker'),
   action:ink('#talk-options button'),feedback:ink('#dialog-feedback'),dialog:ink('dialog[open]'),bad,
   prompt:ink('.field-trial [aria-live], .paper-message p, .invitation-line, .dialog-instructions'),
   key:ink('.trial-keys, .paper-message small'), appearance:dialog?.querySelector('#talk-speaker')?.innerText};
}
