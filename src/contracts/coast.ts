import type {TripKey} from './chapter';

// Public itinerary. Evidence, outcomes and the unpublished drafts stay off the itinerary.
export const coastGoals={
  oven:'去退潮面包房，烤一只热面包送给等船的老柯',
  reef:'去珊瑚城，查一查门后的两声回音',
  ice:'去北雪湾，替老柯弄清两声回音的用处',
  sail:'去白帆港听一场戏，看看大家怎么接拍',
  stage:'去潮汐戏台，给剧团的最后一场演出接拍',
} as const;
export type CoastStop=keyof typeof coastGoals;
export const shortTrips={
  echo:{
    start:'oven',first:'reef',last:'ice',issuer:'ke',after:'filling',
    goal:'跟老柯弄清两声回音的来历',through:'北雪湾',
    body:'珊瑚城有扇门，每晚回我两声。我明早送面包，再往北雪湾走。肯跟船帮我问问吗？',
    follow:'好，跟船到北雪湾，一起查清这两声',single:'我只去珊瑚城',later:'先让我看着火',no:'这趟我不出海'
  },
  troupe:{
    start:'ice',first:'sail',last:'stage',issuer:'leader',after:'scarf',
    goal:'跟着剧团走完两场演出',through:'潮汐戏台',
    body:'收起冰鞋，我们还要演两场。白帆港缺人教观众接拍，潮汐戏台还空着一只铃。来吗？',
    follow:'两场都去，我跟到潮汐戏台',single:'只去白帆港听一场',later:'先忙完冰场的事',no:'我不跟团了'
  }
} as const satisfies Record<TripKey,object>;
export function coastStop(goal?:string) {
  return (Object.keys(coastGoals) as CoastStop[]).find(k=>coastGoals[k]===goal);
}
export function offeredTrip(goal:string,node:string,issuer:string,words:string) {
  return (Object.keys(shortTrips) as TripKey[]).find(k=>{
    const t=shortTrips[k];
    return goal===coastGoals[t.start] && node===t.after && issuer===t.issuer && words===coastGoals[t.first];
  });
}
