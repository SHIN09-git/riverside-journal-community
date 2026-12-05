export const uiScales = [100, 125, 150, 175, 200];
const defaultScale = 125;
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
