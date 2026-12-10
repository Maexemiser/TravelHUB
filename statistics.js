const statisticsDialog = select('statistics');
const statisticsYear = select('statistics-year');
const statisticNumber = new Intl.NumberFormat('de-DE',{maximumFractionDigits:1});
const travelTransport = new Map([
  ['Roadtrip','Auto'], ['Mietwagen','Auto'],
  ['Flug','Flugzeug'], ['Kreuzfahrt','Schiff'], ['Fähre','Schiff'],
  ['Zug','Zug'], ['Fernbus','Bus']
]);

function summarizeTravel(entries) {
  const countries = new Map();
  const types = new Map();
  const transport = new Map();
  let completed = 0;
  let roadtrips = 0;
  let recordedRoutes = 0;
  let roadMeters = 0;
  let roadSeconds = 0;
  const increment = (map,key) => map.set(key,(map.get(key) || 0)+1);
  for (const entry of entries) {
    if (!entry.completed) continue;
    completed++;
    const type = activityTypeLabel(entry.type) || 'Sonstige';
    increment(types,type);
    if (travelTransport.has(type)) increment(transport,travelTransport.get(type));
    const places = [entry.country,entry.originCountry,...(entry.locations || []).map(stop => stop.point?.country || stop.country)];
    const visit = new Map();
    for (const id of places.filter(Boolean)) {
      visit.set(countryRegions.get(id) || id,countryNames.get(id) || id);
    }
    for (const name of new Set(visit.values())) increment(countries,name);
    if (type !== 'Roadtrip') continue;
    roadtrips++;
    const legs = entry.roadRoute?.legs;
    if (!Array.isArray(legs) || !legs.length || !legs.every(leg =>
      Number.isFinite(leg?.distance) && leg.distance >= 0 &&
      Number.isFinite(leg?.duration) && leg.duration >= 0)) continue;
    recordedRoutes++;
    for (const leg of legs) {
      roadMeters += leg.distance;
      roadSeconds += leg.duration;
    }
  }
  return {countries,types,transport,completed,roadtrips,recordedRoutes,roadMeters,roadSeconds};
}

function statisticElement(tag,text,className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function statisticList(title,counts,empty) {
  const section = statisticElement('section',null,'stat-panel');
  section.append(statisticElement('h3',title));
  if (!counts.size) {
    section.append(statisticElement('p',empty));
    return section;
  }
  const list = statisticElement('ul');
  const sorted = [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'de'));
  for (const [label,total] of sorted) {
    const row = statisticElement('li');
    const bar = statisticElement('span',null,'stat-bar');
    bar.setAttribute('aria-hidden','true');
    bar.style.setProperty('--share',total/sorted[0][1]*100+'%');
    row.append(statisticElement('span',label),statisticElement('strong',statisticNumber.format(total)),bar);
    list.append(row);
  }
  section.append(list);
  return section;
}

function travelActivityYear(entry) {
  const date = entry.values?.date;
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0,4) : 'undated';
}

function renderTravelStatistics() {
  const content = select('statistics-content');
  const status = select('statistics-status');
  content.replaceChildren();
  status.textContent = '';
  try {
    const completed = readActivities().filter(entry => entry.completed);
    const years = new Set(completed.map(travelActivityYear));
    const selected = statisticsYear.value;
    statisticsYear.replaceChildren(new Option('Alle Jahre',''));
    for (const year of [...years].filter(year => year !== 'undated').sort().reverse()) {
      statisticsYear.add(new Option(year,year));
    }
    if (years.has('undated')) statisticsYear.add(new Option('Ohne Datum','undated'));
    statisticsYear.value = years.has(selected) ? selected : '';
    const period = statisticsYear.value;
    const visibleEntries = period ? completed.filter(entry => travelActivityYear(entry) === period) : completed;
    const stats = summarizeTravel(visibleEntries);
    const minutes = Math.round(stats.roadSeconds/60);
    const metrics = [
      ['Besuchte Länder',statisticNumber.format(stats.countries.size)],
      ['Erfüllte Aktivitäten',statisticNumber.format(stats.completed)],
      ['Roadtrips',statisticNumber.format(stats.roadtrips)],
      ['Roadtrip-Strecke',stats.recordedRoutes ? statisticNumber.format(stats.roadMeters/1000)+' km' : '–'],
      ['Geschätzte Fahrzeit',stats.recordedRoutes ? Math.floor(minutes/60)+' Std. '+minutes%60+' Min.' : '–']
    ];
    if (!period) metrics.push(['Reisebücher',statisticNumber.format(readTravelBooks().length)]);
    const overview = statisticElement('dl',null,'stat-overview');
    for (const [label,value] of metrics) {
      const tile = statisticElement('div',null,'stat-tile');
      tile.append(statisticElement('dt',label),statisticElement('dd',value));
      overview.append(tile);
    }
    const panels = statisticElement('div',null,'stat-panels');
    panels.append(
      statisticList('Aktivitäten',stats.types,'Keine erfüllten Aktivitäten für diesen Zeitraum.'),
      statisticList('Verkehrsmittel',stats.transport,'Keine Transportaktivitäten für diesen Zeitraum.'),
      statisticList('Einträge pro Land',stats.countries,'Keine besuchten Länder für diesen Zeitraum.')
    );
    status.textContent = period === 'undated' ? 'Erfüllte Aktivitäten ohne eingetragenes Datum.' :
      period ? 'Erfüllte Aktivitäten mit Aktivitätsdatum im Jahr '+period+'.' :
        'Die Auswertung beruht auf deinen erfüllten Aktivitäten im Tagebuch.';
    content.append(overview);
    if (stats.recordedRoutes < stats.roadtrips) {
      content.append(statisticElement('p',
        'Für '+stats.recordedRoutes+' von '+stats.roadtrips+' Roadtrips liegen gespeicherte Strecken- und Zeitdaten vor.',
        'stat-coverage'));
    }
    content.append(panels);
  } catch {
    status.textContent = 'Die Statistik konnte nicht geladen werden.';
  }
}

statisticsYear.onchange = renderTravelStatistics;

select('statistics-button').onclick = () => {
  renderTravelStatistics();
  statisticsDialog.showModal();
};
for (const event of ['travelhub:diary-change','travelhub:map-ready']) {
  document.addEventListener(event,() => {
    if (statisticsDialog.open) renderTravelStatistics();
  });
}
