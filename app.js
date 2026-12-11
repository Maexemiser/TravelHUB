const select = id => document.getElementById(id);
const palettes = [
  ['atlantik', 'Atlantik', 'Petrol, Apricot, Salbei', '#153f3d', '#f0bb73', '#dce9e2'],
  ['abend', 'Abendrot', 'Violett, Koralle, Flieder', '#322d53', '#f5a996', '#eae0f0'],
  ['wald', 'Waldlicht', 'Oliv, Honig, Moos', '#354628', '#efce77', '#e0e6cd'],
  ['ocean', 'Ozean', 'Marineblau, Türkis, Nebelblau', '#163b5e', '#88dfd7', '#dceaf4'],
  ['terracotta', 'Terrakotta', 'Rostrot, Pfirsich, Tonrosa', '#763627', '#ffb88a', '#f4dbcf'],
  ['wueste', 'Wüstensonne', 'Kastanie, Gold, Sand', '#65432c', '#ffc569', '#f1e0c3'],
  ['tanne', 'Tannenwald', 'Tannengrün, Farn, Eukalyptus', '#193d32', '#b9d783', '#d4e4d8'],
  ['alpen', 'Alpenglühen', 'Schiefer, Rosa, Gletscherblau', '#394560', '#f4afa6', '#dae3f0'],
  ['dolomiten', 'Dolomiten', 'Basalt, Lärche, Kalkstein', '#3e4745', '#e5b467', '#e2e4d9']
];
const visitedColors = {
  atlantik:'#ef8aa2', abend:'#87e0b7', wald:'#ed98c7', ocean:'#ffa589',
  terracotta:'#80dfce', wueste:'#83ded5', tanne:'#f096b2', alpen:'#91e1b8', dolomiten:'#b9adfa'
};
function setTheme(key) {
  const [id, , , main, accent, paper] = palettes.find(([id]) => id === key) || palettes[0];
  const root = document.documentElement;
  root.dataset.theme = id;
  root.style.setProperty('--main', main);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--paper', paper);
  root.style.setProperty('--visited', visitedColors[id]);
  document.querySelector('meta[name=theme-color]').content = main;
  for (const button of select('choices').children) {
    button.setAttribute('aria-pressed', button.dataset.theme === id);
  }
}
for (const [id, name, colors, main, accent, paper] of palettes) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'choice';
  button.title = colors;
  button.setAttribute('aria-label', name + ': ' + colors);
  button.dataset.theme = id;
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.background = 'linear-gradient(135deg,' + main + ' 33.3%,' + accent + ' 33.3% 66.6%,' + paper + ' 66.6%)';
  button.append(swatch, name);
  button.onclick = () => {
    setTheme(id);
    try { localStorage.setItem('travelhub-theme', id); } catch {}
  };
  select('choices').append(button);
}
let savedTheme;
try { savedTheme = localStorage.getItem('travelhub-theme'); } catch {}
setTheme(savedTheme);

const svgns = 'http://www.w3.org/2000/svg';
const icons = [
  'M5 3h14v18H5zM8 3v18m3-13h5m-5 4h5',
  'M2 20 9 7l4 7 3-5 6 11H2Zm5-9 2 2 2-2',
  'M11 8a3.5 3.5 0 1 0-7 0 3.5 3.5 0 0 0 7 0ZM2 20v-2a5 5 0 0 1 5-5h1a5 5 0 0 1 5 5v2m3-15a3.5 3.5 0 0 1 0 7m0 1a5 5 0 0 1 6 5v2',
  'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4m-8 8h2m4 0h2'
];
const copy = {};
document.querySelectorAll('nav button').forEach((button, index) => {
  const svg = document.createElementNS(svgns, 'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  const path = document.createElementNS(svgns,'path');
  path.setAttribute('d',icons[index]);
  path.setAttribute('fill','none');
  path.setAttribute('stroke','currentColor');
  path.setAttribute('stroke-width','1.65');
  path.setAttribute('stroke-linejoin','round');
  path.setAttribute('stroke-linecap','round');
  svg.append(path);
  button.firstElementChild.replaceChildren(svg);
  const section = button.dataset.section;
  if (section === 'Freunde') return;
  button.onclick = () => {
    if (section === 'Planen') {
      showPlan();
      select('planner').showModal();
      return;
    }
    showActivityList(section);
  };
});

const countryNames = new Map();
const countryRegions = new Map();
const countryPaths = new Map();
const visitedToggle = select('show-visited');
try {visitedToggle.checked = localStorage.getItem('travelhub-show-visited') === 'true';} catch {}

const manualVisitsKey = 'travelhub-manual-visits';

function readLocalVisits() {
  const visits = JSON.parse(localStorage.getItem(manualVisitsKey) || '[]');
  return Array.isArray(visits) ? visits : [];
}

function readManualVisits() {
  return accountWorkspace.read('visit') ?? readLocalVisits();
}

function setManualVisit(id,visited) {
  const visits = readManualVisits().filter(visit => visit.id !== id);
  if (visited) visits.push({id});
  if (!accountWorkspace.write('visit',visits)) localStorage.setItem(manualVisitsKey,JSON.stringify(visits));
  updateVisitedCountries();
}

function updateVisitedCountries() {
  const visited = new Set();
  if (visitedToggle.checked) {
    try {
      for (const visit of readManualVisits()) visited.add(visit.id);
      for (const activity of readActivities()) {
        if (!activity.completed) continue;
        const places = [activity.country,activity.originCountry,
          ...(activity.locations || []).map(stop => stop.point?.country || stop.country)];
        for (const id of places.filter(Boolean)) visited.add(countryRegions.get(id) || id);
      }
    } catch { /* Leave the map usable if the diary cannot be read. */ }
  }
  for (const [id,path] of countryPaths) {
    path.classList.toggle('visited',visited.has(countryRegions.get(id) || id));
  }
}

visitedToggle.addEventListener('change',() => {
  try {localStorage.setItem('travelhub-show-visited',String(visitedToggle.checked));} catch {}
  updateVisitedCountries();
});
for (const event of ['travelhub:diary-change','travelhub:map-ready']) {
  document.addEventListener(event,updateVisitedCountries);
}

const countryList = select('country-list');
const countrySearch = select('country-search');
const countryMessage = select('country-message');
const regionNames = new Intl.DisplayNames(['de'], { type: 'region' });
const land = [];
let selectedCountry;
let mapState = 'loading';

function searchKey(value) {
  return value.toLocaleLowerCase('de').normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('ß', 'ss');
}

function filterCountries() {
  const query = searchKey(countrySearch.value.trim());
  let matches = 0;
  for (const {button, search} of land) {
    button.hidden = !search.includes(query);
    if (!button.hidden) matches++;
  }
  countryMessage.textContent = mapState === 'error' ? 'Länder konnten nicht geladen werden.'
    : mapState === 'loading' ? 'Länder werden geladen …'
    : matches === 0 ? 'Kein Land gefunden.' : '';
}

countrySearch.addEventListener('input', filterCountries);
select('country-picker').onclick = () => {
  countrySearch.value = '';
  filterCountries();
  countryList.scrollTop = 0;
  select('countries').showModal();
  countrySearch.focus();
};
countrySearch.addEventListener('keydown', event => {
  if (event.key === 'Enter') land.find(({button}) => !button.hidden)?.button.click();
});

async function createMap() {
  const world = await loadWorldBoundaries();
  const { scale, translate } = world.transform;
  const arcs = world.arcs.map(arc => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });
  const svg = document.createElementNS(svgns, 'svg');
  svg.setAttribute('viewBox','0 0 1000 476');
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true');
  let selectedPath;
  for (const country of world.objects.countries.geometries) {
    const english = country.properties.name;
    const name = country.properties.region ? regionNames.of(country.properties.region) : english;
    const id = country.id || english;
    const polygons = country.type === 'Polygon' ? [country.arcs] : country.arcs;
    const geometry = polygons.flatMap(polygon => polygon.map(ring => projectRing(ring.flatMap(
      index => index < 0 ? [...arcs[~index]].reverse() : arcs[index]
    )))).join('');
    const existing = countryPaths.get(id);
    if (existing) {
      existing.setAttribute('d',existing.getAttribute('d') + geometry);
      continue;
    }
    const path = document.createElementNS(svgns,'path');
    path.setAttribute('class','country');
    path.dataset.country = country.id || english;
    path.setAttribute('fill-rule','evenodd');
    path.setAttribute('d',geometry);
    const title = document.createElementNS(svgns,'title');
    title.textContent = name;
    path.append(title);
    const activate = () => {
      selectedPath?.classList.remove('selected');
      selectedPath = path;
      selectedCountry = id;
      path.classList.add('selected');
      select('country').textContent = name;
      select('country-picker').setAttribute('aria-label', name + ' ausgewählt. Land suchen');
      openCountryActivities(id);
    };
    path.onclick = activate;
    svg.append(path);
    countryNames.set(id, name);
    if (country.properties.region) countryRegions.set(id, country.properties.region);
    countryPaths.set(id, path);
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => {
      select('countries').close();
      activate();
    };
    land.push({id, name, button, search: searchKey(name + ' ' + english)});
  }
  select('map').append(svg);
  attachMapZoom(select('map'),svg);
  for (const {id, name, button} of land.sort((a,b) => a.name.localeCompare(b.name, 'de'))) {
    countryList.append(button);
  }
  mapState = 'ready';
  document.dispatchEvent(new Event('travelhub:map-ready'));
  filterCountries();
  if (select('activity-detail').open && openedActivity?.completed) showActivity(openedActivity);
}
createMap().catch(() => {
  mapState = 'error';
  filterCountries();
  select('map').textContent = 'Karte konnte nicht geladen werden.';
});
