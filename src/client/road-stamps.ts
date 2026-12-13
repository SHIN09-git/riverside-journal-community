import type {OpeningInterest} from '../contracts/opening-interview';
import {Pixels} from './pixels';

type Motif=OpeningInterest|'own'|'coast';
const ink={x:'#382936',b:'#714032',r:'#a54235',o:'#e27941',a:'#ffcb6d',l:'#fff1c4',
  g:'#7d2840',m:'#d9644c',s:'#ffb641',d:'#37546d',w:'#6699e8',i:'#bcd6ff',p:'#fdfcdb'};

const designs:Record<Motif,string[]>={
  coast:[
    '.....a...l......','....l...a...l...','.....l...l.a....','........xxxx....',
    '.....xxxallox...','...xxlalxlllox..','..xaalxlaxllaox.','.xalxlaxaaaoorx.',
    '.xlalxaaaaooorx.','xlaaxaaaaoorrbx.','xaaaaaaooorrbx..','xooooooorrbbx...',
    '.xrrrrrbbxxx....','..xxxxxxx.......','..ww...www...ww.','....iii...iii...'],
  adventure:[
    '......xxxx......','.....xaaalx.....','.....xoxxox.....','.....xxbbxx.....',
    '...xxoaaaaox....','..xoaallllaox...','..xobbbbbbbax...','..xrxllxlixox...',
    '..xrxloxlixox...','..xrxllxpaxox...','..xrxlaaaoxox...','..xoxrooorxox...',
    '...xbxbbbbxbx...','....xoaalaox....','.....xxxxxx.....','................'],
  investigation:[
    '.....xxxxx......','...xxalllaxx....','..xaooxxxoax....','..xodwipiwxox...',
    '.xaxwipiwwdxa...','.xoxipwwdddxa...','.xoxiwdddwdxo...',
    '.xrxwwdwwwdxo...','..xoxdwiiwxax...','..xroxxxxxaxx...',
    '...xxroaoxxax...','.....xxxxxooxx..','..........xrbax.','...........xrbx.',
    '............xx..','................'],
  music:[
    '...........xxx..','..........xaoxx.','..........xaxox.','.........xraxx..',
    '.........xlax...','........xlax....','.......xlax.....','....xxxlaox.....',
    '...xaaloox......','..xalxxaox......','.xaoxxxaox......','.xlaxxaorx......',
    '.xaaooorx.......','.xrrorrx........','..xxxxx.........','................'],
  outdoors:[
    '......xx........','.....xssx.......','....xmsmgx......','...xmsmmggx.....',
    '..xxssmggxx.....','...xmmsmgx.xx...','..xssmmggxxmsx..','.xssmmggggxsmgx.',
    '..xxmssmgxxmggx.','..xsmsmggxssmgx.','.xssmmgggxsmgggx','xmmmggggxxmgggxx',
    '.xxxxbaxx.xbxx..','.....xbx..xbx...','....xxxxxxx.....','................'],
  craft:[
    '.....xxxxx......','....xlaaiix.....','...xlaxxxiix....','..xlaox.xiwx....',
    '..xlaox.xiwx....','.xxxxxxxxxxxx...','.xoaaaaaaaallx..','.xarrrrrrroaax..',
    '.xoxddxxxxdxax..','.xoxdxiaixdxox..','.xoxddxaxddxox..','.xrxddxoxddxox..',
    '.xroxxxxxxooox..','..xbooooooobx...','...xxxxxxxxx....','................'],
  own:[
    '............xxx.','.........xxxixx.','.......xxiippwx.','......xipippwx..',
    '.....xippipwwx..','....xwiipiwxx...','....xiipiwgx....','...xipiiwgxx....',
    '...xipwwgxx.....','...xwwgxx.......','..xggxx.........','..xbx...........',
    '.xbx...xxxxx....','.xx..xxdddddxxx.','....xiiwwwddxx..','.....xxxxxxxx...']
};

const stamps=new Map<Motif,string>();
export function roadStamp(id:string) {
  if(!Object.hasOwn(designs,id))return;
  const key=id as Motif;
  if(!stamps.has(key)) {
    const p=new Pixels(16,16);
    p.stamp(designs[key],ink);
    stamps.set(key,p.canvas.toDataURL());
  }
  return stamps.get(key)!;
}
