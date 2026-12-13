// Field sketches are cosmetic observations. Species names and art come from
// the game even when the surrounding site was written by a visiting author.
export const waters=['river','tarn','mill','tide','cave','grove','oasis'] as const;
export type Water=typeof waters[number];
export const fishNames=['paper','poppy','crescent','plum','honey','scoop','torch','sail','opal','eel','fern','owl','mirror','swallow'] as const;
export type Fish=typeof fishNames[number];
export const habitats:Record<Water,{pair:[Fish,Fish];place:string;hint:string}>={
  river:{pair:['paper','poppy'],place:'浅河',hint:'木桥上游的水很清。'},
  tarn:{pair:['crescent','plum'],place:'月湖',hint:'有羊铃声的湖湾。'},
  mill:{pair:['honey','scoop'],place:'磨渠',hint:'找一处水磨下游的缓流。'},
  tide:{pair:['torch','sail'],place:'潮港',hint:'灯船下、木码头边。'},
  cave:{pair:['opal','eel'],place:'矿泉',hint:'留意矿坑里泛光的水池。'},
  oasis:{pair:['mirror','swallow'],place:'绿洲',hint:'沙海里没干的那眼泉。'},
  grove:{pair:['fern','owl'],place:'林潭',hint:'林间有水的地方。'}
};
export const fish:Record<Fish,readonly [name:string,detail:string]>={
  paper:['帆纸鲦','一转身，银白的肚皮就亮了。有人说那是从信里掉下来的月光。'],
  poppy:['红豆花鳉','我试着数清背上的红点。它也在数我，来来回回看了我三趟。'],
  crescent:['抱月银梭','尾巴弯得像新月。追着它游的那颗小月亮，原来是我的纽扣。'],
  plum:['梅影扇','小栗说它能听懂羊铃。铃响时，湖底的梅花就一朵一朵地开了。'],
  honey:['蜜皮鲤','鳞片镶着一小圈金边。每逢磨坊开工，它就在水面等一口面粉。'],
  scoop:['木勺鱼','木勺掉进水里，我一伸手，捞起来的却是条翘嘴鱼。'],
  torch:['引灯鲷','夜船的灯移到哪儿，水底这盏灯也跟到哪儿。'],
  sail:['青帆鳞','背上像张青色的小帆。它逆着潮水走，一点也不等风。'],
  opal:['碎星鳟','矿工收工了，石壁上的光点还在挪。把灯熄了，才看清它们的尾巴。'],
  eel:['紫烟鳗','它把身子弯成了问号。我没有答案，陪它坐了一会儿。'],
  fern:['蕨叶鳑鲏','落叶往下游漂，有一片却游回了树下。'],
  mirror:['日镜鲤','商队在泉边扎营，大家忙着点灯。它晃了晃鳞片，给每家帐篷都分了一点太阳。'],
  swallow:['砂燕鳉','尾巴一剪，水里那座沙丘就慢慢分开了。等我画完，它又把山合了起来。'],
  owl:['猫头鹰鲈','眼圈大得出奇。我们隔着水瞪了半天，还是我先眨的眼。']
};

// The frame moves on a 256-pixel bank. Missing a pass never destroys a
// finished pencil stroke. The player can slow the fish at any time.
export class Sketch {
  cursor=127;
  x=58;
  stroke=0;
  ink=0;
  engaged=false;
  elapsed=0;
  private time=0;
  private break=0;
  readonly quick:boolean;
  constructor(readonly species:Fish) { this.quick=fishNames.indexOf(species)%2===1; }
  get done(){return this.stroke===3;}
  get waiting(){return this.break>0;}
  get radius(){return this.quick?15:19;}
  get focused(){return !this.waiting && Math.abs(this.cursor-this.x)<=this.radius;}
  get facing(){return Math.cos(this.time-.95)>0?1:-1;}
  move(x:number) {
    if(!Number.isFinite(x))return;
    this.engaged=true;
    this.cursor=Math.min(233,Math.max(22,x));
  }
  tick(seconds:number,steer:number,slow:boolean) {
    if(this.done)return;
    const dt=Math.min(Math.max(0,seconds),.08);
    this.elapsed+=dt;
    if(steer)this.move(this.cursor+dt*steer*(slow?78:142));
    const v=(this.quick?1.08:.80)+(this.stroke*.09);
    this.time+=dt*v*(slow?.45:1)*(this.waiting?2.2:1);
    this.x=127+Math.round(Math.sin(this.time-.95)*84);
    if(this.break>0){this.break-=dt;return;}
    if(!this.engaged || !this.focused){this.ink=Math.max(0,this.ink-dt*.32);return;}
    this.ink+=dt*(this.quick?.64:.82);
    if(this.ink>=1) {
      this.stroke++;this.ink=0;this.engaged=false;
      this.break=this.done?0:.91;
    }
  }
}
