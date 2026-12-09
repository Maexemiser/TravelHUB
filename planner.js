const activities = [
  ['Wandern', ['Route oder Gipfel', 'Distanz / Dauer']],
  ['Kneipe', ['Name der Kneipe', 'Reservierung']],
  ['Aufenthalt', ['Unterkunft', 'Abreisedatum']],
  ['Ski/Snowboard', ['Skigebiet', 'Skipass / Ausrüstung']],
  ['Sightseeing', ['Sehenswürdigkeit', 'Ticket / Führung']],
  ['Roadtrip', ['Start und Ziel', 'Zwischenstopps']],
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
  select('planner-title').textContent = activity ? 'Aktivität bearbeiten' : 'Reise planen';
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
        list.append(button);
      }
    } catch {
      description.textContent = 'Gespeicherte Aktivitäten konnten nicht geladen werden.';
    }
  }
  if (!select('section').open) select('section').showModal();
}

function activityMeta(activity) {
  return [activity.type, countryNames.get(activity.country) || activity.country].join(' · ');
}

function displayDate(value) {
  return new Intl.DateTimeFormat('de', {dateStyle:'long', timeZone:'UTC'}).format(new Date(value + 'T00:00:00Z'));
}

function showActivity(activity) {
  openedActivity = activity;
  select('detail-title').textContent = activity.name;
  select('detail-meta').textContent = activityMeta(activity);
  select('detail-status').textContent = '';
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
        completed: false
      };
    });
    if (editing) {
      if (!entries.some(entry => entry.id === editing.id && !entry.completed)) {
        planStatus.textContent = 'Diese Aktivität ist nicht mehr in der Planung.';
        return;
      }
      entries = entries.map(entry => entry.id === editing.id ? updates[0] : entry);
    } else {
      entries.push(...updates);
    }
    localStorage.setItem(storageKey, JSON.stringify(entries));
    select('planner').close();
    if (editing) showActivity(updates[0]);
    else showActivityList(plannedTab);
  } catch {
    planStatus.textContent = 'Die Aktivitäten konnten auf diesem Gerät nicht gespeichert werden.';
  }
});

detail.addEventListener('cancel', event => {
  event.preventDefault();
  detail.close();
  showActivityList(openedActivity.completed ? diaryTab : plannedTab);
});

detail.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  detail.close();
  showActivityList(openedActivity.completed ? diaryTab : plannedTab);
});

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
    localStorage.setItem(storageKey, JSON.stringify(entries));
    detail.close();
    showActivityList(diaryTab);
  } catch {
    completion.checked = false;
    select('detail-status').textContent = 'Die Aktivität konnte nicht ins Tagebuch verschoben werden.';
  }
};
