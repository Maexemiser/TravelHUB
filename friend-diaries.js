const deviceKey = 'travelhub-diary-source';
const activityKey = 'travelhub-activities';

function readDevice() {
  try { return localStorage.getItem(deviceKey); } catch { return null; }
}

function completedEntries(includeDetails) {
  return readActivities().filter(entry => entry.completed).map(entry => {
    const data = {
      name: entry.name,
      country: entry.country,
      type: activityTypeLabel(entry.type),
      date: /^\d{4}-\d{2}-\d{2}$/.test(entry.values?.date) ? entry.values.date : ''
    };
    if (includeDetails) {
      data.values = {};
      for (const key of ['place','startTime','endTime','price','detail','extra']) {
        const value = inputValue(entry, key);
        if (value) data.values[key] = value;
      }
      if (entry.area?.country === entry.country) data.area = entry.area;
    }
    return data;
  });
}

function asDiaryEntry(entry) {
  const values = {...entry.values, date:entry.date};
  const bounds = entry.area;
  const area = bounds && bounds.country === entry.country &&
    [bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isFinite) &&
    bounds.x >= -100 && bounds.x <= 1100 && bounds.y >= -100 && bounds.y <= 576 &&
    bounds.width > 0 && bounds.width <= 1000 && bounds.height > 0 && bounds.height <= 600
      ? bounds : undefined;
  const type = activityTypeLabel(entry.type);
  return {...entry, type:activities.some(([name]) => name === type) ? type : 'Sonstige',
    values, area, completed:true, sharedSummary:!entry.values};
}

export function setupFriendDiaries(client, getProfile) {
  const section = document.getElementById('diary-sharing');
  const button = document.getElementById('diary-share-toggle');
  const status = document.getElementById('diary-share-status');
  const detailSharing = document.getElementById('diary-detail-sharing');
  const detailsButton = document.getElementById('diary-details-toggle');
  const dialog = document.getElementById('friend-diary');
  const diaryStatus = document.getElementById('friend-diary-status');
  const diaryContent = document.getElementById('friend-diary-content');
  let user;
  let source;
  let details = false;
  let ready = false;
  let revision = 0;
  let viewVersion = 0;
  let lastSnapshot;
  let visibleEntries;
  let queue = Promise.resolve();

  function renderSharing(message = '') {
    section.hidden = !client || !user || !getProfile();
    button.disabled = !ready;
    detailSharing.hidden = !source || source !== readDevice();
    detailsButton.disabled = !ready;
    detailsButton.textContent = details ? 'Detailfreigabe beenden' : 'Aktivitätsdetails freigeben';
    button.textContent = source ? 'Freigabe beenden' : 'Tagebuch mit Freunden teilen';
    status.textContent = message || (source && source !== readDevice()
      ? 'Dein Tagebuch wird von einem anderen Browser geteilt.'
      : source ? 'Dein Tagebuch ist für bestätigte Freunde freigegeben.' : '');
  }

  async function accountChanged(nextUser) {
    if (user !== nextUser) {
      user = nextUser;
      ready = false;
      source = undefined;
      details = false;
      lastSnapshot = undefined;
      if (dialog.open) dialog.close();
    }
    const version = ++revision;
    renderSharing();
    if (!client || !user || !getProfile()) return;
    try {
      const {data, error} = await client.rpc('travelhub_diary_options');
      if (version !== revision) return;
      if (error) throw error;
      source = data?.source;
      details = Boolean(data?.details);
      ready = true;
      renderSharing();
      scheduleSync();
    } catch {
      if (version === revision) renderSharing('Die Freigabe konnte nicht geladen werden.');
    }
  }

  function scheduleSync() {
    const owner = user;
    if (!ready || !source || source !== readDevice()) return;
    queue = queue.catch(() => {}).then(async () => {
      if (owner !== user || !source || source !== readDevice() || !ready) return;
      try {
        const entries = completedEntries(details);
        const snapshot = JSON.stringify(entries);
        if (snapshot === lastSnapshot) return;
        const {data, error} = await client.rpc('travelhub_write_diary_v2', {
          device:source, entries, write_mode:'sync', include_details:details
        });
        if (owner !== user) return;
        if (error) throw error;
        if (!data) {
          source = undefined;
          ready = false;
          renderSharing('Die Freigabe wurde geändert. Öffne den Account erneut.');
          return;
        }
        lastSnapshot = snapshot;
        renderSharing();
      } catch {
        if (owner === user) renderSharing('Das geteilte Tagebuch konnte nicht aktualisiert werden.');
      }
    });
  }

  button.onclick = async () => {
    if (!ready || !user) return;
    const owner = user;
    ready = false;
    renderSharing();
    try {
      await queue;
      if (owner !== user) return;
      if (source) {
        const {error} = await client.rpc('travelhub_stop_diary');
        if (error) throw error;
        if (owner !== user) return;
        source = undefined;
        details = false;
        lastSnapshot = undefined;
        ready = true;
        renderSharing('Freigabe beendet.');
      } else {
        const device = readDevice() || crypto.randomUUID();
        localStorage.setItem(deviceKey, device);
        const entries = completedEntries(false);
        const {data, error} = await client.rpc('travelhub_write_diary_v2', {
          device, entries, write_mode:'enable', include_details:false
        });
        if (owner !== user) return;
        if (error || !data) throw error || new Error('Diary source changed');
        source = device;
        lastSnapshot = JSON.stringify(entries);
        ready = true;
        renderSharing();
        scheduleSync();
      }
    } catch {
      if (owner === user) {
        ready = true;
        renderSharing('Die Freigabe konnte nicht geändert werden.');
      }
    }
  };

  detailsButton.onclick = async () => {
    if (!ready || !source || source !== readDevice()) return;
    const owner = user;
    const includeDetails = !details;
    ready = false;
    renderSharing();
    try {
      await queue;
      if (owner !== user) return;
      const entries = completedEntries(includeDetails);
      const {data, error} = await client.rpc('travelhub_write_diary_v2', {
        device:source, entries, write_mode:'change', include_details:includeDetails
      });
      if (owner !== user) return;
      if (error || !data) throw error || new Error('Diary source changed');
      details = includeDetails;
      lastSnapshot = JSON.stringify(entries);
      ready = true;
      renderSharing(details ? 'Aktivitätsdetails freigegeben.' : 'Detailfreigabe beendet.');
      scheduleSync();
    } catch {
      if (owner === user) {
        ready = true;
        renderSharing('Die Detailfreigabe konnte nicht geändert werden.');
      }
    }
  };

  document.addEventListener('travelhub:diary-change', scheduleSync);
  window.addEventListener('storage', event => { if (event.key === activityKey) scheduleSync(); });

  document.addEventListener('travelhub:map-ready', () => {
    if (dialog.open && visibleEntries) renderFriendDiary(visibleEntries);
  });

  async function open(friend) {
    const version = ++viewVersion;
    visibleEntries = undefined;
    document.getElementById('friend-diary-title').textContent = 'Reisetagebuch von @' + friend.username;
    diaryContent.hidden = true;
    diaryStatus.textContent = 'Tagebuch wird geladen …';
    if (!dialog.open) dialog.showModal();
    try {
      const {data, error} = await client.rpc('travelhub_friend_diary', {friendship:friend.request_id});
      if (version !== viewVersion || !dialog.open) return;
      if (error) throw error;
      if (!data?.shared) {
        diaryStatus.textContent = 'Dieses Tagebuch ist nicht freigegeben.';
        return;
      }
      visibleEntries = data.activities;
      renderFriendDiary(visibleEntries);
      diaryStatus.textContent = data.activities.length ? '' : 'In diesem Tagebuch gibt es noch keine abgeschlossenen Aktivitäten.';
      diaryContent.hidden = false;
    } catch {
      if (version === viewVersion && dialog.open) diaryStatus.textContent = 'Das Tagebuch konnte nicht geladen werden.';
    }
  }
  return {accountChanged, open};
}

function renderFriendDiary(entries) {
  const activities = document.getElementById('friend-activities-list');
  const map = document.getElementById('friend-world-map');
  const legend = document.getElementById('friend-map-counts');
  activities.replaceChildren();
  map.replaceChildren();
  legend.replaceChildren();
  const search = document.getElementById('friend-country-search');
  const results = document.getElementById('friend-country-results');
  search.value = '';
  results.replaceChildren();
  const diaryEntries = entries.map(asDiaryEntry);
  const openCountry = country => openCountryActivities(country, diaryEntries);
  function showSearchResults() {
    results.replaceChildren();
    const query = searchKey(search.value.trim());
    if (!query) return;
    const matches = land.filter(country => country.search.includes(query)).slice(0,8);
    if (!matches.length) results.textContent = 'Kein Land gefunden.';
    for (const {id,name} of matches) {
      const match = document.createElement('button');
      match.type = 'button';
      match.textContent = name;
      match.onclick = () => openCountry(id);
      results.append(match);
    }
  }
  search.oninput = showSearchResults;
  search.onkeydown = event => {
    if (event.key === 'Enter') results.querySelector('button')?.click();
  };
  const counts = new Map();
  for (const entry of [...diaryEntries].sort((a,b) => (b.date || '').localeCompare(a.date || ''))) {
    counts.set(entry.country, (counts.get(entry.country) || 0) + 1);
    const row = document.createElement('li');
    const name = document.createElement('strong');
    const meta = document.createElement('span');
    name.textContent = entry.name;
    const date = entry.date ? new Date(entry.date + 'T00:00:00Z') : null;
    const formatted = date && Number.isFinite(date.valueOf())
      ? new Intl.DateTimeFormat('de',{dateStyle:'medium',timeZone:'UTC'}).format(date) : '';
    meta.textContent = [activityTypeLabel(entry.type), countryNames.get(entry.country) || entry.country, formatted].filter(Boolean).join(' · ');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'friend-activity-entry';
    open.append(name, meta);
    open.onclick = () => showActivity(entry);
    row.append(open);
    activities.append(row);
  }
  const world = document.querySelector('#map svg');
  if (world) {
    const svg = world.cloneNode(true);
    svg.removeAttribute('preserveAspectRatio');
    for (const path of svg.querySelectorAll('.country')) {
      path.classList.remove('selected');
      path.onclick = () => openCountry(path.dataset.country);
    }
    map.append(svg);
  }
  for (const [country,count] of [...counts].sort((a,b) =>
    (countryNames.get(a[0]) || a[0]).localeCompare(countryNames.get(b[0]) || b[0],'de'))) {
    const label = (countryNames.get(country) || country) + ': ' + count;
    const item = document.createElement('li');
    const countryButton = document.createElement('button');
    countryButton.type = 'button';
    countryButton.textContent = label;
    countryButton.onclick = () => openCountry(country);
    item.append(countryButton);
    legend.append(item);
    const path = countryPaths.get(country);
    if (!world || !path) continue;
    const marked = path.cloneNode(true);
    marked.classList.add('selected');
    marked.onclick = () => openCountry(country);
    map.querySelector('svg').append(marked);
    const box = countryBounds(path);
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'friend-country-count';
    badge.setAttribute('aria-label',label);
    badge.onclick = () => openCountry(country);
    badge.title = label;
    badge.textContent = count;
    badge.style.left = (box.x + box.width / 2) / 10 + '%';
    badge.style.top = (box.y + box.height / 2) / 4.76 + '%';
    map.append(badge);
  }
}
