const itineraryForm = select('plan-form');
const planSections = select('plan-activities');
const planStatus = select('plan-status');
const journeyFields = select('journey-fields');
const planModes = select('plan-modes');
const addStep = select('add-plan-step');
const modeTitles = {single:'Einzelereignis',combo:'Kombination',vacation:'Urlaub'};
const vacationPhases = [
  ['Startpunkt','Sonstige'], ['Anreise','Flug'], ['Aufenthalt','Aufenthalt'],
  ['Zwischenziel','Sightseeing'], ['Aktivität','Sightseeing'], ['Rückreise','Zug']
];
let activeMode;
let editedActivity;
let journeyInputs;
let journeyNotes;
let planSteps = [];
let budgetField;
let budgetPreview;

function draftPrice(step) {
  const value = step.values.get('price')?.value.trim();
  if (!value) return null;
  const amount = moneyAmount(value);
  return amount === null ? null : {amount,currency:step.priceCurrency.value};
}

function refreshDraftBudget() {
  if (!budgetPreview) return;
  const amount = moneyAmount(budgetField.value);
  const prices = planSteps.map(draftPrice).filter(Boolean);
  const missing = planSteps.filter(step => step.values.get('price')?.value.trim()).length-prices.length;
  renderTravelBudget(budgetPreview,prices,amount === null ? null : {amount,currency:homeCurrency},missing);
}

function bindMoneyInput(input) {
  input.inputMode = 'decimal';
  input.placeholder = '0,00';
  input.addEventListener('input',() => {
    input.setCustomValidity(!input.value.trim() || moneyAmount(input.value) !== null ? '' : 'Gib einen gültigen Betrag ein, zum Beispiel 49,90.');
  });
}

function planField(label, type = 'text', value = '') {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  input.value = value || '';
  wrapper.append(input);
  return {wrapper,input};
}

function selectField(label, options, value, placeholder) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement('select');
  if (placeholder) input.add(new Option(placeholder,''));
  for (const [title,key] of options) input.add(new Option(title,key));
  input.value = value || (placeholder ? '' : options[0]?.[1]) || '';
  wrapper.append(input);
  return {wrapper,input};
}

function countryField(label, value, required = false) {
  const countries = land.map(({name,id}) => [name,id]);
  const field = selectField(label, countries, value, required ? 'Land wählen' : 'Optional');
  field.input.required = required;
  return field;
}

function refreshItineraryCountries() {
  for (const input of itineraryForm.querySelectorAll('select[data-country]')) {
    if (input.options.length > 1) continue;
    const value = input.dataset.initial;
    for (const {id,name} of land) input.add(new Option(name,id));
    input.value = value || '';
  }
}
document.addEventListener('travelhub:map-ready', refreshItineraryCountries);

function trackCountry(field, initial) {
  field.input.dataset.country = 'true';
  field.input.dataset.initial = initial || '';
  return field;
}

function planAction(label, action, className = 'secondary') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.className = className;
  button.onclick = action;
  return button;
}

function addPlanStep(activity, phase) {
  const ordinal = planSteps.length + 1;
  const card = document.createElement('fieldset');
  card.className = 'itinerary-step';
  const legend = document.createElement('legend');
  legend.textContent = activeMode === 'single' ? 'Aktivität' : 'Abschnitt ' + ordinal;
  const fields = document.createElement('div');
  fields.className = 'plan-fields';
  const phaseField = selectField('Reiseabschnitt', vacationPhases.map(([label]) => [label,label]), activity?.phase || phase || 'Aktivität');
  const preset = vacationPhases.find(([label]) => label === phase)?.[1];
  const typeField = selectField('Art der Aktivität', activities.map(([label]) => [label,label]), activityTypeLabel(activity?.type) || preset, 'Aktivität wählen');
  typeField.input.required = true;
  typeField.input.disabled = Boolean(activity);
  if (activeMode === 'vacation' || activity?.phase) fields.append(phaseField.wrapper);
  const title = planField('Name der Aktivität','text',activity?.name);
  title.input.required = true;
  title.input.maxLength = 300;
  title.wrapper.className = 'full-field';
  const initialCountry = activity?.country || selectedCountry || '';
  const destination = trackCountry(countryField('Land der Aktivität / Zielland',initialCountry,true),initialCountry);
  const origin = trackCountry(countryField('Startland',activity?.originCountry),activity?.originCountry);
  fields.append(typeField.wrapper,title.wrapper,origin.wrapper,destination.wrapper);
  const step = {card,legend,type:typeField.input,phase:phaseField.input,title:title.input,
    country:destination.input,origin:origin.input,values:new Map(),area:activity?.area,notes:activity?.notes || ''};
  const locationEditor = createLocationEditor(step,activity);
  step.locations = locationEditor;
  const extraFields = document.createElement('div');
  extraFields.className = 'plan-fields full-field';
  const areaButton = planAction('Bereich auf der Karte markieren', () => {
    if (!step.country.reportValidity() || !step.type.reportValidity()) return;
    openAreaPicker(step.country.value, step.values.get('place').value, step.area, area => {
      step.area = area;
      updateArea();
      locationEditor.render();
    });
  });
  const updateArea = () => {
    areaButton.disabled = !step.type.value;
    areaButton.textContent = step.area?.country === step.country.value
      ? 'Markierten Bereich ändern' : 'Bereich auf der Karte markieren';
  };
  function renderDetails(previous) {
    const before = new Map([...step.values].map(([key,input]) => [key,input.value]));
    const previousCurrency = step.priceCurrency?.value;
    step.values.clear();
    extraFields.replaceChildren();
    if (step.type.value) {
      for (const [key,label,type,placeholder] of fieldDefinitions(step.type.value)) {
        const {wrapper,input} = planField(label,type,previous ? inputValue(previous,key) : before.get(key));
        if (placeholder) input.placeholder = placeholder;
        if (key === 'price') {
          const saved = readTravelPrice(input.value);
          if (previous && saved) input.value = String(saved.amount).replace('.',',');
          const currency = selectField('Währung',[],homeCurrency);
          populateTravelCurrencies(currency.input,previousCurrency || saved?.currency || homeCurrency);
          step.priceCurrency = currency.input;
          bindMoneyInput(input);
          const conversion = document.createElement('small');
          conversion.className = 'price-conversion full-field';
          conversion.setAttribute('aria-live','polite');
          const refresh = () => {
            showPriceConversion(conversion,draftPrice(step));
            refreshDraftBudget();
          };
          input.addEventListener('input',refresh);
          currency.input.addEventListener('change',refresh);
          step.values.set(key,input);
          extraFields.append(wrapper,currency.wrapper,conversion);
          refresh();
          continue;
        }
        step.values.set(key,input);
        extraFields.append(wrapper);
      }
      locationEditor.renderPrimary(step.values.get('place'));
    }
    locationEditor.block.hidden = !step.type.value;
    updateArea();
  }
  typeField.input.onchange = () => renderDetails();
  step.country.onchange = () => {updateArea();locationEditor.countryChanged();};
  renderDetails(activity);
  fields.append(extraFields);
  const actions = document.createElement('div');
  actions.className = 'plan-actions';
  actions.append(areaButton);
  if (activeMode !== 'single') {
    actions.append(planAction('Notizen zum Abschnitt', () => openPlanNotes('Notizen zum Abschnitt',step.notes,value => {step.notes = value;})));
    actions.append(planAction('Abschnitt entfernen', () => {
      planSteps = planSteps.filter(item => item !== step);
      card.remove();
      refreshDraftBudget();
      planSteps.forEach((item,index) => { item.legend.textContent = 'Abschnitt ' + (index + 1); });
    }));
  }
  card.append(legend,fields,locationEditor.block,actions);
  planSteps.push(step);
  refreshDraftBudget();
  planSections.append(card);
}

function showPlan(activity) {
  itineraryForm.reset();
  itineraryForm.hidden = !activity;
  planModes.hidden = Boolean(activity);
  select('planner-title').textContent = activity?.completed ? 'Traum bearbeiten'
    : activity ? 'Aktivität bearbeiten' : 'Was möchtest du planen?';
  planSections.replaceChildren();
  journeyFields.replaceChildren();
  journeyNotes = '';
  budgetField = budgetPreview = undefined;
  planSteps = [];
  planStatus.textContent = '';
  editedActivity = activity;
  if (activity) startPlan('single',activity);
}

function startPlan(mode, activity) {
  activeMode = mode;
  select('planner-title').textContent = activity?.completed ? 'Traum bearbeiten'
    : activity ? 'Aktivität bearbeiten' : modeTitles[mode] + ' planen';
  planModes.hidden = true;
  itineraryForm.hidden = false;
  addStep.hidden = mode === 'single';
  journeyInputs = {};
  if (mode !== 'single') {
    const row = document.createElement('div');
    row.className = 'plan-fields';
    const title = planField(mode === 'vacation' ? 'Name des Urlaubs' : 'Name der Kombination');
    title.input.required = true;
    title.input.maxLength = 120;
    title.wrapper.className = 'full-field';
    journeyInputs.title = title.input;
    row.append(title.wrapper);
    if (mode === 'vacation') {
      const start = planField('Startpunkt');
      const finish = planField('Ziel oder Rückkehrort');
      const startDate = planField('Reisebeginn','date');
      const endDate = planField('Reiseende','date');
      Object.assign(journeyInputs,{start:start.input,finish:finish.input,startDate:startDate.input,endDate:endDate.input});
      row.append(start.wrapper,finish.wrapper,startDate.wrapper,endDate.wrapper);
      const budget = planField('Gesamtbudget in '+homeCurrency+' (optional)');
      budgetField = budget.input;
      bindMoneyInput(budgetField);
      budgetField.addEventListener('input',refreshDraftBudget);
      budgetPreview = document.createElement('output');
      budgetPreview.className = 'budget-summary full-field';
      budgetPreview.setAttribute('aria-live','polite');
      row.append(budget.wrapper,budgetPreview);
      refreshDraftBudget();
    }
    journeyFields.append(row);
  }
  if (mode === 'vacation') {
    const seeds = ['Startpunkt','Anreise','Aufenthalt','Aktivität'];
    for (const phase of seeds) addPlanStep(undefined,phase);
  } else {
    addPlanStep(activity);
    if (mode === 'combo') addPlanStep();
  }
}
for (const button of planModes.querySelectorAll('button')) button.onclick = () => startPlan(button.dataset.mode);
addStep.onclick = () => {
  addPlanStep();
  planSteps.at(-1).title.focus();
};
select('journey-notes').onclick = () => {
  if (activeMode === 'single') {
    const step = planSteps[0];
    openPlanNotes('Notizen zur Aktivität',step.notes,value => {step.notes = value;});
  } else {
    openPlanNotes('Notizen zur Reise',journeyNotes,value => {journeyNotes = value;});
  }
};

itineraryForm.addEventListener('submit', async event => {
  event.preventDefault();
  const minimum = activeMode === 'combo' ? 2 : 1;
  if (planSteps.length < minimum) {
    planStatus.textContent = minimum === 2 ? 'Eine Kombination braucht mindestens zwei Aktivitäten.' : 'Füge mindestens einen Abschnitt hinzu.';
    return;
  }
  if (planSteps.some(step => !step.title.value.trim()) || (journeyInputs.title && !journeyInputs.title.value.trim())) {
    planStatus.textContent = 'Gib der Reise und allen Abschnitten einen Namen.';
    return;
  }
  if (journeyInputs.startDate?.value && journeyInputs.endDate?.value &&
      journeyInputs.startDate.value > journeyInputs.endDate.value) {
    planStatus.textContent = 'Das Reiseende muss am oder nach dem Reisebeginn liegen.';
    return;
  }
  const saveButton = itineraryForm.querySelector('button[type=submit]');
  if (saveButton.disabled) return;
  saveButton.disabled = true;
  try {
    await Promise.all(planSteps.map(step => step.locations.resolve()));
    let entries = readActivities();
    const budget = budgetField ? moneyAmount(budgetField.value) : null;
    const journey = activeMode === 'single' ? editedActivity?.journey : {
      id:crypto.randomUUID(), mode:activeMode, notes:journeyNotes,
      budget:budget === null ? undefined : {amount:budget,currency:homeCurrency},
      ...Object.fromEntries(Object.entries(journeyInputs).map(([key,input]) => [key,input.value.trim()]))
    };
    const updates = planSteps.map((step,index) => ({
      id:editedActivity?.id || crypto.randomUUID(),
      country:step.country.value, originCountry:step.origin.value,
      type:step.type.value, name:step.title.value.trim(),
      phase:activeMode === 'vacation' || editedActivity?.phase ? step.phase.value : undefined,
      values:Object.fromEntries([...step.values].map(([key,input]) => {
        const price = key === 'price' && draftPrice(step);
        return [key,price ? price.amount.toFixed(2)+' '+price.currency : input.value.trim()];
      })),
      area:step.area?.country === step.country.value ? step.area : undefined,
      notes:step.notes, ...step.locations.data(), journey, order:editedActivity?.order ?? index,
      completed:editedActivity?.completed ?? false
    }));
    if (editedActivity) {
      const latest = entries.find(entry => entry.id === editedActivity.id);
      if (!latest || !accountWorkspace.sameRecord(latest,editedActivity)) {
        planStatus.textContent = 'Dieser Eintrag wurde inzwischen geändert oder gelöscht. Öffne ihn erneut, um die aktuelle Version zu bearbeiten.';
        return;
      }
      entries = entries.map(entry => entry.id === editedActivity.id ? updates[0] : entry);
    } else entries.push(...updates);
    persistActivities(entries);
    select('planner').close();
    if (editedActivity) {
      if (select('travel-book').open) refreshTravelBook();
      showActivity(updates[0]);
    } else showActivityList(plannedTab);
  } catch {
    planStatus.textContent = 'Der Plan konnte auf diesem Gerät nicht gespeichert werden.';
  } finally {
    saveButton.disabled = false;
  }
});

const notesDialog = select('plan-notes');
const notesInput = select('notes-content');
const notesHandle = select('notes-handle');
let notesSave;
let noteOffset = {x:0,y:0};
let noteDrag;
function openPlanNotes(title, value, save) {
  notesSave = save;
  select('plan-notes-title').textContent = title;
  notesInput.value = value;
  notesDialog.showModal();
  notesInput.focus();
}
function foldPlanNotes() {
  notesSave?.(notesInput.value);
  notesDialog.close();
}
select('fold-notes').onclick = foldPlanNotes;
select('save-notes').onclick = foldPlanNotes;
notesInput.oninput = () => notesSave?.(notesInput.value);
notesDialog.addEventListener('cancel',event => {
  event.preventDefault();
  foldPlanNotes();
});
notesHandle.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('button')) return;
  const box = notesDialog.getBoundingClientRect();
  noteDrag = {id:event.pointerId,x:event.clientX,y:event.clientY,box,origin:{...noteOffset}};
  notesHandle.setPointerCapture(event.pointerId);
});
notesHandle.addEventListener('pointermove', event => {
  if (noteDrag?.id !== event.pointerId) return;
  const {box,origin,x,y} = noteDrag;
  noteOffset = {
    x: origin.x + Math.max(8-box.left, Math.min(innerWidth-8-box.right,event.clientX-x)),
    y: origin.y + Math.max(8-box.top, Math.min(innerHeight-8-box.bottom,event.clientY-y))
  };
  notesDialog.style.transform = 'translate(' + noteOffset.x + 'px,' + noteOffset.y + 'px)';
});
notesHandle.addEventListener('lostpointercapture', () => {noteDrag = undefined;});
window.addEventListener('resize', () => {
  noteOffset = {x:0,y:0};
  notesDialog.style.transform = '';
});
