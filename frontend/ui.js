export const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const time = value => value ? new Date(value * 1000).toLocaleTimeString('zh-CN', {hour:'2-digit',minute:'2-digit',second:'2-digit'}) : '—';
export const dateTime = value => value ? new Date(value * 1000).toLocaleString('zh-CN', {hour12:false}) : '—';
export const label = {success:'成功',failed:'失败',timeout:'超时',partial:'部分失败',skipped:'跳过',pending:'等待',running:'执行中',interrupted:'中断',cancelled:'已终止'};
export const season = {spring:'春季',summer:'夏季',autumn:'秋季',winter:'冬季'};
export const valueText = value => typeof value === 'boolean' ? (value ? '开启' : '关闭') : value ?? '—';
export const tag = status => `<span class="status status-${esc(status)}">${esc(label[status] || status)}</span>`;
const paths = {
  logo:'M3 10 12 3l9 7v10H3z M8 20v-6h8v6 M12 9v2',
  grid:'M3 3h18v18H3z M3 11h10 M13 3v18 M13 15h8',
  devices:'M5 4h14v16H5z M9 8h6 M9 12h6 M11 16h2',
  scenes:'M13 2 5 13h6l-1 9 9-12h-6l1-8',
  env:'M12 3c2 5 6 7.5 6 12a6 6 0 0 1-12 0c0-4.5 4-7 6-12Z M9 16a3 3 0 0 0 3 3',
  chat:'M4 4h16v13H9l-5 4V4Z M8 9h8 M8 13h5',
  logs:'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4',
  add:'M12 5v14 M5 12h14', edit:'m14 5 5 5 M4 20l4-1 12-12-4-4L4 15z',
  wall:'M3 5h18v14H3z M3 12h18 M9 5v7 M15 12v7',
  temp:'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0Z M12 10v6',
  sun:'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10 M12 1v3 M12 20v3 M1 12h3 M20 12h3 M4 4l2 2 M18 18l2 2 M4 20l2-2 M18 6l2-2',
  users:'M12 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M4 21a8 8 0 0 1 16 0',
  logout:'M9 4H4v16h5 M9 12h12 M17 8l4 4-4 4',
  power:'M12 3v8 M7 6a8 8 0 1 0 10 0',
  rotate:'M4 11a8 8 0 1 1 2 6 M4 4v7h7',
  close:'m6 6 12 12 M6 18 18 6', chevron:'m9 6 6 6-6 6',
  home:'m3 11 9-7 9 7 M6 10v10h12V10 M10 20v-6h4v6',
  away:'M4 12h16 M14 6l6 6-6 6 M5 5v14',
  moon:'M20 16A8 8 0 0 1 8 4a8.5 8.5 0 1 0 12 12Z',
  target:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  backup:'M5 5h14v4H5z M6 9v11h12V9 M10 13h4',
  download:'M12 3v11 M8 10l4 4 4-4 M5 16v4h14v-4',
  clean:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M8 14h8 M10 9h4 M12 16v2',
  pause:'M9 5v14 M15 5v14', play:'M8 5l12 7-12 7z',
  search:'M10 4a6 6 0 1 0 0 12 6 6 0 1 0 0-12 M14 14l6 6'
};
export const icon = (name) => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${paths[name] || paths.devices}"/></svg>`;
export function capField(cap, value) {
  if (cap.kind==='boolean') return `<select name="value"><option value="true" ${value?'selected':''}>开启</option><option value="false" ${!value?'selected':''}>关闭</option></select>`;
  if (cap.kind==='number') return `<input name="value" aria-label="${esc(cap.label)}" type="number" min="${cap.min}" max="${cap.max}" step="any" required value="${esc(value)}">`;
  return `<select name="value">${cap.values.map((v,i)=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(cap.labels[i])}</option>`).join('')}</select>`;
}
export const parseValue = (cap, raw) => cap.kind==='number' ? Number(raw) : cap.kind==='boolean' ? raw==='true' : raw;
export const glyph = type => `<span class="glyph" style="--glyph:${esc(type.color)}" aria-hidden="true">${esc(type.icon)}</span>`;
