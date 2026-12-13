import {whitePlaceNames} from '../world/white-place-names';
import {combatPaces,currentPace} from './combat-pace';
import {combatEffectsEnabled} from './combat-effects';
import {
  items,
  type Item,
  type RegionCatalog
} from '../../content/seed/regions';
import { MAX_HP, type World } from '../world/store';
import { river } from '../../content/seed/water-day';
import { stallStock } from '../world/water-day';
import { serviceOpen } from '../world/patches';

import { escapeHtml } from './text';
import { icon, iconUrl } from './icons';
import { controls, controlNames, type Control, type KeyBindings } from './controls';
import { readingSize, readingSizes, uiScales } from './ui-scale';
import {hintModes,type HintMode} from './onboarding';
import type { Checkpoint, Slot } from '../world/save';
import {soundGroups,type SoundSettings,type SoundGroup} from './audio';
import {maxTradeQuantity} from '../contracts/market';
import { preparations, preparedFood } from '../contracts/water-day';
const villageLicense = new URL('./assets/white-village/LICENSE.txt?no-inline', import.meta.url).href;

export type Panel =
  | 'elder'
  | 'merchant'
  | 'ferryman'
  | 'rest'
  | 'look'
  | 'bag'
  | 'map'
  | 'journal'
  | 'pause'
  | 'settings'
  | 'generation'
  | 'saves'
  | 'new-game'
  | 'letter'
  | 'routes';
export const titles: Record<Panel, string> = {
  elder: '桑婆婆',
  merchant: '陶叔的货摊',
  ferryman: '渡船人阿芦',
  rest: '渡口营火',
  look: '沿路见闻',
  bag: '旅行背包',
  map: '旅行地图',
  journal:'河岸行记',
  pause: '游戏暂停',
  settings: '设置',
  generation: '新地图进度',
  saves: '读取游戏',
  'new-game': '新游戏',
  letter: '给北岸的口信',
  routes: '渡口航线'
};
export const btn = (cmd: string, label: string, primary = false, disabled = false) =>
  '<button class="action ' +
  (primary ? 'primary' : '') +
  '" data-act="' +
  escapeHtml(cmd) +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  escapeHtml(label) +
  '</button>';
export const say = (s: string) => '<p class="speech">' + escapeHtml(s) + '</p>';
export const choices = (...buttons: string[]) => '<div class="choices">' + buttons.join('') + '</div>';
const badge = (iconName: string, label: string) =>
  '<span class="small-label">' + icon(iconName) + ' ' + label + '</span>';
export function quantityPicker(quantity:number,disabled=false) {
  const options=Array.from({length:maxTradeQuantity},(_,i)=>'<option'+(i+1===quantity?' selected':'')+'>'+(i+1)+'</option>').join('');
  return '<label class="market-count">交易数量 <select id="market-count"'+(disabled?' disabled':'')+'>'+options+'</select></label>';
}
export function shopGoods(s: World, side: 'buy' | 'sell', traderId?:string,quantity=1) {
  const p = s.player, q = s.quest;
  const known=traderId===river.merchant,stock=known && s.waterDay?stallStock(s.waterDay,p.region):undefined;
  const open=!stock || p.region!=='road' || serviceOpen(s,river.freight);
  const rows = (Object.keys(items) as Item[])
    .map((item) => {
      const def = items[item],
        price=def[side]*quantity,
        available = open && (side === 'buy' ? p.gold >= price && (!stock || stock[item]>=quantity) : p.bag[item]>=quantity && (!stock || stock.gold>=price));
      return (
        '<div class="item-row"><span class="item-art">' +
        icon(item) +
        '</span><div><strong>' +
        def.name +
        '</strong><small>持有 ' +
        p.bag[item] +
        ' ' +
        def.unit + (stock?' · 摊上 '+stock[item]+' '+def.unit:'') +' · 单价 '+def[side]+' 金币'+
        '</small></div>' +
        btn(
          'trade-' + item,
          (side === 'buy' ? '买入' : '卖出') + ' · ' + price + ' 金币',
          false,
          !available
        ) +
        '</div>'
      );
    })
    .join('');
  return (
    '<div class="shop-head"><div class="tabs">' +
    (['buy', 'sell'] as const)
      .map(
        (v) =>
          '<button data-act="side-' +
          v +
          '" aria-pressed="' +
          (side === v) +
          '">' +
          (v === 'buy' ? '买入' : '卖出') +
          '</button>'
      )
      .join('') +
    '</div><span>' +
    icon('coin') +
    ' ' +
    p.gold +
    ' 金币</span></div>' + quantityPicker(quantity) +
    rows +
    (q.stage === 'active' && known
      ? choices(btn('sold', '出售任务补给 · 3 份换 6 金币', true, !open || p.bag.grain < 3 || !!stock && stock.gold<6))
      : '')
  );
}
export function panelContent(
  panel: Exclude<Panel, 'elder' | 'merchant' | 'ferryman' | 'look' | 'letter' | 'routes' | 'settings' | 'saves' | 'generation' | 'map' | 'journal'>,
  s: World,
  catalog: RegionCatalog
) {
  const p = s.player;
  switch (panel) {
    case 'rest':
      return (
        say('木柴噼啪作响，渡船系在岸边。坐下歇一夜，明早再出发。') +
        '<p class="count">' +
        icon('heart') +
        ' 当前体力 <strong>' +
        p.hp +
        ' / ' +
        MAX_HP +
        '</strong></p>' +
        choices(btn('sleep', '休息一夜', true), btn('close', '继续赶路'))
      );
    case 'bag':
      return (
        '<div class="bag-totals"><span>' +
        icon('coin') +
        ' ' +
        p.gold +
        ' 金币</span><span>' +
        icon('heart') +
        ' ' +
        p.hp +
        ' / ' +
        MAX_HP +
        ' 体力</span></div>' +
        (Object.keys(items) as Item[])
          .map(
            (item) =>
              '<div class="item-row"><span class="item-art">' +
              icon(item) +
              '</span><div><strong>' +
              items[item].name +
              ' ×' +
              p.bag[item] +
              '</strong><small>恢复 ' +
              items[item].heal +
              ' 点体力</small></div>' +
              btn('use-' + item, '使用' + items[item].name, false, p.bag[item] === 0 || p.hp === MAX_HP) +
              '</div>'
          )
          .join('') +
        preparedFood.options.filter(id=>s.waterDay?.provisions?.[id]).map(id=>{
          const item=preparations[id];
          return '<div class="item-row"><span class="item-art">'+icon(item.material)+'</span><div><strong>'+item.name+' ×'+s.waterDay!.provisions![id]+
            '</strong><small>恢复 '+item.healing+' 点体力</small></div>'+btn('provision-'+id,'使用'+item.name,false,p.hp===MAX_HP)+'</div>';
        }).join('')+
        (s.whitebriar?.sword && s.whitebriar.medicine!=='given' && !s.whitebriar.used ?
          '<div class="item-row"><span class="item-art">'+icon('herb')+'</span><div><strong>掌柜的伤药 ×1</strong><small>包扎恢复 4 点体力</small></div>'+btn('white:use','使用伤药',false,p.hp===MAX_HP)+'</div>':'')+
        (s.whitebriar?.victory?'<div class="equipment">'+icon('book')+' 盖有旧王通行印的路引</div>':'')+
        (!s.whitebriar || s.whitebriar.sword?'<div class="equipment">'+icon('sword')+' 已装备旅行短剑</div>':'')
      );

    case 'pause':
      return (
        '<div class="pause-place"><img alt="" src="' +
        iconUrl('brand') +
        '"><div><strong>' +
        escapeHtml(catalog.get(p.region).name) +
        '</strong><small>进度自动保存到当前浏览器</small></div></div>' +
        choices(
          btn('resume', '继续游戏', true),
          ...(s.chapters?.length || s.whitebriar?.destination ? [btn('upcoming-open','下一站')] : []),
          btn('menu-generation','新地图进度'),
          btn('save', '保存游戏'),
          btn('menu-saves', '读取游戏'),
          btn('menu-settings', '设置'),
          btn('menu-map', '地图'),
          btn('menu-journal','河岸行记'),
          btn('menu-bag', '背包'),
          btn('menu-new-game', '新游戏')
        )
      );
    case 'new-game':
      return say('从'+whitePlaceNames.village+'的旅店重新出发？') +
        '<p class="detail">当前进度会存入「上一段旅程」，可以在「读取游戏」中找回。手动存档会保留。</p>' +
        choices(btn('back', '继续当前旅程', true), btn('start-new', '开始新游戏'));
  }
}
export function settingsPanel(scale: number, keys: KeyBindings, sound:SoundSettings,capture?: Control,edgeHint=true,hintMode:HintMode='guided') {
  const options = uiScales.map((value) => '<option value="' + value + '"' +
    (value === scale ? ' selected' : '') + '>' + value + '%</option>').join('');
  return '<div class="scale-setting">'+btn('menu-generation','世界生成进度')+'</div><div class="scale-setting"><label for="ui-scale">界面大小</label>' +
    '<select id="ui-scale">' + options + '</select></div>' +
    '<div class="scale-setting"><label for="reading-size">对话与说明</label><select id="reading-size">'+
    readingSizes.map((v,i)=>'<option value="'+v+'"'+(readingSize()===v?' selected':'')+'>'+['标准','大字','特大字'][i]+' · '+v+'%</option>').join('')+
    '</select></div><p class="reading-sample">炉火正旺，第一批面包出炉了。</p>'+
    '<div class="scale-setting"><label for="opening-hints">新手提示</label><select id="opening-hints">'+
    Object.entries(hintModes).map(([mode,name])=>'<option value="'+mode+'"'+(mode===hintMode?' selected':'')+'>'+name+'</option>').join('')+'</select></div>'+
    '<div class="scale-setting"><label for="combat-pace">敌人行动节奏</label><select id="combat-pace" aria-describedby="combat-pace-hint">'+
    Object.entries(combatPaces).map(([id,pace])=>'<option value="'+id+'"'+(id===currentPace()?' selected':'')+'>'+pace.label+'</option>').join('')+'</select></div>'+
    '<p class="detail" id="combat-pace-hint">招式也跟着敌人的节拍恢复。走路和挥剑的速度不变。</p>'+
    '<div class="sound-setting"><label for="sound-volume">总音量</label><input type="range" id="sound-volume" min="0" max="100" value="'+sound.volume+'">'+
    '<output id="sound-percent" for="sound-volume">'+sound.volume+'%</output><label><input id="sound-muted" type="checkbox" '+(sound.muted?'checked':'')+'> 静音</label></div>'+
    '<div class="sound-setting"><label><input id="sound-auto-voice" type="checkbox" '+(sound.autoVoice?'checked':'')+'> 自动播放有录音的台词（合成语音）</label></div>'+
    '<div class="sound-setting"><label><input id="quest-edge" type="checkbox" '+(edgeHint?'checked':'')+'> 提示画面外的任务方向</label></div>'+
    '<div class="sound-setting"><label><input id="combat-fx" type="checkbox" '+(combatEffectsEnabled()?'checked':'')+'> 战斗动画特效</label></div>'+
    '<details class="mix"><summary>分项音量</summary>'+Object.entries(soundGroups).map(([group,label])=>{
      const value=sound.groups[group as SoundGroup],id='volume-'+group;
      return '<div class="sound-setting"><label for="'+id+'">'+label+'</label><input type="range" min="0" max="100" id="'+id+'" data-sound-group="'+group+'" value="'+value+'"><output id="'+id+'-percent" for="'+id+'">'+value+'%</output></div>';
    }).join('')+'</details>'+
    '<p class="settings-hint">点选按键，再按下想用的新键。</p><div class="bindings">' +
    controls.map((action) => '<div><span>' + controlNames[action] + '</span><button class="binding" data-act="bind-' +
      action + '" aria-label="更改' + controlNames[action] + '按键" aria-pressed="' + (capture === action) +
      '">' + (capture === action ? '请按新键…' : escapeHtml(keys.label(action))) + '</button></div>').join('') +
    '</div><p class="detail">方向键也能移动，Esc 随时返回。点击地面可以行走，点击人物、物品或怪物可以靠近并交互。</p>' +
    '<p class="detail">界面使用本项目绘制的像素边框，正文使用 Noto Sans SC。<a href="'+new URL('./assets/ui-frames/SOURCE.txt?no-inline',import.meta.url).href+'" target="_blank" rel="noopener">界面素材说明</a> · <a href="'+new URL('./assets/type/OFL.txt?no-inline',import.meta.url).href+'" target="_blank" rel="noopener">字体许可</a> · <a href="'+villageLicense+'" target="_blank" rel="noopener">早期素材说明</a></p>' +
    choices(btn('reset-keys', '恢复默认按键'), btn('back', '返回菜单'));
}
export function saveSlots(slots: Partial<Record<Slot, Checkpoint>> | undefined) {
  const row = (key: Slot, title: string) => {
    const slot = slots?.[key];
    const info = slot ? escapeHtml(slot.place) + ' · ' + new Date(slot.at).toLocaleString('zh-CN', { hour12: false }) :
      slots ? '暂无存档' : '正在读取…';
    return '<div class="save-row"><div><strong>' + title + '</strong><small>' + info + '</small></div>' +
      btn('load-' + key, '读取' + title, false, !slot) + '</div>';
  };
  return row('manual', '手动存档') + row('previous', '上一段旅程') +
    choices(btn('export', '导出存档 JSON'), btn('import', '载入存档 JSON'), btn('back', '返回菜单'));
}
export function backupPreview(s: World, regionName: string) {
  const chapter=s.whitebriar;
  const progress=chapter ? (chapter.victory?'断旗关已开':chapter.alarm?'断旗关封锁中':'初到'+whitePlaceNames.village) :
    '委托'+{ available: '待领取', active: '进行中', declined:'已谢绝', complete: '已完成' }[s.quest.stage];
  return (
    badge('save', '存档预览') +
    '<p class="speech">' +
    escapeHtml(regionName) +
    ' · ' +
    s.player.gold +
    ' 金币 · ' +
    progress +
    '</p>' +
    '<p class="detail">确认后，将用这份存档替换当前进度。想保留当前进度，可以先取消并导出。</p>' +
    choices(btn('confirm-import', '确认载入', true), btn('cancel-import', '取消载入'))
  );
}
