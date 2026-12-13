const cols=24,rows=6,span=cols/3;
export const tablet={x:36,y:25,w:120,h:30};
type Pos={x:number;y:number};

// The same 24 × 6 stain is used for the input, drawing and accessible keys.
// A diagonal swipe must work even if the browser coalesces pointer events.
export class Rubbing {
  private wiped=new Uint8Array(rows*cols);
  private counts=[0,0,0];
  tool?:Pos;
  private last?:Pos;
  get progress(){return this.counts.reduce((n,c)=>n+Math.min(c,36),0);}
  get done(){return this.progress===108;}
  finished(i:number){return this.counts[i]>=36;}
  covered(x:number,y:number){
    const u=Math.floor((x-tablet.x)/5),v=Math.floor((y-tablet.y)/5);
    return !this.done&&u>=0&&u<cols&&v>=0&&v<rows&&!this.finished(Math.floor(u/span))&&!this.wiped[v*cols+u];
  }
  private wipe(u:number,v:number){
    const id=v*cols+u;
    if(!this.wiped[id]){this.wiped[id]=1;this.counts[Math.floor(u/span)]++;}
  }
  section(i:number){
    if(!Number.isInteger(i)||i<0||i>2||this.done)return false;
    const before=this.progress;
    for(let u=i*span;u<(i+1)*span;u++)for(let v=0;v<rows;v++)this.wipe(u,v);
    this.tool={x:tablet.x+20+i*40,y:tablet.y+15};
    this.lift();
    return this.progress>before;
  }
  lift(){this.last=undefined;}
  stroke(px:number,py:number){
    if(this.done||!Number.isFinite(px)||!Number.isFinite(py))return false;
    const x=Math.max(0,Math.min(191,px)),y=Math.max(0,Math.min(79,py));
    const first=this.last??{x,y},dx=x-first.x,dy=y-first.y,length=dx*dx+dy*dy;
    const before=this.progress;
    for(let u=0;u<cols;u++)for(let v=0;v<rows;v++){
      const a=tablet.x+u*5+2.5-first.x,b=tablet.y+v*5+2.5-first.y;
      const k=length?Math.max(0,Math.min(1,(a*dx+b*dy)/length)):0;
      if((a-k*dx)**2+(b-k*dy)**2<=12.5**2)this.wipe(u,v);
    }
    this.last=this.tool={x,y};
    return this.progress>before;
  }
}
