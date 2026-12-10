const activities = [
  ['Wandern', ['Route oder Gipfel', 'Distanz / Dauer']],
  ['Sport', ['Sportart', 'Ausrüstung / Buchung']],
  ['Sauna', ['Sauna / Anlage', 'Reservierung / Aufguss']],
  ['Kneipe/Bar', ['Name der Kneipe / Bar', 'Reservierung']],
  ['Aufenthalt', ['Unterkunft', 'Abreisedatum']],
  ['Ski/Snowboard', ['Skigebiet', 'Skipass / Ausrüstung']],
  ['Besichtigungen', ['Besichtigungsziel', 'Eintritt / Führung']],
  ['Sightseeing', ['Sehenswürdigkeit', 'Ticket / Führung']],
  ['Roadtrip', ['Start und Ziel', 'Zwischenstopps']],
  ['Flug', ['Abflug- und Zielflughafen', 'Fluggesellschaft / Flugnummer']],
  ['Kreuzfahrt', ['Schiff / Reederei', 'Route und Häfen']],
  ['Fähre', ['Abfahrts- und Zielhafen', 'Reederei / Buchungsnummer']],
  ['Zug', ['Start- und Zielbahnhof', 'Zugnummer / Sitzplatz']],
  ['Fernbus', ['Abfahrts- und Zielhaltestelle', 'Anbieter / Liniennummer']],
  ['Mietwagen', ['Abhol- und Rückgabestation', 'Anbieter / Buchungsnummer']],
  ['Sonstige', ['Aktivität', 'Details']]
];
const storageKey = 'travelhub-activities';
const plannedTab = 'Geplante Aktivitäten';
const diaryTab = 'Tagebuch';
const detail = select('activity-detail');
const completion = select('complete-activity');
let openedActivity;

function persistActivities(entries) {
  if (!accountWorkspace.write('activity',entries)) localStorage.setItem(storageKey, JSON.stringify(entries));
  document.dispatchEvent(new Event('travelhub:diary-change'));
}

function readActivities() {
  return accountWorkspace.read('activity') ?? readLocalActivities();
}

function readLocalActivities() {
  const saved = localStorage.getItem(storageKey);
  if (saved !== null) return JSON.parse(saved);
  const oldPlans = JSON.parse(localStorage.getItem('travelhub-plans') || '[]');
  return oldPlans.flatMap((plan, planIndex) => plan.activities.map((activity, index) => ({
    id: 'legacy-' + planIndex + '-' + index,
    country: plan.country,
    type: activity.name,
    name: activity.values.detail || activity.name,
    values: activity.values,
    completed: false
  })));
}

function activityTypeLabel(type) {
  return type === 'Kneipe' ? 'Kneipe/Bar' : type;
}

function fieldDefinitions(type) {
  const [, extras] = activities.find(([name]) => name === activityTypeLabel(type));
  return [
    ['place', 'Ort', 'text'],
    ['date', 'Datum', 'date'],
    ['startTime', 'Startzeit', 'time'],
    ['endTime', 'Endzeit', 'time'],
    ['price', 'Preis', 'text'],
    ['detail', extras[0], 'text'],
    ['extra', extras[1], type === 'Aufenthalt' ? 'date' : 'text']
  ];
}

function inputValue(activity, key) {
  return activity?.values[key] || (key === 'startTime' ? activity?.values.time : '') || '';
}

function showActivityList(section) {
  const list = select('activity-list');
  const description = select('section-copy');
  select('section-title').textContent = section;
  list.replaceChildren();
  select('new-travel-book').hidden = true;
  description.textContent = copy[section] || '';
  if (section === plannedTab || section === diaryTab) {
    try {
      const entries = readActivities().filter(activity => activity.completed === (section === diaryTab));
      const books = section === diaryTab ? readTravelBooks() : [];
      select('new-travel-book').hidden = section !== diaryTab;
      if (!entries.length && !books.length) description.textContent = section === diaryTab
        ? 'Hier erscheinen deine erfüllten Träume.'
        : 'Du hast noch keine Aktivitäten gespeichert.';
      renderJournalEntries(list, entries, books);
    } catch {
      description.textContent = 'Gespeicherte Aktivitäten konnten nicht geladen werden.';
    }
  }
  if (!select('section').open) select('section').showModal();
}

function createDreamMenu(activity) {
  const menu = document.createElement('details');
  menu.className = 'dream-menu';
  const trigger = document.createElement('summary');
  trigger.textContent = '⋯';
  trigger.setAttribute('aria-label', 'Optionen für ' + activity.name);
  const actions = document.createElement('div');
  actions.className = 'dream-menu-actions';
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'secondary';
  edit.textContent = 'Bearbeiten';
  edit.onclick = () => {
    menu.open = false;
    if (!select('travel-book').open) select('section').close();
    showPlan(activity);
    select('planner').showModal();
  };
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'danger';
  remove.textContent = 'Löschen';
  remove.onclick = () => {
    menu.open = false;
    confirmDreamDeletion(activity);
  };
  actions.append(edit, remove);
  menu.append(trigger, actions);
  return menu;
}

function confirmDreamDeletion(activity) {
  const dialog = select('delete-dream');
  const status = select('delete-dream-status');
  select('delete-dream-description').textContent = '„' + activity.name + '“ dauerhaft aus dem Tagebuch löschen?';
  status.textContent = '';
  select('confirm-delete-dream').onclick = () => {
    try {
      const remaining = readActivities().filter(entry => entry.id !== activity.id || !entry.completed);
      persistActivities(remaining);
      dialog.close();
      if (select('travel-book').open) refreshTravelBook();
      else {
        showActivityList(diaryTab);
        select('section-title').focus();
      }
    } catch {
      status.textContent = 'Der Traum konnte nicht gelöscht werden. Bitte versuche es erneut.';
    }
  };
  dialog.showModal();
}

function activityMeta(activity) {
  return [activityTypeLabel(activity.type), countryNames.get(activity.country) || activity.country].join(' · ');
}

function displayDate(value) {
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf())
    ? new Intl.DateTimeFormat('de', {dateStyle:'long', timeZone:'UTC'}).format(date) : value;
}

function showActivity(activity) {
  openedActivity = activity;
  select('detail-title').textContent = activity.name;
  select('detail-meta').textContent = activityMeta(activity);
  select('detail-status').textContent = activity.sharedSummary ? 'Für diesen Eintrag ist nur die Übersicht freigegeben.' : '';
  completion.checked = false;
  select('detail-actions').hidden = activity.completed;
  const list = select('detail-fields');
  list.replaceChildren();
  for (const [key, label, type] of fieldDefinitions(activity.type)) {
    const value = inputValue(activity, key);
    if (!value) continue;
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    const price = key === 'price' ? readTravelPrice(value) : null;
    description.textContent = price ? formatTravelMoney(price.amount,price.currency) : type === 'date' ? displayDate(value) : value;
    if (price && price.currency !== homeCurrency) {
      const converted = document.createElement('small');
      converted.className = 'price-conversion';
      description.append(converted);
      showPriceConversion(converted,price);
    }
    list.append(term, description);
  }
  for (const [label, value] of [
    ['Startland', countryNames.get(activity.originCountry) || activity.originCountry],
    ['Abschnitt', activity.phase],
    ['Weitere Orte', (activity.locations || []).filter(location => !location.primary).map(location => location.text).join(' → ')],
    ['Notizen', activity.notes]
  ]) {
    if (!value) continue;
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    if (label === 'Notizen') description.className = 'saved-notes';
    list.append(term, description);
  }
  showDiaryMap(activity);
  renderBookDetailPagination(activity);
  if (!detail.open) detail.showModal();
}

function closeActivity(event) {
  event.preventDefault();
  detail.close();
  if (!select('country-activities').open && !select('friend-diary').open && !select('travel-book').open) {
    showActivityList(openedActivity.completed ? diaryTab : plannedTab);
  }
}

detail.addEventListener('cancel', closeActivity);
detail.querySelector('form').addEventListener('submit', closeActivity);

select('edit-activity').onclick = () => {
  detail.close();
  showPlan(openedActivity);
  select('planner').showModal();
};

completion.onchange = () => {
  if (!completion.checked) return;
  try {
    const entries = readActivities().map(activity => activity.id === openedActivity.id
      ? {...activity, completed: true}
      : activity);
    persistActivities(entries);
    detail.close();
    if (select('travel-book').open) refreshTravelBook();
    else showActivityList(diaryTab);
  } catch {
    completion.checked = false;
    select('detail-status').textContent = 'Die Aktivität konnte nicht ins Tagebuch verschoben werden.';
  }
};
