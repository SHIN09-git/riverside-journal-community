import {fieldDuration} from '../contracts/field-activity';
export const stageFrame=(played:number)=>({
  complete:played>=fieldDuration,
  seconds:Math.min(61,Math.floor(played/1000)),
  phrase:Math.min(8,Math.floor(played/(fieldDuration/8))+1)
});
export const stageWords=['调弦','入夜','归轮','风过','短笛','潮声','灯下','尾奏'];
const score=[[0,2,3,2,4,2,3,1],[0,1,2,1,4,3,2,1],[2,3,4,3,0,2,1,2],[3,2,1,0,3,2,1,0],
  [1,3,4,2,1,2,4,3],[2,3,1,3,2,4,2,0],[0,2,3,1,4,3,2,1],[0,3,2,1,3,1,0,0]];
export const stagePitch=(tick:number)=>score[Math.floor(tick/32)%8][Math.floor(tick/4)%8];
export function stageStatus(played:number){return stageFrame(played).complete?'完整观演':'主动收场 · 尚未听至尾声';}
