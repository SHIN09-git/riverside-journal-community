import {z} from 'zod';

const id=z.string().min(1).max(160);
const point=z.strictObject({x:z.number().int().min(0).max(63),y:z.number().int().min(0).max(63)});
export const port=z.strictObject({id,region:id,tile:point,arrival:point,direction:z.enum(['left','right','up','down'])});
export const routePlan=z.strictObject({from:id,to:id,label:z.string().trim().min(1).max(30)});
export type Port=z.infer<typeof port>;
export type Connection={id:string; ends:[Port,Port]; bidirectional:boolean; open:boolean;
  name?:string; condition:string; sourceHash:string; mode:'walk'|'passage'|'ferry'};

export const roadView=z.strictObject({id,from:id,to:id,bidirectional:z.boolean(),open:z.boolean(),name:id,sourceHash:id});
export type RoadView=z.infer<typeof roadView>;
export function describeRoad(c:Connection):RoadView {
  return {id:c.id,from:c.ends[0].region,to:c.ends[1].region,bidirectional:c.bidirectional,open:c.open,
    name:c.name ?? (c.condition==='常年通行'?'镇路':c.condition),sourceHash:c.sourceHash};
}
export function roadDestination(road:Pick<RoadView,'from'|'to'|'bidirectional'>,from:string) {
  if(road.from===from) return road.to;
  if(road.bidirectional && road.to===from) return road.from;
}
export const isOwnRoad=(id:string)=>id==='own-a' || id==='own-b';
export const resolveRoad=(region:string,id:string)=>isOwnRoad(id)?region+(id==='own-a'?'/road-a':'/road-b'):id;
