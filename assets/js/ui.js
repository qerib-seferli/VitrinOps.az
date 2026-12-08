const paths = {
  eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', eyeOff:'M3 3l18 18 M8 7c7-3 14 5 14 5s-1 2-4 4 M6 8c-2 2-4 4-4 4s4 6 10 6c1 0 2 0 3-1', photo:'M3 6h18v12H3z M8 6l1-2h6l1 2 M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  volume:'M3 9h4l5-4v14l-5-4H3z M16 9a4 4 0 0 1 0 6 M19 6a8 8 0 0 1 0 12', muted:'M3 9h4l5-4v14l-5-4H3z M16 9l5 6 M21 9l-5 6', close:'M5 5l14 14 M19 5L5 19', back:'M20 12H4 M11 5l-7 7 7 7',
  home: 'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  settings: 'M4 7h16 M4 12h16 M4 17h16 M8 5v4 M16 10v4 M10 15v4',
  report: 'M4 3v17h17 M8 16v-4 M13 16V8 M18 16V5',
  people: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M21 20v-2a4 4 0 0 0-3-4 M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M17 4a3 3 0 0 1 0 6',
  calendar: 'M4 6h16v14H4z M8 3v6 M16 3v6 M4 11h16',
  task: 'M8 5H5v16h14V5h-3 M8 3h8v4H8z M8 13l3 3 5-5',
  bell: 'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20h4',
  logout: 'M11 4H4v16h7 M8 12h13 M17 8l4 4-4 4',
  alert: 'M12 3l10 17H2z M12 9v4 M12 16v1',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M12 6v6l4 2',
  tablet: 'M5 3h14v18H5z M11 18h2',
  branch: 'M4 10v10h16V10 M3 10l2-6h14l2 6z M9 20v-6h6v6',
  check: 'M4 12l5 5L20 6',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
  handoff: 'M3 7h17 M16 3l4 4-4 4 M21 17H4 M8 13l-4 4 4 4',
};
const labels = {
  'Platforma və abunə':'branch','İcmal':'home','Heyət':'people','Keyfiyyət':'check',
  'Bu gün':'home','Quruluş':'settings','Hesabatlar':'report','Etirazlar':'alert','Çıxış':'logout',
  'Ortaq planşetlər':'tablet','Şirkətlər':'branch','Filiallar':'branch','Şöbələr':'branch',
  'Əməkdaşlar':'people','Növbələr':'calendar','Növbəm':'calendar','İş şablonları':'task',
  'Hazır səbəblər':'alert','Vəzifələr':'people','Abunələr':'report','Kilidlə':'lock',
  'İş zəncirləri':'task','İşlərim':'task','Nəticələrim':'check','Bildirişlər':'bell','İcra olundu':'check',
  'Təhvillər':'handoff','Əlavə vaxt':'clock','Maneə var':'alert','İşə başladım':'check',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.classList.add('icon');
  const path = document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
export function addIcon(control, label) {
  if (labels[label]) control.prepend(icon(labels[label]));
  return control;
}
