const deviceKey = 'travelhub-diary-source';
const activityKey = 'travelhub-activities';

function readDevice() {
  try { return localStorage.getItem(deviceKey); } catch { return null; }
}

function completedEntries() {
  return readActivities().filter(entry => entry.completed).map(entry => ({
    name: entry.name,
    country: entry.country,
    type: entry.type,
    date: /^\d{4}-\d{2}-\d{2}$/.test(entry.values?.date) ? entry.values.date : ''
  }));
}

export function setupFriendDiaries(client, getProfile) {
  const section = document.getElementById('diary-sharing');
  const button = document.getElementById('diary-share-toggle');
  const status = document.getElementById('diary-share-status');
  const dialog = document.getElementById('friend-diary');
  const diaryStatus = document.getElementById('friend-diary-status');
  const diaryContent = document.getElementById('friend-diary-content');
  let user;
  let source;
  let ready = false;
  let revision = 0;
  let viewVersion = 0;
  let lastSnapshot;
  let visibleEntries;
  let queue = Promise.resolve();

  function renderSharing(message = '') {
    section.hidden = !client || !user || !getProfile();
    button.disabled = !ready;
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
      lastSnapshot = undefined;
      if (dialog.open) dialog.close();
    }
    const version = ++revision;
    renderSharing();
    if (!client || !user || !getProfile()) return;
    try {
      const {data, error} = await client.rpc('travelhub_diary_state');
      if (version !== revision) return;
      if (error) throw error;
      source = data;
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
        const entries = completedEntries();
        const snapshot = JSON.stringify(entries);
        if (snapshot === lastSnapshot) return;
        const {data, error} = await client.rpc('travelhub_write_diary', {
          device:source, entries, enable_share:false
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
        lastSnapshot = undefined;
        ready = true;
        renderSharing('Freigabe beendet.');
      } else {
        const device = readDevice() || crypto.randomUUID();
        localStorage.setItem(deviceKey, device);
        const entries = completedEntries();
        const {data, error} = await client.rpc('travelhub_write_diary', {
          device, entries, enable_share:true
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
  const counts = new Map();
  for (const entry of [...entries].sort((a,b) => (b.date || '').localeCompare(a.date || ''))) {
    counts.set(entry.country, (counts.get(entry.country) || 0) + 1);
    const row = document.createElement('li');
    const name = document.createElement('strong');
    const meta = document.createElement('span');
    name.textContent = entry.name;
    const date = entry.date ? new Date(entry.date + 'T00:00:00Z') : null;
    const formatted = date && Number.isFinite(date.valueOf())
      ? new Intl.DateTimeFormat('de',{dateStyle:'medium',timeZone:'UTC'}).format(date) : '';
    meta.textContent = [entry.type, countryNames.get(entry.country) || entry.country, formatted].filter(Boolean).join(' · ');
    row.append(name, meta);
    activities.append(row);
  }
  const world = document.querySelector('#map svg');
  if (world) {
    const svg = world.cloneNode(true);
    for (const path of svg.querySelectorAll('.selected')) path.classList.remove('selected');
    map.append(svg);
  }
  for (const [country,count] of [...counts].sort((a,b) =>
    (countryNames.get(a[0]) || a[0]).localeCompare(countryNames.get(b[0]) || b[0],'de'))) {
    const label = (countryNames.get(country) || country) + ': ' + count;
    const item = document.createElement('li');
    item.textContent = label;
    legend.append(item);
    const path = countryPaths.get(country);
    if (!world || !path) continue;
    const marked = path.cloneNode(true);
    marked.classList.add('selected');
    map.querySelector('svg').append(marked);
    const box = countryBounds(path);
    const badge = document.createElement('span');
    badge.className = 'friend-country-count';
    badge.setAttribute('aria-hidden','true');
    badge.title = label;
    badge.textContent = count;
    badge.style.left = (box.x + box.width / 2) / 10 + '%';
    badge.style.top = (box.y + box.height / 2) / 4.76 + '%';
    map.append(badge);
  }
}
