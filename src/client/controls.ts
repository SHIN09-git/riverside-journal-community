export const controlNames = {
  up: '向上移动', down: '向下移动', left: '向左移动', right: '向右移动',
  interact: '交互', attack: '挥剑', ability:'使用招式', map: '地图', journal:'旅途日志', bag: '背包', pause: '暂停菜单',target:'切换附近目标'
} as const;
export type Control = keyof typeof controlNames;
export const controls = Object.keys(controlNames) as Control[];
const defaults: Record<Control, string> = {
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', interact: 'KeyE',
  attack: 'Space', ability:'KeyF', map: 'KeyM', journal:'KeyJ', bag: 'KeyI', pause: 'Escape',target:'KeyQ'
};
const alternate: Record<string, Control> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'pause'
};
const symbols: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Space: '空格',
  Minus: '−', Equal: '=', BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/',
  Backslash: '＼', Semicolon: '；', Quote: '’', Backquote: '`'
};
const storageKey = 'riverside.control-keys.v1';
export function keyName(code: string) {
  return symbols[code] ?? code.replace(/^(Key|Digit)/, '').replace('Numpad', '小键盘 ');
}
function supported(code: string) {
  return Object.hasOwn(symbols, code) || /^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(code);
}
export class KeyBindings {
  private keys = { ...defaults };
  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if(saved && saved.target===undefined) saved.target=['KeyQ','KeyG','KeyR','KeyT','KeyV','KeyX','KeyZ','Digit0','Digit9','Digit8'].find(k=>!Object.values(saved).includes(k));
      if(saved && saved.journal===undefined) saved.journal=['KeyJ',...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>'Key'+c)].find(k=>!Object.values(saved).includes(k));
      if(saved && saved.ability===undefined) saved.ability=['KeyF',...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',c=>'Key'+c)].find(k=>!Object.values(saved).includes(k));
      if (saved && controls.every((a) => typeof saved[a] === 'string' && supported(saved[a]) &&
          (!alternate[saved[a]] || alternate[saved[a]] === a)) &&
          new Set(controls.map((a) => saved[a])).size === controls.length)
        this.keys = Object.fromEntries(controls.map((a) => [a, saved[a]])) as Record<Control, string>;
    } catch { /* Use the defaults if this browser has no readable preferences. */ }
  }
  label(action: Control) { return keyName(this.keys[action]); }
  action(code: string) { return controls.find((a) => this.keys[a] === code) ?? alternate[code]; }
  set(action: Control, code: string) {
    if (!supported(code)) return '请选择字母、数字、方向键、空格或标点键。';
    const used = this.action(code);
    if (used && used !== action) return keyName(code) + ' 已用于「' + controlNames[used] + '」，请换一个键。';
    this.keys[action] = code;
    return this.persist();
  }
  reset() { this.keys = { ...defaults }; return this.persist(); }
  private persist() {
    try { localStorage.setItem(storageKey, JSON.stringify(this.keys)); return ''; }
    catch { return '设置在本次游戏中生效，浏览器未能保存。'; }
  }
}

// Reading uses the normal interaction binding without exposing combat input.
export function readingKey(code:string,action:Control|undefined) {
  if(code==='PageUp') return 'previous';
  if(code==='PageDown' || code==='Enter' || code==='Space') return 'next';
  if(action==='interact') return 'interact';
}
