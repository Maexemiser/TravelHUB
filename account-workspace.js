const accountWorkspace = (() => {
  const marker = 'travelhub-local-import-owner';
  const fallback = 'travelhub-guest-records-v1';
  const prefix = 'travelhub-account-records-v1:';
  const section = select('workspace-sync');
  const status = select('workspace-sync-status');
  const keep = select('workspace-keep-local');
  const discard = select('workspace-use-cloud');
  let session;

  function clean(value) { return JSON.parse(JSON.stringify(value)); }
  function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  function equal(a,b) { return canonical(a ?? null) === canonical(b ?? null); }
  function key(record) { return record.kind + ':' + record.id; }
  function fromStorage(name, defaultValue) {
    const raw = localStorage.getItem(name);
    return raw ? JSON.parse(raw) : defaultValue;
  }
  function stateFor(owner) { return fromStorage(prefix + owner,{server:{},pending:{}}); }
  function save(current, state) { localStorage.setItem(prefix + current.owner,JSON.stringify(state)); }
  function records(state, kind) {
    return Object.values({...state.server,...state.pending})
      .filter(record => record.kind === kind && record.data !== null).map(record => record.data);
  }
  function notify(remote = false) {
    document.dispatchEvent(new Event('travelhub:diary-change'));
    if (remote) document.dispatchEvent(new Event('travelhub:workspace-change'));
  }

  function read(kind) {
    if (session) return records(stateFor(session.owner),kind);
    if (localStorage.getItem(marker)) return fromStorage(fallback,{})[kind] || [];
    return null;
  }

  function write(kind, entries) {
    const current = session;
    if (!current) {
      if (!localStorage.getItem(marker)) return false;
      const guest = fromStorage(fallback,{});
      guest[kind] = entries;
      localStorage.setItem(fallback,JSON.stringify(guest));
      return true;
    }
    const state = stateFor(current.owner);
    const previous = new Map(records(state,kind).map(entry => [entry.id,entry]));
    const following = new Map(entries.map(entry => [entry.id,clean(entry)]));
    for (const id of new Set([...previous.keys(),...following.keys()])) {
      const data = following.get(id) ?? null;
      if (equal(previous.get(id),data)) continue;
      const recordKey = kind + ':' + id;
      const old = state.pending[recordKey];
      state.pending[recordKey] = {
        kind,id,data,expected:old ? old.expected : state.server[recordKey]?.version ?? null,
        token:crypto.randomUUID()
      };
    }
    save(current,state);
    sync();
    return true;
  }

  function importOnConnect(current) {
    const importedOwner = localStorage.getItem(marker);
    if (importedOwner && importedOwner !== current.owner) return;
    const visits = readLocalVisits();
    if (importedOwner && !visits.length) return;
    const state = stateFor(current.owner);
    const groups = importedOwner ? [] : [['activity',readLocalActivities()],['book',readLocalTravelBooks()]];
    groups.push(['visit',visits]);
    for (const [kind,entries] of groups) {
      for (const data of entries) {
        const record = {kind,id:data.id,data:clean(data),expected:null,token:crypto.randomUUID()};
        if (!state.pending[key(record)] && !state.server[key(record)]) state.pending[key(record)] = record;
      }
    }
    save(current,state);
    localStorage.setItem(marker,current.owner);
    if (visits.length) localStorage.removeItem(manualVisitsKey);
  }

  function render(message = '') {
    section.hidden = !session;
    if (!session) return;
    const {pending} = stateFor(session.owner);
    const conflicts = Object.values(pending).filter(record => record.conflict).length;
    keep.hidden = discard.hidden = !conflicts;
    status.textContent = conflicts
      ? conflicts + (conflicts === 1 ? ' Eintrag wurde auf einem anderen Gerät ebenfalls geändert.' : ' Einträge wurden auf einem anderen Gerät ebenfalls geändert.')
      : message || (Object.keys(pending).length ? 'Änderungen warten auf Synchronisierung.' : 'Geräte sind synchronisiert.');
  }

  function connect(client,owner) {
    if (session?.owner === owner) return;
    session = owner ? {owner,client,running:null} : undefined;
    if (session) {
      try { importOnConnect(session); } catch { render('Lokale Einträge konnten nicht übernommen werden.'); }
      sync();
    } else render();
    notify(true);
  }

  async function synchronize(current) {
    const {client,owner} = current;
    const remote = await client.rpc('travelhub_my_records');
    if (current !== session) return false;
    if (remote.error) throw remote.error;
    const state = stateFor(owner);
    const server = Object.fromEntries(remote.data.map(record => [key(record),record]));
    const changed = !equal(state.server,server);
    state.server = server;
    for (const record of Object.values(state.pending)) {
      const remoteRecord = server[key(record)];
      if (equal(record.data,remoteRecord?.data)) delete state.pending[key(record)];
      else record.conflict = record.expected !== (remoteRecord?.version ?? null);
    }
    save(current,state);
    if (changed) notify(true);
    const outgoing = Object.values(state.pending).filter(record => !record.conflict).slice(0,40);
    if (!outgoing.length) return false;
    const {data,error} = await client.rpc('travelhub_save_records',{
      actor:owner, changes:outgoing.map(({kind,id,data,expected}) => ({kind,id,data,expected}))
    });
    if (current !== session) return false;
    if (error) throw error;
    const latest = stateFor(owner);
    const accepted = new Map(data.map(record => [key(record),record.version]));
    for (const record of outgoing) {
      const recordKey = key(record);
      const version = accepted.get(recordKey);
      if (version === undefined) continue;
      latest.server[recordKey] = {kind:record.kind,id:record.id,version,data:record.data};
      const pending = latest.pending[recordKey];
      if (pending?.token === record.token) delete latest.pending[recordKey];
      else if (pending?.expected === record.expected) pending.expected = version;
    }
    save(current,latest);
    return true;
  }

  function sync() {
    const current = session;
    if (!current || current.running) return current?.running;
    current.running = (async () => {
      try {
        render('Synchronisierung läuft …');
        for (let batch=0;batch<12 && current===session;batch++) {
          if (!await synchronize(current)) break;
        }
        if (current===session) render();
      } catch {
        if (current===session) render('Synchronisierung gerade nicht möglich. Änderungen bleiben auf diesem Gerät gespeichert.');
      } finally {
        current.running = null;
      }
    })();
    return current.running;
  }

  function resolve(useLocal) {
    if (!session) return;
    const state = stateFor(session.owner);
    for (const [recordKey,record] of Object.entries(state.pending)) {
      if (!record.conflict) continue;
      if (useLocal) {
        record.conflict = false;
        record.expected = state.server[recordKey]?.version ?? null;
      } else delete state.pending[recordKey];
    }
    save(session,state);
    notify(true);
    sync();
  }
  select('workspace-sync-now').onclick = sync;
  keep.onclick = () => resolve(true);
  discard.onclick = () => resolve(false);
  window.addEventListener('online',sync);
  document.addEventListener('visibilitychange',() => {if (!document.hidden) sync();});
  window.addEventListener('storage',event => {
    if (session && event.key === prefix + session.owner) {
      notify(true);
      render();
    }
  });
  setInterval(() => {if (!document.hidden) sync();},12000);
  return {read,write,connect,sync,sameRecord:equal};
})();
