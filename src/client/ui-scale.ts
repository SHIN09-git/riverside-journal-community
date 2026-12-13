export const uiScales = [100, 125, 150, 175, 200];
const defaultScale = 125;
export const readingSizes = [100,115,130] as const;
const readingKey = 'riverside.reading-scale.v1';
export function readingSize() {
  try { return readingSizes.find(value=>String(value)===localStorage.getItem(readingKey)) ?? 100; }
  catch { return 100; }
}
export function applyReadingSize(value:number,remember=false) {
  if(!readingSizes.some(size=>size===value))return '';
  document.documentElement.style.setProperty('--reading-scale',String(value/100));
  if(remember)try { localStorage.setItem(readingKey,String(value)); }
  catch { return '这次已经放大文字，浏览器未能记住设置。'; }
  return '';
}
const storageKey = 'riverside.ui-scale.v1';

export function readUiScale() {
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (uiScales.includes(saved)) return saved;
  } catch { /* The game can still use the default without browser storage. */ }
  return defaultScale;
}

export function applyUiScale(percent: number) {
  document.documentElement.style.setProperty('--ui-scale', String(percent / 100));
}

export function rememberUiScale(percent: number) {
  try {
    localStorage.setItem(storageKey, String(percent));
    return '';
  } catch {
    return '界面大小已调整，浏览器未能保存设置。';
  }
}
