export function formatIDR(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}Rp${Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
export function formatNum(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}${Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
export function parseIDR(s: string | number): number {
  const digits = String(s ?? '').replace(/[^0-9-]/g, '');
  const v = parseInt(digits, 10);
  return Number.isFinite(v) ? v : 0;
}
export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
export const ITEM_COLORS = ['#C4B5FD','#FBCFE8','#FDBA74','#FDE68A','#6EE7B7','#7DD3FC','#FCA5A5'];
export function itemColor(index: number): string {
  return ITEM_COLORS[index % ITEM_COLORS.length];
}
