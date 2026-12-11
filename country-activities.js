const countryActivitiesDialog = select('country-activities');

function activityPoint(activity) {
  const area = activity.area;
  if (!area || area.country !== activity.country) return;
  if (![area.x, area.y, area.width, area.height].every(Number.isFinite)) return;
  return {x:area.x + area.width / 2, y:area.y + area.height / 2};
}

function positionActivityPin(element, view, point) {
  element.style.left = (point.x - view.x) / view.width * 100 + '%';
  element.style.top = (point.y - view.y) / view.height * 100 + '%';
}

function groupActivityPoints(entries, viewWidth) {
  const groups = [];
  const radius = Math.min(viewWidth * .065, 4);
  for (const {point, activity} of entries) {
    const group = groups.find(({anchor}) => Math.hypot(anchor.x - point.x, anchor.y - point.y) <= radius);
    if (group) {
      if (!group.activities.includes(activity)) group.activities.push(activity);
    } else groups.push({anchor:point, activities:[activity]});
  }
  return groups;
}

function renderCountryActivityList(list, entries) {
  list.replaceChildren();
  for (const activity of entries) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'plan-entry';
    const name = document.createElement('strong');
    name.textContent = activity.name;
    const type = document.createElement('span');
    type.textContent = activityTypeLabel(activity.type);
    button.append(name, type);
    button.onclick = () => showActivity(activity);
    item.append(button);
    list.append(item);
  }
}

function openCountryActivities(country, sharedEntries) {
  const mapContainer = select('country-activity-map');
  const status = select('country-activity-status');
  const pinSection = select('pin-activities');
  const pinTitle = select('pin-activities-title');
  const unmarkedSection = select('unmarked-activities');
  select('country-activities-title').textContent = countryNames.get(country);
  const visit = select('country-visit-toggle');
  const visitStatus = select('country-visit-status');
  const id = countryRegions.get(country) || country;
  visit.hidden = sharedEntries !== undefined;
  visitStatus.textContent = '';
  if (!visit.hidden) {
    function refreshVisit() {
      const marked = readManualVisits().some(entry => entry.id === id);
      visit.textContent = marked ? 'Besuchsmarkierung entfernen' : 'Als besucht markieren';
      visit.setAttribute('aria-pressed',String(marked));
    }
    try {refreshVisit();} catch {visit.hidden = true;}
    visit.onclick = () => {
      try {
        const marked = visit.getAttribute('aria-pressed') === 'true';
        setManualVisit(id,!marked);
        refreshVisit();
        visitStatus.textContent = marked ? 'Manuelle Markierung entfernt.' : 'Als besucht markiert.';
      } catch {
        visitStatus.textContent = 'Die Besuchsmarkierung konnte nicht gespeichert werden.';
      }
    };
  }
  mapContainer.replaceChildren();
  const cityList = select('country-city-list');
  cityList.textContent = '';
  status.textContent = '';
  pinSection.hidden = true;
  unmarkedSection.hidden = true;
  let marked = [];
  const unmarked = [];
  try {
    const entries = (sharedEntries ?? readActivities()).filter(activity => activity.completed &&
      (activity.country === country || activityLocations(activity).some(place => place.country === country)));
    marked = entries.flatMap(activity => {
      const locations = activityLocations(activity).filter(place => place.country === country);
      if (locations.length) return locations.map(place => ({point:projectPlace(place),activity}));
      const point = activity.country === country ? activityPoint(activity) : undefined;
      if (point) return [{point, activity}];
      unmarked.push(activity);
      return [];
    });
    if (!entries.length) status.textContent = 'Für dieses Land sind noch keine erfüllten Aktivitäten gespeichert.';
  } catch {
    status.textContent = 'Die Aktivitäten konnten nicht geladen werden.';
  }
  const map = createCountryMap(country, 1.55, marked.map(({point}) => point));
  if (map) {
    drawMarking(map.rect);
    mapContainer.append(map.svg);
    drawMajorCities(map.svg,country).then(names => {
      if (mapContainer.contains(map.svg)) cityList.textContent = names.map((name,index) => (index+1)+'. '+name).join(' · ');
    });
    const view = map.svg.viewBox.baseVal;
    const areaEntries = new Set(marked.map(({activity}) => activity));
    const areas = new Map([...areaEntries].filter(activity => activity.country === country && activityPoint(activity)).map(activity => {
      const area = map.rect.cloneNode();
      area.classList.add('visible-travel-area','country-travel-area');
      drawMarking(area, activity.area);
      map.svg.append(area);
      return [activity, area];
    }));
    const pins = [];
    for (const {anchor, activities} of groupActivityPoints(marked, view.width)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'activity-pin';
      const count = activities.length;
      const label = count === 1 ? 'Aktivität anzeigen: ' + activities[0].name : count + ' Aktivitäten an diesem Ort anzeigen';
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-controls', 'pin-activities');
      button.setAttribute('aria-expanded', 'false');
      positionActivityPin(button, view, anchor);
      const badge = document.createElement('span');
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = count > 1 ? count : '•';
      button.append(badge);
      button.onclick = () => {
        for (const pin of pins) pin.setAttribute('aria-expanded', String(pin === button));
        for (const [activity, area] of areas) area.classList.toggle('active-travel-area', activities.includes(activity));
        pinTitle.textContent = count === 1 ? 'Aktivität an diesem Ort' : count + ' Aktivitäten an diesem Ort';
        renderCountryActivityList(select('pin-activity-list'), activities);
        pinSection.hidden = false;
        pinTitle.focus();
      };
      pins.push(button);
      mapContainer.append(button);
    }
  } else {
    unmarked.push(...marked.map(({activity}) => activity));
  }
  renderCountryActivityList(select('unmarked-activity-list'), unmarked);
  unmarkedSection.hidden = !unmarked.length;
  if (!countryActivitiesDialog.open) countryActivitiesDialog.showModal();
}
