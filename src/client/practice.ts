import type {Practice} from '../contracts/continuity';

// Count actual play inputs inside the instrument, including canvas/keyboard
// actions. This observation is not an entitlement or a timer on gameplay.
export class PracticeCounter {
  private start=performance.now();
  steps=0;
  assisted=false;
  finish(kind:string,automatic:boolean):Practice {
    const handsOn=this.steps>0;
    return {kind,mode:automatic&&!handsOn?'skipped':automatic||this.assisted?'assisted':handsOn?'manual':'unknown',
      handsOn,steps:this.steps,elapsedMs:Math.max(0,Math.round(performance.now()-this.start))};
  }
}
