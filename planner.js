const activities = [
  ['Wandern', ['Route oder Gipfel', 'Distanz / Dauer']],
  ['Kneipe', ['Name der Kneipe', 'Reservierung']],
  ['Aufenthalt', ['Unterkunft', 'Abreisedatum']],
  ['Ski/Snowboard', ['Skigebiet', 'Skipass / Ausrüstung']],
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
const planner = select('plan-form');
const planCountry = select('plan-country');
const planFields = select('plan-activities');
const planStatus = select('plan-status');
const detail = select('activity-detail');
const completion = select('complete-activity');
let editedActivity;
let openedActivity;

function persistActivities(entries) {
  localStorage.setItem(storageKey, JSON.stringify(entries));
  document.dispatchEvent(new Event('travelhub:diary-change'));
}

function readActivities() {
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

function fieldDefinitions(type) {
  const [, extras] = activities.find(([name]) => name === type);
  return [
    ['place', 'Ort', 'text'],
    ['date', 'Datum', 'date'],
    ['startTime', 'Startzeit', 'time'],
    ['endTime', 'Endzeit', 'time'],
    ['price', 'Preis mit Währung', 'text', 'z. B. 35 EUR'],
    ['detail', extras[0], 'text'],
    ['extra', extras[1], type === 'Aufenthalt' ? 'date' : 'text']
  ];
}

const activityControls = activities.map(([type]) => {
  const fieldset = document.createElement('fieldset');
  const legend = document.createElement('legend');
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  label.append(checkbox, type);
  legend.append(label);
  const fields = document.createElement('div');
  fields.className = 'plan-fields';
  const inputs = new Map();
  for (const [key, caption, inputType, placeholder] of [
    ['name', 'Name der Aktivität', 'text'],
    ...fieldDefinitions(type)
  ]) {
    const field = document.createElement('label');
    field.textContent = caption;
    const input = document.createElement('input');
    input.type = inputType;
    if (placeholder) input.placeholder = placeholder;
    if (key === 'name') {
      input.required = true;
      input.className = 'activity-name';
      field.className = 'full-field';
      input.addEventListener('input', () => input.setCustomValidity(''));
    }
    inputs.set(key, input);
    field.append(input);
    fields.append(field);
  }
  const areaButton = document.createElement('button');
  areaButton.type = 'button';
  areaButton.className = 'secondary area-button full-field';
  areaButton.onclick = () => {
    if (!planCountry.reportValidity()) return;
    openAreaPicker(planCountry.value, inputs.get('place').value, areas.get(type), area => {
      if (area) areas.set(type, area);
      else areas.delete(type);
      updateAreaButtons();
    });
  };
  inputs.get('place').parentElement.after(areaButton);

  function toggleFields() {
    fields.hidden = !checkbox.checked;
    for (const input of inputs.values()) input.disabled = !checkbox.checked;
  }
  checkbox.addEventListener('change', () => {
    toggleFields();
    planStatus.textContent = '';
  });
  fieldset.append(legend, fields);
  planFields.append(fieldset);
  toggleFields();
  return { type, fieldset, checkbox, inputs, areaButton, toggleFields };
});

const areas = new Map();

function updateAreaButtons() {
  for (const {type, areaButton} of activityControls) {
    areaButton.textContent = areas.get(type)?.country === planCountry.value && areas.has(type)
      ? 'Markierten Bereich ändern'
      : 'Bereich auf der Karte markieren';
  }
}

planCountry.addEventListener('change', updateAreaButtons);

function showPlan(activity) {
  planner.reset();
  editedActivity = activity;
  areas.clear();
  if (activity?.area) areas.set(activity.type, activity.area);
  planStatus.textContent = '';
  planCountry.value = activity?.country || selectedCountry || '';
  select('planner-title').textContent = activity?.completed ? 'Traum bearbeiten'
    : activity ? 'Aktivität bearbeiten' : 'Reise planen';
  select('planner-fields-title').hidden = Boolean(activity);
  for (const {type, fieldset, checkbox, inputs, toggleFields} of activityControls) {
    const match = activity?.type === type;
    fieldset.hidden = Boolean(activity) && !match;
    checkbox.disabled = Boolean(activity);
    checkbox.checked = match;
    toggleFields();
    for (const [key, input] of inputs) {
      input.setCustomValidity('');
      const value = inputValue(activity, key);
      input.value = match ? (key === 'name' ? activity.name : value) : '';
    }
  }
  updateAreaButtons();
}

function inputValue(activity, key) {
  return activity?.values[key] || (key === 'startTime' ? activity?.values.time : '') || '';
}

function showActivityList(section) {
  const list = select('activity-list');
  const description = select('section-copy');
  select('section-title').textContent = section;
  list.replaceChildren();
  description.textContent = copy[section] || '';
  if (section === plannedTab || section === diaryTab) {
    try {
      const entries = readActivities().filter(activity => activity.completed === (section === diaryTab));
      if (!entries.length) description.textContent = section === diaryTab
        ? 'Hier erscheinen deine erfüllten Träume.'
        : 'Du hast noch keine Aktivitäten gespeichert.';
      for (const activity of entries) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'plan-entry';
        const title = document.createElement('strong');
        title.textContent = activity.name;
        const meta = document.createElement('span');
        meta.textContent = activityMeta(activity);
        button.append(title, meta);
        button.onclick = () => {
          select('section').close();
          showActivity(activity);
        };
        if (!activity.completed) {
          list.append(button);
          continue;
        }
        const row = document.createElement('div');
        row.className = 'dream-row';
        row.append(button, createDreamMenu(activity));
        list.append(row);
      }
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
    select('section').close();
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
      showActivityList(diaryTab);
      select('section-title').focus();
    } catch {
      status.textContent = 'Der Traum konnte nicht gelöscht werden. Bitte versuche es erneut.';
    }
  };
  dialog.showModal();
}

function activityMeta(activity) {
  return [activity.type, countryNames.get(activity.country) || activity.country].join(' · ');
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
    description.textContent = type === 'date' ? displayDate(value) : value;
    list.append(term, description);
  }
  showDiaryMap(activity);
  if (!detail.open) detail.showModal();
}

planner.addEventListener('submit', event => {
  event.preventDefault();
  const checked = activityControls.filter(({checkbox}) => checkbox.checked);
  if (!checked.length) {
    planStatus.textContent = 'Wähle mindestens eine Aktivität aus.';
    activityControls[0].checkbox.focus();
    return;
  }
  for (const {inputs} of checked) {
    const input = inputs.get('name');
    if (!input.value.trim()) {
      input.setCustomValidity('Bitte gib einen Namen ein.');
      input.reportValidity();
      return;
    }
  }
  const editing = editedActivity;
  try {
    let entries = readActivities();
    const updates = checked.map(({type, inputs}) => {
      const values = Object.fromEntries([...inputs].map(([key, input]) => [key, input.value.trim()]));
      const {name, ...details} = values;
      const area = areas.get(type);
      return {
        id: editing?.id || crypto.randomUUID(),
        country: planCountry.value,
        type,
        name,
        values: details,
        area: area?.country === planCountry.value ? area : undefined,
        completed: editing?.completed ?? false
      };
    });
    if (editing) {
      if (!entries.some(entry => entry.id === editing.id && entry.completed === editing.completed)) {
        planStatus.textContent = 'Dieser Eintrag wurde inzwischen geändert oder gelöscht.';
        return;
      }
      entries = entries.map(entry => entry.id === editing.id ? updates[0] : entry);
    } else {
      entries.push(...updates);
    }
    persistActivities(entries);
    select('planner').close();
    if (editing) showActivity(updates[0]);
    else showActivityList(plannedTab);
  } catch {
    planStatus.textContent = 'Die Aktivitäten konnten auf diesem Gerät nicht gespeichert werden.';
  }
});

function closeActivity(event) {
  event.preventDefault();
  detail.close();
  if (!select('country-activities').open && !select('friend-diary').open) {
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
    showActivityList(diaryTab);
  } catch {
    completion.checked = false;
    select('detail-status').textContent = 'Die Aktivität konnte nicht ins Tagebuch verschoben werden.';
  }
};
