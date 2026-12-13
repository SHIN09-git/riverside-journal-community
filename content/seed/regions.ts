import type { SceneStory } from '../../src/contracts/story.ts';
import { paintLand, type Episode, type Land, type Visitor } from '../../src/contracts/episode.ts';
import type {Connection, Port} from '../../src/contracts/connections.ts';
import type {EncounterDesign} from '../../src/contracts/encounter';
import type {CandidateEnvelope} from '../../src/contracts/candidate';
import {PatchConflict} from '../../src/contracts/world-patch';
import {appearanceFor,type AppearanceId,type Persona} from '../../src/contracts/people';
import type {PropKind} from '../../src/contracts/scenery';

export const WIDTH = 34;
export const HEIGHT = 21;
export const TILE = 16;
export const ROAD_LOOKOUT = 'seed/road/lookout';
export type SeedRegionId = 'town' | 'woods' | 'road';
export type RegionId = string;
export type Direction = 'up' | 'right' | 'down' | 'left';
export type Point = { x: number; y: number };
export type Item = 'grain' | 'herb';
export const items = {
  grain: { name: '粮食', unit: '份', buy: 4, sell: 2, heal: 1 },
  herb: { name: '草药', unit: '株', buy: 6, sell: 3, heal: 3 }
} as const;
export const dirs: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 }
};
export const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const inReach = (player:Point,place:Place) => distance(player,place)===1 || (!!(place.visitor || place.walkThrough) && same(player,place));
export const start: Point = { x: 19, y: 10 };
export const enemyStart: Point = { x: 23, y: 13 };
export const SUPPLIES = 3;

export type Prop = Point & { kind: PropKind; variant: number };
export type ObjectKind =
  | 'elder'
  | 'merchant'
  | 'ferryman'
  | 'rest'
  | 'grain'
  | 'herb'
  | 'chest'
  | 'anchor'
  | 'overlook'
  | 'speaker'
  | 'sign';
export type Place = Point & {
  propView?:'reading-desk'|'letter'|'bench'|'crank';
  fixture?:import('../../src/contracts/site-fixtures').FixtureView;
  id: string;
  kind: ObjectKind;
  name: string;
  text?: string;
  appearance?: AppearanceId;
  persona?: Persona;
  presentationProfile?:Region['presentationProfile'];
  presentationTexture?:string;
  portraitTexture?:string;
  homeRegion?:string;
  ferryService?:boolean;
  visitor?: boolean;
  walkThrough?:boolean;
  sprite?: 'sluice'|'watermark'|'timber'|'crate'|'millwheel'|'seedbed'|'high-ruts'|'tow-marks';
  occupation?: string;
  byOutcome?: Partial<Record<'donated' | 'sold' | 'kept', string>>;
};
export type Exit = Point & { to: RegionId; arrival: Point; direction: Direction; connectionId?: string };
type Path = { points: number[][]; radius: number };
export type Region = {
  id: RegionId;
  name: string;
  english: string;
  note: string;
  paths: Path[];
  props: Prop[];
  places: Place[];
  encounters?: EncounterDesign[];
  exits: Exit[];
  seed: number;
  grid?: { width: number; height: number; terrain: string[]; blocked: string[] };
  contentHash?: string;
  presentationProfile?: 'riverside-seed-1'|'whitebriar-adventure-v1';
  presentationTextures?: Readonly<Record<string,string>>;
  ferrySpawn?: Point;
  story?: SceneStory;
  causeEventIds?:string[];
  novelty?:CandidateEnvelope['novelty'];
  episode?: Episode;
  episodeOrigin?: string;
  journey?: import('../../src/contracts/chapter').JourneyMap;
  deliveryScope?: import('../../src/contracts/scene-authoring').DeliveryScope;
  earlyLead?: import('../../src/contracts/scene-authoring').EarlyLead;
  episodeSpawn?: Point;
  terrainRevision?: number;
  surfaceKey?: string;
  surfaces?: {x:number;y:number;w:number;h:number;surface:'water'|'bridge'|'sand'|'grass'}[];
  ports?: Port[];
  market?: { moduleId: string; merchantId: string };
  mechanic?: import('../../src/contracts/interaction').MechanicBinding;
  decorations?: (Point & { asset: string })[];
};
const feature = (kind: PropKind, x: number, y: number, variant = 0): Prop => ({ kind, x, y, variant });
const cluster = (kind: 'pine' | 'oak' | 'rock' | 'fence', coords: number[][]) =>
  coords.map(([x, y], i) => feature(kind, x, y, i % 4));
const trail = (radius: number, ...points: number[][]): Path => ({ radius, points });
const place = (id: string, kind: ObjectKind, name: string, x: number, y: number, text?: string): Place => ({
  id,
  kind,
  name,
  x,
  y,
  text
});

export const regions: Record<SeedRegionId, Region> = {
  town: {
    id: 'town',
    name: '河岸镇',
    english: 'RIVERSIDE TOWN',
    seed: 17,
    note: '井边可以交付补给。沿镇东的小路进林地，往北走就是北路。',
    paths: [
      trail(1.03, [-1, 11], [5, 11], [12, 11], [16, 10.6], [20, 11], [25, 10.6], [34, 11]),
      trail(0.92, [19, -1], [19, 3], [19.8, 6], [19, 9], [18, 12], [18, 15], [20, 18], [22, 21]),
      trail(0.68, [14, 6], [14.8, 8.8], [18, 10]),
      trail(0.72, [25, 6], [24, 8], [22, 10.6]),
      trail(0.62, [14, 17], [15.8, 16.6], [18, 15]),
      trail(0.73, [26.5, 15], [25, 13], [24.3, 11]),
      trail(0.54, [9, 16.5], [11, 15], [13, 12], [14, 11])
    ],
    props: [
      feature('cottage', 13, 6, 0),
      feature('lodge', 25, 6, 1),
      feature('cottage', 12, 18, 2),
      feature('stall', 27, 15),
      feature('well', 16, 9),
      feature('dock', 8, 17),
      feature('boat', 6.2, 17.6),
      feature('garden', 29, 8),
      feature('garden', 22, 17, 1),
      feature('barrel', 10, 6),
      feature('crate', 10, 7),
      feature('barrel', 28, 6),
      feature('crate', 29, 15),
      feature('barrel', 30, 15),
      feature('crate', 29, 16, 1),
      feature('barrel', 9, 18),
      ...cluster('fence', [
        [10, 3],
        [11, 3],
        [15, 3],
        [16, 3],
        [21, 3],
        [22, 3],
        [28, 3],
        [29, 3],
        [30, 3],
        [31, 3],
        [26, 9],
        [27, 9],
        [28, 9],
        [29, 9],
        [30, 9],
        [20, 18],
        [21, 18],
        [22, 18],
        [23, 18],
        [10, 19],
        [11, 19],
        [13, 19],
        [14, 19]
      ]),
      ...cluster('oak', [
        [1, 3],
        [10, 2],
        [16, 2],
        [22, 2],
        [31, 5],
        [32, 8],
        [1, 15],
        [2, 19],
        [15, 19],
        [25, 19],
        [32, 16],
        [30, 20]
      ]),
      ...cluster('pine', [
        [0, 1],
        [2, 1],
        [9, 0],
        [11, 1],
        [14, 0],
        [17, 1],
        [21, 0],
        [24, 0],
        [27, 1],
        [29, 0],
        [31, 2],
        [33, 1],
        [33, 4],
        [1, 7],
        [0, 9],
        [0, 18],
        [2, 17],
        [8, 20],
        [16, 21],
        [28, 21],
        [32, 19],
        [33, 14]
      ]),
      ...cluster('rock', [
        [1, 4],
        [9, 8],
        [21, 4],
        [24, 19],
        [30, 12],
        [2, 14]
      ])
    ],
    places: [
      place('seed/town/elder', 'elder', '桑婆婆', 18, 10),
      place('seed/town/merchant', 'merchant', '货郎陶叔', 26, 15),
      place('seed/town/ferryman', 'ferryman', '渡船人阿芦', 9, 15),
      place('seed/town/rest', 'rest', '渡口营火', 11, 14),
      place('seed/town/sign', 'sign', '镇口路牌', 30, 10, '往东是林地，过桥是西岸。北边的土路通往旧驿站。')
    ],
    exits: [
      { x: 33, y: 11, to: 'woods', arrival: { x: 1, y: 11 }, direction: 'right' },
      { x: 19, y: 0, to: 'road', arrival: { x: 18, y: 19 }, direction: 'up' }
    ]
  },
  woods: {
    id: 'woods',
    name: '林地',
    english: 'WILLOW WOODS',
    seed: 41,
    encounters:[{id:'seed/woods/moss',name:'苔团',behavior:'pursue',loot:'herb',...enemyStart}],
    note: '野麦长在林间空地。溪边有草药，东边的旧营地留着一只木箱。',
    paths: [
      trail(0.91, [-1, 11], [4, 11], [8, 10], [13, 11.3], [18, 10], [22, 11], [25, 13], [28, 14]),
      trail(0.61, [7, 10], [9, 7], [13, 6], [15, 5]),
      trail(0.52, [13, 11], [12, 14], [8, 16]),
      trail(0.65, [18, 10], [19, 7], [23, 6]),
      trail(0.6, [23, 12], [23, 16], [20, 18])
    ],
    props: [
      ...cluster('pine', [
        [0, 1],
        [2, 2],
        [4, 0],
        [6, 3],
        [7, 1],
        [10, 2],
        [12, 1],
        [14, 3],
        [16, 1],
        [19, 2],
        [21, 1],
        [23, 3],
        [25, 1],
        [28, 1],
        [31, 2],
        [33, 0],
        [1, 5],
        [3, 4],
        [5, 6],
        [7, 4],
        [10, 4],
        [16, 4],
        [32, 4],
        [1, 8],
        [3, 8],
        [20, 4],
        [23, 4],
        [24, 8],
        [32, 10],
        [30, 9],
        [1, 15],
        [2, 18],
        [4, 16],
        [5, 14],
        [7, 20],
        [9, 19],
        [12, 20],
        [14, 16],
        [15, 19],
        [17, 17],
        [19, 20],
        [22, 20],
        [25, 19],
        [27, 20],
        [29, 18],
        [31, 19],
        [33, 16],
        [32, 13]
      ]),
      ...cluster('oak', [
        [1, 3],
        [5, 3],
        [11, 3],
        [18, 3],
        [22, 3],
        [32, 7],
        [2, 6],
        [5, 8],
        [15, 8],
        [21, 8],
        [30, 11],
        [3, 13],
        [2, 20],
        [6, 18],
        [10, 18],
        [13, 18],
        [18, 18],
        [26, 17],
        [31, 17],
        [33, 20]
      ]),
      ...cluster('rock', [
        [4, 9],
        [10, 7],
        [16, 5],
        [23, 7],
        [26, 8],
        [30, 10],
        [18, 14],
        [9, 17],
        [24, 16],
        [29, 15]
      ]),
      feature('log', 6, 14),
      feature('log', 21, 5),
      feature('log', 27, 16),
      feature('crate', 27, 13, 1)
    ],
    places: [
      place('seed/woods/wheat-west', 'grain', '野麦', 6, 10),
      place('seed/woods/wheat-clearing', 'grain', '野麦', 10, 9),
      place('seed/woods/wheat-hill', 'grain', '野麦', 13, 7),
      place('seed/woods/wheat-east', 'grain', '野麦', 17, 10),
      place('seed/woods/wheat-bank', 'grain', '野麦', 21, 7),
      place('seed/woods/herb-south', 'herb', '青叶草', 10, 15),
      place('seed/woods/herb-pond', 'herb', '青叶草', 24, 6),
      place('seed/woods/chest', 'chest', '旧营地木箱', 26, 14),
      place(
        'seed/woods/sign',
        'sign',
        '林地木牌',
        3,
        10,
        '往西回镇。金色的是野麦，每丛可收一份。休息一夜，林地又会长出新芽。'
      )
    ],
    exits: [{ x: 0, y: 11, to: 'town', arrival: { x: 32, y: 11 }, direction: 'left' }]
  },
  road: {
    id: 'road',
    name: '北路',
    english: 'THE NORTH ROAD',
    seed: 83,
    encounters:[{id:'seed/road/reed-crab',name:'芦壳蟹',behavior:'mark',loot:'grain',x:26,y:10}],
    note: '向北可到旧驿门，东侧的石台可以眺望河谷。沿原路南下便能回镇。',
    paths: [
      trail(1.1, [18, 21], [18, 17], [14, 15], [13, 12], [16, 10], [19, 8], [20, 6], [17, 4], [15, 2]),
      trail(0.65, [18, 8], [23, 9], [26, 7], [28, 6]),
      trail(0.55, [14, 14], [10, 13], [8, 11])
    ],
    props: [
      feature('ruin', 15, 2),
      feature('ruin', 28, 6, 1),
      feature('log', 11, 12),
      ...cluster('fence', [
        [19, 18],
        [20, 18],
        [21, 18],
        [22, 18],
        [14, 9],
        [15, 9],
        [22, 7],
        [23, 7],
        [25, 7]
      ]),
      ...cluster('pine', [
        [1, 1],
        [3, 2],
        [7, 1],
        [9, 3],
        [11, 1],
        [19, 1],
        [21, 2],
        [24, 1],
        [27, 2],
        [30, 1],
        [32, 3],
        [2, 6],
        [9, 6],
        [13, 5],
        [23, 4],
        [31, 6],
        [1, 9],
        [11, 9],
        [23, 11],
        [27, 10],
        [32, 9],
        [2, 14],
        [9, 15],
        [25, 14],
        [29, 13],
        [32, 15],
        [1, 18],
        [10, 18],
        [12, 20],
        [21, 20],
        [24, 18],
        [27, 20],
        [31, 19]
      ]),
      ...cluster('oak', [
        [2, 4],
        [11, 4],
        [24, 3],
        [30, 4],
        [10, 11],
        [26, 12],
        [30, 16],
        [11, 17],
        [23, 17],
        [32, 20]
      ]),
      ...cluster('rock', [
        [10, 5],
        [12, 7],
        [16, 5],
        [21, 5],
        [25, 6],
        [27, 7],
        [29, 7],
        [11, 13],
        [16, 16],
        [22, 15],
        [27, 16],
        [30, 18]
      ])
    ],
    places: [
      place(
        'seed/north-road/exit',
        'anchor',
        '旧驿门',
        15,
        2,
        '山风吹动门上的旧铃。门后通往北方集市，驿门眼下还上着锁。'
      ),
      place(
        ROAD_LOOKOUT,
        'overlook',
        '河谷望台',
        28,
        6,
        '河流在山脚转了一个弯。南边的屋顶正冒着炊烟，通往集市的车辙伸进北方的雾里。'
      ),
      place(
        'seed/road/sign',
        'sign',
        '驿道路标',
        17,
        17,
        '向南回河岸镇，往北是旧驿门。去东边望台可沿北坡走。低处的芦壳蟹会先刨出一道泥印，泥团随即落在印上。'
      )
    ],
    exits: [{ x: 18, y: 20, to: 'town', arrival: { x: 19, y: 1 }, direction: 'down' }]
  }
};

export function geometry(region: Region, x: number, y: number): 'water' | 'bridge' | 'sand' | 'grass' {
  const override=region.surfaces?.find(p=>x>=p.x-.5 && x<p.x+p.w-.5 && y>=p.y-.5 && y<p.y+p.h-.5);
  if (override) return override.surface;
  if (region.grid) {
    const tile = region.grid.terrain[Math.floor(y + 0.5)]?.[Math.floor(x + 0.5)];
    return tile === 'w' ? 'water' : tile === 's' ? 'sand' : 'grass';
  }
  if (region.id === 'town') {
    const center = 4.4 + 2.25 * Math.sin((y - 3) * 0.162);
    const width = 2.28 + 0.32 * Math.cos(y * 0.3);
    const d = Math.abs(x - center) - width;
    if (Math.abs(y - 11) <= 0.8 && x > 2.65 && x < 10.35) return 'bridge';
    if (d < 0) return 'water';
    if (d < 0.36) return 'sand';
  }
  if (region.id === 'woods') {
    const d = ((x - 28.6) / 3.9) ** 2 + ((y - 5.85) / 2.75) ** 2 + 0.13 * Math.sin(x * 1.65 + y * 0.7);
    if (d < 1) return 'water';
    if (d < 1.22) return 'sand';
  }
  if (region.id === 'road') {
    const d = Math.abs(x - (4 + 1.45 * Math.sin(y * 0.35))) - 1.85;
    if (d < 0) return 'water';
    if (d < 0.38) return 'sand';
  }
  return 'grass';
}

export function trailDistance(region: Region, x: number, y: number): number {
  let nearest = 100;
  for (const { points, radius } of region.paths) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1],
        [bx, by] = points[i];
      const dx = bx - ax,
        dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, y - ay - t * dy) - radius);
    }
  }
  return nearest;
}

export function blocks(p: Prop, tile: Point): boolean {
  const dx = tile.x - p.x,
    dy = tile.y - p.y;
  switch (p.kind) {
    case 'entry-grove':
      return dy === 0 && (dx === 0 || dx === -2);
    case 'lodge':
    case 'cottage':
      return Math.abs(dx) <= 2 && dy >= -2 && dy <= 0;
    case 'stall':
      return (Math.abs(dx) <= 1 && dy === -1) || (dx === 0 && dy === 0);
    case 'garden':
      return Math.abs(dx) <= 1 && dy === 0;
    case 'ruin':
      return dy === 0 && Math.abs(dx) === 1;
    case 'dock':
    case 'boat':
    case 'verge':
      return false;
    default:
      return dx === 0 && dy === 0;
  }
}
export const NORTH_GATE = 'seed/north-road/exit';
export const FERRY_DOCK = 'seed/town/ferryman';
export const ferryReturn = { x: 10, y: 15 };
export const roadReturn = { x: 15, y: 3 };
const ground = new WeakMap<Region, boolean[]>();
const availablePorts = new WeakMap<RegionCatalog,Port[]>();

export function passagePort(id:string,region:string,tile:Point,arrival:Point,direction:Direction): Port {
  return {id,region,tile:{x:tile.x,y:tile.y},arrival:{x:arrival.x,y:arrival.y},direction};
}
function originalLinks(all:Readonly<Record<string,Region>>) {
  const edges:Record<string,Connection>={};
  for (const to of ['woods','road']) {
    const a=all.town?.exits.find(e=>e.to===to), b=all[to]?.exits.find(e=>e.to==='town');
    if (!a || !b) continue;
    const id='seed/link/town-'+to;
    edges[id]={id,mode:'walk',sourceHash:'seed',condition:'常年通行',bidirectional:true,open:true,
      ends:[passagePort(id+'/town','town',a,b.arrival,a.direction),passagePort(id+'/'+to,to,b,a.arrival,b.direction)]};
  }
  return edges;
}
export class RegionCatalog {
  constructor(readonly all: Readonly<Record<string, Region>> = regions,
    readonly connections:Readonly<Record<string,Connection>>=originalLinks(all)) {}
  freePorts():Port[] {
    const cached=availablePorts.get(this);
    if(cached) return cached;
    const occupied=new Set(Object.values(this.connections).flatMap(e=>e.ends.map(p=>p.id)));
    const ports=Object.values(this.all).flatMap(r=>(r.ports ?? []).filter(p=>!occupied.has(p.id) &&
      this.walkable(r.id,p.arrival) && this.walkable(r.id,p.tile) && !r.exits.some(e=>same(e,p.tile)) &&
      (!r.episodeSpawn || this.route(r.id,r.episodeSpawn,q=>same(q,p.arrival)))));
    availablePorts.set(this,ports);
    return ports;
  }
  private borderPort(region:Region,spawn:Point,direction:Direction):Port|undefined {
    const {width,height}=region.grid!;
    const horizontal=direction==='left' || direction==='right', length=horizontal?height:width, d=dirs[direction];
    const middle=Math.floor(length/2);
    const offsets=Array.from({length:length-2},(_,i)=>i+1).sort((a,b)=>Math.abs(a-middle)-Math.abs(b-middle));
    for(const v of offsets) {
      const tile=horizontal?{x:direction==='left'?0:width-1,y:v}:{x:v,y:direction==='up'?0:height-1};
      const arrival={x:tile.x-d.x,y:tile.y-d.y};
      if(!region.exits.some(e=>same(e,tile)) && this.walkable(region.id,tile) && this.walkable(region.id,arrival) &&
         this.route(region.id,spawn,p=>same(p,arrival))) return passagePort(region.id+'/port-'+direction,region.id,tile,arrival,direction);
    }
  }
  episodeSidePorts(region:Region,spawn:Point):Port[] {
    return (['up','left','right'] as const).flatMap(dir=>this.borderPort(region,spawn,dir) ?? []);
  }
  setConnection(id:string,open:boolean):RegionCatalog {
    const previous=this.connections[id];
    if(!previous) throw Error('找不到这条已登记的通路。');
    return previous.open===open?this:this.withConnection({...previous,open});
  }
  openEpisodeRoutes(regionId:string) {
    let catalog:RegionCatalog=this;
    for (const suffix of ['/passage','/road-a','/road-b']) {
      const id=regionId+suffix;
      if(catalog.connections[id]) catalog=catalog.setConnection(id,true);
    }
    return catalog;
  }
  withConnection(edge:Connection, installExits=true):RegionCatalog {
    const old=this.connections[edge.id];
    if (old?.sourceHash && old.sourceHash!==edge.sourceHash) throw Error('通路已经由另一个地点接入。');
    const all={...this.all};
    for(let i=0;i<2;i++) {
      const p=edge.ends[i],other=edge.ends[1-i],r=this.get(p.region);
      if (!this.walkable(p.region,p.arrival)) throw Error('通路端点没有可站立的落脚点。');
      if (!installExits || edge.mode!=='walk') continue;
      const exits=r.exits.filter(e=>e.connectionId!==edge.id);
      if (edge.open && (i===0 || edge.bidirectional)) {
        if (exits.some(e=>same(e,p.tile)) || !this.walkable(p.region,p.tile) || !this.route(p.region,p.arrival,q=>same(q,p.tile)))
          throw Error('通路入口已被占用或无法走到。');
        exits.push({...p.tile,to:other.region,arrival:other.arrival,direction:p.direction,connectionId:edge.id});
      }
      all[p.region]={...r,exits};
    }
    return new RegionCatalog(all,{...this.connections,[edge.id]:edge});
  }
  get(id: RegionId): Region {
    if (!Object.hasOwn(this.all, id)) throw Error('找不到区域 ' + id);
    return this.all[id];
  }
  walkedRoad(from:string,exit:Exit) {
    if(exit.connectionId) return this.connections[exit.connectionId];
    // The original town roads and old gate saves have exits without a connection ID.
    return Object.values(this.connections).find(c=>c.mode==='walk' && c.open && c.ends.some((end,i)=>
      end.region===from && same(end.tile,exit) && c.ends[1-i].region===exit.to && (i===0 || c.bidirectional)));
  }
  attach(region: Region, spawn: Point, savedPort?: Port): RegionCatalog {
    if (Object.hasOwn(this.all, region.id)) throw Error('区域已经接入。');
    if (region.episode) {
      const anchor = this.locate(region.episode.anchor);
      if (!anchor) throw Error('找不到这段经历的入口。');
      const oldRegion=savedPort?.region ?? anchor.region.id;
      if(savedPort && (savedPort.id!==anchor.place.id || !region.episode.site || region.episode.route ||
          distance(savedPort.tile,savedPort.arrival)!==1 || !this.walkable(oldRegion,savedPort.arrival)))
        throw Error('存档中的原路返回点无法使用。');
      const arrival = savedPort?.arrival ?? Object.values(dirs).map(d => ({ x: anchor.place.x + d.x, y: anchor.place.y + d.y }))
        .find(p => this.walkable(anchor.region.id, p) && !anchor.region.exits.some(e => same(e, p)));
      if (!arrival) throw Error('现场入口附近没有返回的落脚点。');
      const plan=region.episode.route, site=region.episode.site;
      let linked = { ...region, episodeSpawn: spawn, exits: region.exits.map(e => ({ ...e, to: oldRegion, arrival })) };
      let catalog=new RegionCatalog({ ...this.all, [region.id]: linked },this.connections);
      const sides=site ? catalog.episodeSidePorts(linked,spawn) : [];
      if (plan) {
        const free=this.freePorts(),from=free.find(p=>p.id===plan.from),to=free.find(p=>p.id===plan.to);
        if(!from || !to || from.region===to.region) throw Error('新路的两端需要在两个已有地区，各有一个可用路口。');
        const add=(c:RegionCatalog,suffix:string,a:Port,b:Port)=>c.withConnection({id:region.id+suffix,name:plan.label,
          ends:[a,b],bidirectional:true,open:site?.open ?? false,condition:plan.label,sourceHash:region.contentHash!,mode:'walk'});
        if(!site) return add(catalog,'/road-a',from,to);
        const other=sides.shift();
        if(!other) throw Error('新地点需要可从出生点走到的第二处边缘出口。');
        const first=passagePort(region.id+'/port-entry',region.id,region.exits[0],spawn,region.exits[0].direction);
        linked={...linked,ports:sides,exits:[]};
        catalog=new RegionCatalog({...this.all,[region.id]:linked},this.connections);
        return add(add(catalog,'/road-a',from,first),'/road-b',to,other);
      }
      if (!region.episode.site) return catalog;
      linked={...linked,ports:sides};
      catalog=new RegionCatalog({...this.all,[region.id]:linked},this.connections);
      const id=region.id+'/passage';
      return catalog.withConnection({id,mode:'passage',sourceHash:region.contentHash!,open:region.episode.site.open,
        bidirectional:true,condition:'现场入口',ends:[savedPort ?? passagePort(anchor.place.id,oldRegion,anchor.place,arrival,'up'),
          passagePort(id,region.id,linked.exits[0],spawn,'down')]},false);
    }
    if (region.ferrySpawn) {
      const catalog=new RegionCatalog({ ...this.all, [region.id]: region },this.connections);
      const id=region.id+'/ferry';
      return catalog.withConnection({id,mode:'ferry',sourceHash:region.contentHash!,open:true,bidirectional:true,condition:'渡船往返',
        ends:[passagePort(FERRY_DOCK,'town',this.locate(FERRY_DOCK)!.place,ferryReturn,'down'),
          passagePort(id,region.id,region.exits[0],spawn,'down')]},false);
    }
    const road = this.get('road'),
      gate = road.places.find((p) => p.id === NORTH_GATE)!;
    if (road.exits.some((e) => same(e, gate))) throw Error('旧驿门已有接入区域。');
    const opened: Region = {
      ...road,
      props: road.props.map((p) => (p.kind === 'ruin' && same(p, gate) ? { ...p, variant: 2 } : p)),
      exits: [...road.exits, { x: gate.x, y: gate.y, to: region.id, arrival: spawn, direction: 'up' }]
    };
    const catalog=new RegionCatalog({ ...this.all, road: opened, [region.id]: region },this.connections),id=region.id+'/gate';
    return catalog.withConnection({id,mode:'walk',sourceHash:region.contentHash!,open:true,bidirectional:true,condition:'旧驿门',
      ends:[passagePort(NORTH_GATE,'road',gate,roadReturn,'up'),passagePort(id,region.id,region.exits[0],spawn,'down')]},false);
  }
  locate(id: string) {
    for (const region of Object.values(this.all)) {
      const place = region.places.find(p => p.id === id);
      if (place) return { region, place };
    }
  }
  changeLand(id: string, patch: Land): RegionCatalog {
    const r = this.get(id);
    if (!r.grid) throw Error('地形变化需要一张已接入的地图。');
    if (!Number.isInteger(patch.x) || !Number.isInteger(patch.y) || !Number.isInteger(patch.w) || !Number.isInteger(patch.h) ||
      patch.x<0 || patch.y<0 || patch.w<1 || patch.h<1 || patch.x+patch.w>r.grid.width || patch.y+patch.h>r.grid.height)
      throw Error('地形变更超出本区域。');
    const terrain = r.grid.terrain.slice();
    paintLand(terrain, patch);
    const next=new RegionCatalog({ ...this.all, [id]: { ...r, grid: { ...r.grid, terrain }, terrainRevision: (r.terrainRevision ?? 0) + 1 } },this.connections);
    if (patch.tile==='w' && r.episodeSpawn) {
      const spawn=r.episodeSpawn;
      const reserved=Object.values(this.connections).flatMap(c=>c.ends.filter(p=>p.region===id && c.mode==='walk').flatMap(p=>[p.tile,p.arrival]));
      if (!next.walkable(id,spawn) || [...r.exits,...reserved].some(p=>!next.walkable(id,p) || !next.route(id,spawn,q=>same(q,p))))
        throw new PatchConflict('涨水会截断已接入地区的退路。');
    }
    return next;
  }
  introduce(id: string, visitor: Visitor, recorded?: Point & {region?:string},
    appearance?:Pick<Place,'presentationProfile'|'presentationTexture'|'portraitTexture'>,
    occupied?:{region:string;tiles:readonly Point[]}): RegionCatalog {
    const at = this.locate(visitor.near);
    if (!at || this.locate(id)) throw Error('来访者的身份或落脚点不符。');
    const {place}=at,region=recorded?.region?this.get(recorded.region):at.region;
    const width = region.grid?.width ?? WIDTH, height = region.grid?.height ?? HEIGHT;
    const tiles = Array.from({length: width * height}, (_,i) => ({x:i % width, y:Math.floor(i / width)}))
      .filter(p => this.walkable(region.id,p) && !region.places.some(o => same(p,o)) && !region.exits.some(e => same(p,e)));
    // A walkable tile beside the host might itself be an isolated island.
    // Reach it from the entrance, never by a zero-length walk to the host.
    const entry=region.episodeSpawn ?? region.ferrySpawn ??
      (occupied?.region===region.id && !recorded?occupied.tiles[0]:undefined);
    const reachable=(p:Point)=>entry?!!this.route(region.id,entry,q=>same(q,p)):
      !!this.route(region.id,p,q=>distance(q,place)===1);
    const busy=occupied?.region===region.id?new Set(occupied.tiles.map(t=>t.x+t.y*width)):undefined;
    const rank=(p:Point)=>distance(p,place)+(busy?.has(p.x+p.y*width)?width+height:0);
    const saved=recorded && tiles.find(p=>same(p,recorded));
    if(recorded && !saved) throw new PatchConflict('来访者的落脚点与地图不符。');
    const pos=saved && (!entry || reachable(saved)) ? saved :
      tiles.sort((a,b)=>rank(a)-rank(b)).find(reachable);
    if (!pos) throw new PatchConflict('来访者无法抵达现场。');
    const legacy={resident:'elder',traveller:'merchant',worker:'ferryman'} as const;
    const guest:Place={...pos,...appearance,id,kind:'speaker',appearance:visitor.persona?.appearanceId ?? (Object.hasOwn(visitor,'persona')?appearanceFor(id):legacy[visitor.role]),persona:visitor.persona ?? undefined,
      homeRegion:region.id,occupation:{resident:'河谷居民',traveller:'行旅人',worker:'河谷工人'}[visitor.role],visitor:true,name:visitor.name,text:visitor.text};
    return new RegionCatalog({ ...this.all, [region.id]: { ...region, places:[...region.places,guest] } },this.connections);
  }
  walkable(id: RegionId, p: Point): boolean {
    const region = this.get(id),
      width = region.grid?.width ?? WIDTH,
      height = region.grid?.height ?? HEIGHT;
    if (
      !Number.isInteger(p.x) ||
      !Number.isInteger(p.y) ||
      p.x < 0 ||
      p.y < 0 ||
      p.x >= width ||
      p.y >= height
    )
      return false;
    let cells = ground.get(region);
    if (!cells) {
      cells = Array.from({ length: width * height }, (_, i) => {
        const tile = { x: i % width, y: Math.floor(i / width) };
        return (
          geometry(region, tile.x, tile.y) !== 'water' &&
          region.grid?.blocked[tile.y]?.[tile.x] !== '1' &&
          !region.props.some((prop) => blocks(prop, tile)) &&
          !region.places.some(
            (place) =>
              same(place, tile) && !place.visitor && !place.walkThrough && !(place.id === NORTH_GATE && region.exits.some((exit) => same(exit, tile)))
          )
        );
      });
      ground.set(region, cells);
    }
    return cells[p.y * width + p.x];
  }
  route(id: RegionId, from: Point, goal: (p: Point) => boolean, avoid?: Point | Point[]) {
    return findRoute(this, id, from, goal, avoid);
  }
}
export const seedCatalog = new RegionCatalog();
export const walkable = (id: RegionId, p: Point) => seedCatalog.walkable(id, p);
export const route = (id: RegionId, from: Point, goal: (p: Point) => boolean, avoid?: Point | Point[]) =>
  seedCatalog.route(id, from, goal, avoid);

/** Shortest walk to any matching tile, including stopping beside an interaction. */
function findRoute(
  catalog: RegionCatalog,
  region: RegionId,
  from: Point,
  goal: (p: Point) => boolean,
  avoid?: Point | Point[]
): Point[] | null {
  const width = catalog.get(region).grid?.width ?? WIDTH;
  const obstacles = new Set((Array.isArray(avoid) ? avoid : avoid ? [avoid] : []).map(p=>p.y*width+p.x));
  const queue: Point[] = [from];
  const back = new Map<number, number>([[from.y * width + from.x, -1]]);
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i],
      index = p.y * width + p.x;
    if (goal(p)) {
      const steps: Point[] = [];
      for (let at = index; back.get(at)! >= 0; at = back.get(at)!)
        steps.push({ x: at % width, y: Math.floor(at / width) });
      return steps.reverse();
    }
    if (i > 0 && catalog.get(region).exits.some((exit) => same(exit, p))) continue;
    for (const d of Object.values(dirs)) {
      const q = { x: p.x + d.x, y: p.y + d.y },
        key = q.y * width + q.x;
      if (back.has(key) || obstacles.has(key) || !catalog.walkable(region, q)) continue;
      back.set(key, index);
      queue.push(q);
    }
  }
  return null;
}
