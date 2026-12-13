import {white} from '../contracts/whitebriar';
import {vale} from '../contracts/moon-vale';

// Dialogue pages can move as lessons, news and visitors arrive. Bind the recording
// to the exact reply and its owner, never to an ordinal or to an author's URL.
export const speech={
  ivy:{who:white.ivy,url:new URL('./assets/speech/ivy.ogg',import.meta.url),
    text:'要出村？我叫伊芙，替来往的人认路。你想做什么？说来听听，我帮你找第一站。'},
  route:{who:white.ivy,url:new URL('./assets/speech/route.ogg',import.meta.url),
    text:'好，路引交给我。等断旗关打开、路也准备好，你就能出发。'},
  alarm:{who:white.mara,url:new URL('./assets/speech/inn-alarm.ogg',import.meta.url),
    text:'孩子们都进屋了。柜台下有把短剑，你肯去村东马车旁，把那两副盔甲赶走吗？'},
  home:{who:white.mara,url:new URL('./assets/speech/inn-home.ogg',import.meta.url),
    text:'头回见你时，你只背了个小布包。这回倒好，连远处的曲子也带回来了。来，转转这匣子。'},
  rowan:{who:white.rowan,url:new URL('./assets/speech/rowan.ogg',import.meta.url),
    text:'肩膀抬不起来。给我包上药，我还能从梯子上墙敲钟。你也可以把药带进关，受伤时自己用。'},
  wall:{who:white.rowan,url:new URL('./assets/speech/rowan-wall.ogg',import.meta.url),
    text:'门外的路还长。想带一招走，我可以陪你练。'},
  toby:{who:white.toby,url:new URL('./assets/speech/toby.ogg',import.meta.url),
    text:'修好了！玛菈想买来当开饭铃，船长却一直往铃铛底下钻。你来选吧。'},
  lost:{who:vale.camp,url:new URL('./assets/speech/moon-lost.ogg',import.meta.url),
    text:'我喊栗米，只有山谷应我。往年我爹一敲寻羊铃，它隔着三座山都能摸回家。'},
  bells:{who:vale.camp,url:new URL('./assets/speech/moon-bells.ogg',import.meta.url),
    text:'风铃记了前两声，水铃记了后两声。你能去东边梨树下，把四声都敲给它听吗？'},
  found:{who:vale.camp,url:new URL('./assets/speech/moon-found.ogg',import.meta.url),
    text:'栗米，我找了你三天！……你看，它两只前蹄都踩在你靴子上。好吧，今晚开始，换你带它认路。'}
} as const;
export type Recording=keyof typeof speech;
const recordings=Object.keys(speech) as Recording[];
export function voiceFor(who:string|undefined,line:string|undefined) {
  return recordings.find(k=>speech[k].who===who && speech[k].text===line);
}
