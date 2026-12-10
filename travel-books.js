const travelBookKey = 'travelhub-travel-books';
const bookDialog = select('travel-book');
const bookEditor = select('book-editor');
let currentBook;
let currentPage = 0;
let editBook;

function readTravelBooks() {
  return accountWorkspace.read('book') ?? readLocalTravelBooks();
}

function readLocalTravelBooks() {
  const saved = JSON.parse(localStorage.getItem(travelBookKey) || '[]');
  return Array.isArray(saved) ? saved : [];
}

function travelEntry(title, label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'plan-entry';
  const heading = document.createElement('strong');
  const meta = document.createElement('span');
  heading.textContent = title;
  meta.textContent = label;
  button.append(heading,meta);
  button.onclick = action;
  return button;
}

function entryLabel(entry) {
  return [entry.phase, activityMeta(entry), entry.values?.date && displayDate(entry.values.date)].filter(Boolean).join(' · ');
}

function renderJournalEntries(list, entries, books) {
  const isDiary = select('section-title').textContent === diaryTab;
  const collected = new Set(books.flatMap(book => book.entries));
  for (const book of books) {
    const count = entries.filter(entry => book.entries.includes(entry.id)).length;
    list.append(travelEntry(book.title, 'Reisebuch · ' + count + (count === 1 ? ' Eintrag' : ' Einträge'),
      () => openTravelBook({kind:'book',id:book.id})));
  }
  const groups = new Map();
  for (const entry of entries) {
    if (collected.has(entry.id)) continue;
    if (entry.journey) {
      const group = groups.get(entry.journey.id) || [];
      group.push(entry);
      groups.set(entry.journey.id,group);
      continue;
    }
    const button = travelEntry(entry.name,entryLabel(entry),() => {
      select('section').close();
      showActivity(entry);
    });
    if (isDiary) {
      const row = document.createElement('div');
      row.className = 'dream-row';
      row.append(button,createDreamMenu(entry));
      list.append(row);
    } else list.append(button);
  }
  for (const [id,group] of groups) {
    const {title,mode} = group[0].journey;
    list.append(travelEntry(title, modeTitles[mode] + ' · ' + group.length + (group.length === 1 ? ' Abschnitt' : ' Abschnitte'),
      () => openTravelBook({kind:'journey',id,completed:isDiary})));
  }
}

function openTravelBook(book) {
  currentBook = book;
  currentPage = 0;
  refreshTravelBook();
  if (!bookDialog.open) bookDialog.showModal();
}

function bookData() {
  if (currentBook.shared) return currentBook;
  const all = readActivities();
  if (currentBook.kind === 'book') {
    const book = readTravelBooks().find(entry => entry.id === currentBook.id);
    const entries = book?.entries.flatMap(id => all.filter(entry => entry.completed && entry.id === id)) || [];
    return {title:book?.title || 'Reisebuch',entries,book};
  }
  const entries = all.filter(entry => entry.journey?.id === currentBook.id && (!currentBook.completed || entry.completed))
    .sort((a,b) => a.order - b.order);
  const journey = entries[0]?.journey || all.find(entry => entry.journey?.id === currentBook.id)?.journey;
  return {title:journey?.title || 'Reiseplan',entries,journey};
}

function vacationBudgetEditor(journey) {
  const panel = document.createElement('details');
  panel.className = 'budget-editor';
  const toggle = document.createElement('summary');
  toggle.textContent = journey.budget ? 'Gesamtbudget ändern' : 'Gesamtbudget hinzufügen';
  const form = document.createElement('form');
  const label = document.createElement('label');
  label.textContent = 'Gesamtbudget in '+homeCurrency;
  const input = document.createElement('input');
  input.type = 'text';
  bindMoneyInput(input);
  const hint = document.createElement('small');
  hint.textContent = 'Ein leeres Feld entfernt das Budget.';
  label.append(input,hint);
  const status = document.createElement('p');
  status.setAttribute('role','status');
  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'primary';
  save.textContent = 'Budget speichern';
  const currency = homeCurrency;
  if (journey.budget) {
    input.disabled = save.disabled = true;
    convertTravelMoney(journey.budget,currency).then(amount => {
      input.value = String(Math.round(amount*100)/100).replace('.',',');
      save.disabled = false;
    }).catch(() => {
      status.textContent = 'Das bisherige Budget konnte nicht umgerechnet werden.';
      input.addEventListener('input',() => {save.disabled = !input.value.trim();},{once:true});
    }).finally(() => {input.disabled = false;});
  }
  form.onsubmit = event => {
    event.preventDefault();
    const amount = moneyAmount(input.value);
    if (save.disabled || (amount === null && input.value.trim())) return;
    try {
      const entries = readActivities();
      const trip = entries.filter(entry => entry.journey?.id === journey.id && entry.journey.mode === 'vacation');
      if (!trip.length || trip.some(entry => !accountWorkspace.sameRecord(entry.journey.budget ?? null,journey.budget ?? null))) {
        status.textContent = 'Das Budget wurde inzwischen geändert. Öffne den Urlaub erneut.';
        return;
      }
      const budget = amount === null ? undefined : {amount,currency};
      persistActivities(entries.map(entry => entry.journey?.id === journey.id
        ? {...entry,journey:{...entry.journey,budget}} : entry));
      refreshTravelBook();
      select('travel-book-overview').querySelector('.budget-editor summary')?.focus();
    } catch {
      status.textContent = 'Das Budget konnte nicht gespeichert werden.';
    }
  };
  form.append(label,save,status);
  panel.append(toggle,form);
  return panel;
}

function refreshTravelBook() {
  if (!currentBook) return;
  const {title,entries,book,journey} = bookData();
  const overview = select('travel-book-overview');
  const list = select('book-entries');
  const current = select('book-current');
  overview.replaceChildren();
  list.replaceChildren();
  current.replaceChildren();
  select('travel-book-title').textContent = title;
  select('travel-book-meta').textContent = (journey ? modeTitles[journey.mode] : 'Reisebuch') + ' · ' +
    entries.length + (entries.length === 1 ? ' Eintrag' : ' Einträge');
  select('book-manage').hidden = !book;
  select('book-manage').onclick = () => openBookEditor(book);
  for (const [label,value] of [
    ['Startpunkt',journey?.start], ['Ziel oder Rückkehrort',journey?.finish],
    ['Reisebeginn',journey?.startDate && displayDate(journey.startDate)],
    ['Reiseende',journey?.endDate && displayDate(journey.endDate)], ['Notizen',journey?.notes]
  ]) {
    if (!value) continue;
    const line = document.createElement('p');
    line.className = 'saved-notes';
    const title = document.createElement('strong');
    title.textContent = label + ' ';
    line.append(title,value);
    overview.append(line);
  }
  if (journey?.mode === 'vacation' && !currentBook.shared) {
    const trip = readActivities().filter(entry => entry.journey?.id === currentBook.id);
    const prices = trip.map(entry => readTravelPrice(entry.values?.price)).filter(Boolean);
    const missing = trip.filter(entry => entry.values?.price?.trim()).length-prices.length;
    const output = document.createElement('output');
    output.className = 'budget-summary';
    overview.append(output,vacationBudgetEditor(journey));
    renderTravelBudget(output,prices,journey.budget,missing,true);
  }
  currentPage = Math.max(0,Math.min(currentPage,entries.length - 1));
  select('book-pagination').hidden = !entries.length;
  select('book-page').textContent = (currentPage + 1) + ' / ' + entries.length;
  select('book-prev').disabled = currentPage === 0;
  select('book-next').disabled = currentPage >= entries.length - 1;
  select('book-prev').onclick = () => {currentPage--;refreshTravelBook();};
  select('book-next').onclick = () => {currentPage++;refreshTravelBook();};
  if (entries.length) {
    const entry = entries[currentPage];
    const pageButton = travelEntry(entry.name,entryLabel(entry),() => showActivity(entry));
    pageButton.setAttribute('aria-label','Seite öffnen: ' + entry.name);
    current.append(pageButton);
  } else {
    current.textContent = 'Dieses Buch enthält momentan keine Einträge.';
  }
  for (const [index,entry] of entries.entries()) {
    const label = currentBook.kind === 'book' && entry.journey ? entry.journey.title + ' · ' : '';
    const status = currentBook.kind === 'journey' && entry.completed && !currentBook.completed ? 'Erfüllt · ' : '';
    const button = travelEntry(entry.name,status + label + entryLabel(entry),() => {
      currentPage = index;
      refreshTravelBook();
      showActivity(entry);
    });
    if (entry.completed && !currentBook.shared) {
      const row = document.createElement('div');
      row.className = 'dream-row';
      row.append(button,createDreamMenu(entry));
      list.append(row);
    } else list.append(button);
  }
}

function renderBookDetailPagination(activity) {
  const toolbar = select('book-detail-pagination');
  toolbar.hidden = true;
  if (!bookDialog.open) return;
  const {entries} = bookData();
  const index = entries.findIndex(entry => entry.id === activity.id);
  if (index < 0 || entries.length < 2) return;
  toolbar.hidden = false;
  function turnPage(target) {
    currentPage = target;
    refreshTravelBook();
    showActivity(entries[target]);
  }
  const prev = select('book-detail-prev');
  const next = select('book-detail-next');
  prev.disabled = index === 0;
  next.disabled = index === entries.length - 1;
  prev.onclick = () => turnPage(index - 1);
  next.onclick = () => turnPage(index + 1);
}

bookDialog.addEventListener('close', () => {
  if (currentBook?.shared) {currentBook = undefined;return;}
  const section = select('section-title').textContent;
  if (section === diaryTab || section === plannedTab) showActivityList(section);
});

function openBookEditor(book) {
  editBook = book;
  select('book-editor-title').textContent = book ? 'Reisebuch bearbeiten' : 'Reisebuch erstellen';
  select('book-name').value = book?.title || '';
  select('book-status').textContent = '';
  const choices = select('book-options').querySelector('div');
  choices.replaceChildren();
  const completed = readActivities().filter(entry => entry.completed)
    .sort((a,b) => (a.values?.date || '9999').localeCompare(b.values?.date || '9999'));
  const cohorts = new Map();
  for (const entry of completed) {
    if (entry.journey) {
      const cohort = cohorts.get(entry.journey.id) || [];
      cohort.push(entry);
      cohorts.set(entry.journey.id,cohort);
    }
  }
  if (cohorts.size) {
    const groups = document.createElement('div');
    groups.className = 'plan-actions';
    choices.append(groups);
    for (const cohort of cohorts.values()) {
      const ids = new Set(cohort.map(entry => entry.id));
      groups.append(planAction('Alle aus „' + cohort[0].journey.title + '“', () => {
        for (const checkbox of choices.querySelectorAll('input')) {
          if (ids.has(checkbox.value)) checkbox.checked = true;
        }
      }));
    }
  }
  for (const entry of completed) {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = entry.id;
    checkbox.checked = Boolean(book?.entries.includes(entry.id));
    const description = document.createElement('span');
    description.textContent = entry.name + ' · ' + entryLabel(entry);
    label.append(checkbox,description);
    choices.append(label);
  }
  if (!completed.length) choices.textContent = 'Du hast noch keine abgeschlossenen Aktivitäten.';
  else {
    const help = document.createElement('p');
    help.textContent = 'Ausgewählte Einträge werden in diesem Buch abgelegt.';
    choices.prepend(help);
  }
  bookEditor.showModal();
}

document.addEventListener('travelhub:workspace-change', () => {
  if (bookDialog.open && !select('activity-detail').open && !bookEditor.open) refreshTravelBook();
  if (select('section').open && !bookDialog.open) showActivityList(select('section-title').textContent);
});

select('new-travel-book').onclick = () => openBookEditor();
select('book-form').addEventListener('submit',event => {
  event.preventDefault();
  const title = select('book-name').value.trim();
  if (!title) {
    select('book-status').textContent = 'Gib dem Buch einen Titel.';
    return;
  }
  try {
    const completed = new Set(readActivities().filter(entry => entry.completed).map(entry => entry.id));
    const entries = [...select('book-options').querySelectorAll('input:checked')].map(input => input.value).filter(id => completed.has(id));
    const id = editBook?.id || crypto.randomUUID();
    const existing = readTravelBooks();
    if (editBook && !accountWorkspace.sameRecord(existing.find(book => book.id === id),editBook)) {
      select('book-status').textContent = 'Dieses Buch wurde inzwischen geändert. Öffne es erneut, um die aktuelle Version zu bearbeiten.';
      return;
    }
    const books = existing.map(book => ({...book, entries:book.entries.filter(entry => !entries.includes(entry))}));
    const updated = {id,title,entries};
    const before = books.findIndex(book => book.id === id);
    if (before < 0) books.push(updated);
    else books[before] = updated;
    if (!accountWorkspace.write('book',books)) {
      localStorage.setItem(travelBookKey, JSON.stringify(books));
      document.dispatchEvent(new Event('travelhub:diary-change'));
    }
    bookEditor.close();
    showActivityList(diaryTab);
    openTravelBook({kind:'book',id});
  } catch {
    select('book-status').textContent = 'Das Reisebuch konnte nicht gespeichert werden.';
  }
});
