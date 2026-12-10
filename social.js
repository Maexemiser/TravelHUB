import {renderProfile, onProfileSubmit} from './profile.js?v=29';
import {setupFriendDiaries} from './friend-diaries.js?v=27';
import {supabaseUrl, supabasePublishableKey} from './supabase-config.js';

const byId = id => document.getElementById(id);
const accountDialog = byId('account-dialog');
const friendsDialog = byId('friends-dialog');
const authForm = byId('auth-form');
const profileForm = byId('profile-form');
const accountStatus = byId('account-status');
const friendsStatus = byId('friends-status');
const friendsButton = document.querySelector('[data-section="Freunde"]');
const searchForm = byId('friend-search');
const searchResult = byId('friend-search-result');
const configReady = /^https:\/\/[a-z\d-]+\.supabase\.co\/?$/.test(supabaseUrl)
  && supabasePublishableKey.startsWith('sb_publishable_');
const client = configReady && globalThis.supabase?.createClient(supabaseUrl, supabasePublishableKey, {
  auth: {storageKey:'travelhub-supabase-auth'}
});
const diaries = setupFriendDiaries(client, () => profile);
let userId;
let profile;
let profileRecord;
let registering = false;
let accountVersion = 0;
let listVersion = 0;
let initialLoad;
let profileLoadFailed = false;
let friendEntries = [];
let renderedFriendEntries;

function setSignup(active) {
  registering = active;
  const password = authForm.elements.password;
  password.autocomplete = active ? 'new-password' : 'current-password';
  password.minLength = active ? 12 : 1;
  authForm.querySelector('button[type=submit]').textContent = active ? 'Registrieren' : 'Anmelden';
  byId('toggle-signup').textContent = active ? 'Zur Anmeldung' : 'Konto erstellen';
}
byId('toggle-signup').onclick = () => {
  setSignup(!registering);
  accountStatus.textContent = '';
};

function renderAccount() {
  authForm.hidden = !client || Boolean(userId);
  profileForm.hidden = !userId || Boolean(profile) || profileLoadFailed;
  byId('sign-out').hidden = !userId;
  renderProfile(profileRecord);
}

async function openAccount() {
  accountDialog.showModal();
  accountStatus.textContent = client ? '' : 'Die Kontoanbindung wird eingerichtet.';
  await initialLoad;
  if (userId && !profile && profileLoadFailed) await loadAccount();
  renderAccount();
  diaries.accountChanged(userId);
}
byId('account-button').onclick = openAccount;
byId('friends-account').onclick = () => {
  friendsDialog.close();
  openAccount();
};

function explainAuthError(error) {
  const messages = {
    invalid_credentials: 'E-Mail oder Passwort stimmt nicht.',
    email_not_confirmed: 'Bestätige zuerst deine E-Mail-Adresse über den Link in deinem Postfach.',
    weak_password: 'Bitte wähle ein stärkeres Passwort.',
    over_email_send_rate_limit: 'Warte kurz, bevor du erneut eine Bestätigungs-E-Mail anforderst.',
    email_address_not_authorized: 'Supabase konnte die Bestätigungsmail an diese Adresse nicht senden.',
    signup_disabled: 'Die Registrierung ist derzeit geschlossen.'
  };
  return messages[error?.code] || 'Die Anfrage ist fehlgeschlagen. Bitte versuche es erneut.';
}

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!client) return;
  const data = new FormData(authForm);
  const credentials = {email: data.get('email').trim(), password: data.get('password')};
  const action = registering;
  const buttons = [...authForm.querySelectorAll('button')];
  for (const button of buttons) button.disabled = true;
  accountStatus.textContent = '';
  try {
    const {data: result, error} = action
      ? await client.auth.signUp({...credentials, options:{emailRedirectTo: new URL('./', location.href).href}})
      : await client.auth.signInWithPassword(credentials);
    if (error) {
      accountStatus.textContent = explainAuthError(error);
      return;
    }
    authForm.reset();
    if (action && !result.session) {
      setSignup(false);
      accountStatus.textContent = 'Öffne die Bestätigungs-E-Mail, um die Registrierung abzuschließen.';
    } else {
      await loadAccount(result.session);
    }
  } catch {
    accountStatus.textContent = 'Die Verbindung ist fehlgeschlagen. Bitte versuche es erneut.';
  } finally {
    for (const button of buttons) button.disabled = false;
  }
});

profileForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = profileForm.querySelector('button[type=submit]');
  const username = profileForm.elements.username.value.trim();
  button.disabled = true;
  try {
    const {error} = await client.from('travelhub_profiles').insert({username});
    if (error) {
      accountStatus.textContent = error.code === '23505'
        ? 'Der Benutzername ist bereits vergeben.' : 'Der Benutzername konnte nicht gespeichert werden.';
      return;
    }
    profileForm.reset();
    await loadAccount();
    accountStatus.textContent = 'Benutzername gespeichert.';
  } catch {
    accountStatus.textContent = 'Der Benutzername konnte nicht gespeichert werden.';
  } finally {
    button.disabled = false;
  }
});

onProfileSubmit(async fields => {
  if (!client || !userId || !profile) return;
  const owner = userId;
  accountStatus.textContent = '';
  try {
    const {data, error} = await client.from('travelhub_profiles').update(fields)
      .eq('id', owner).select('username, display_name, avatar, home_currency').single();
    if (owner !== userId) return;
    if (error) {
      accountStatus.textContent = error.code === '23505'
        ? 'Der Benutzername ist bereits vergeben.' : 'Das Profil konnte nicht gespeichert werden.';
      return;
    }
    profile = data.username;
    profileRecord = data;
    renderProfile(profileRecord);
    accountStatus.textContent = 'Profil gespeichert.';
  } catch {
    accountStatus.textContent = 'Das Profil konnte nicht gespeichert werden.';
  }
});

byId('sign-out').onclick = async () => {
  const button = byId('sign-out');
  button.disabled = true;
  try {
    await accountWorkspace.sync();
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) throw error;
    setSignup(false);
    await loadAccount(null);
    accountStatus.textContent = 'Du bist abgemeldet.';
  } catch {
    accountStatus.textContent = 'Abmelden fehlgeschlagen. Bitte versuche es erneut.';
  } finally {
    button.disabled = false;
  }
};

async function loadAccount(session) {
  const version = ++accountVersion;
  try {
    if (session === undefined) {
      const result = await client.auth.getSession();
      if (result.error) throw result.error;
      session = result.data.session;
    }
    if (version !== accountVersion) return;
    const nextUserId = session?.user?.id;
    if (userId !== nextUserId) {
      diaries.accountChanged(undefined);
      friendEntries = [];
      profile = undefined;
      profileRecord = undefined;
    }
    userId = nextUserId;
    accountWorkspace.connect(client,userId);
    profileLoadFailed = false;
    listVersion++;
    if (userId) {
      const {data, error} = await client.from('travelhub_profiles').select('username, display_name, avatar, home_currency').maybeSingle();
      if (version !== accountVersion) return;
      if (error) throw error;
      profile = data?.username;
      profileRecord = data || undefined;
      if (!profile && !accountDialog.open && !friendsDialog.open) accountDialog.showModal();
    }
  } catch {
    if (version !== accountVersion) return;
    profileLoadFailed = Boolean(userId);
    accountStatus.textContent = 'Der Account konnte nicht geladen werden.';
  }
  renderAccount();
  updateFriends();
  diaries.accountChanged(userId);
}

function makeAction(label, action, primary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary ? 'primary' : 'secondary';
  button.textContent = label;
  button.onclick = action;
  return button;
}

function renderFriends(entries) {
  const hasRequests = entries.some(entry => entry.relationship === 'incoming');
  byId('friend-badge').hidden = !hasRequests;
  friendsButton.setAttribute('aria-label', hasRequests ? 'Freunde – offene Freundschaftsanfragen' : 'Freunde');
  if (!friendsDialog.open) return;
  const signature = JSON.stringify(entries);
  if (signature === renderedFriendEntries) return;
  renderedFriendEntries = signature;
  const groups = {
    incoming: byId('incoming-list'),
    friend: byId('friends-list'),
    outgoing: byId('outgoing-list')
  };
  for (const group of Object.values(groups)) group.replaceChildren();
  for (const entry of entries) {
    const row = document.createElement('li');
    if (entry.relationship === 'friend') {
      const openDiary = makeAction('@' + entry.username, () => diaries.open(entry));
      openDiary.className = 'friend-diary-link';
      openDiary.setAttribute('aria-label', 'Reisetagebuch von @' + entry.username + ' öffnen');
      row.append(openDiary);
    } else {
      row.textContent = '@' + entry.username;
    }
    if (entry.relationship === 'incoming') {
      const actions = document.createElement('div');
      actions.className = 'plan-actions';
      for (const [label, accept] of [['Annehmen',true],['Ablehnen',false]]) {
        const button = makeAction(label, async () => {
          for (const control of actions.children) control.disabled = true;
          friendsStatus.textContent = '';
          try {
            const {data, error} = await client.rpc('travelhub_answer_friend', {
              request_id: entry.request_id, accept_request: accept
            });
            if (error) throw error;
            if (data) {
              friendEntries = accept
                ? friendEntries.map(friend => friend.request_id === entry.request_id
                  ? {...friend, relationship:'friend'} : friend)
                : friendEntries.filter(friend => friend.request_id !== entry.request_id);
              renderFriends(friendEntries);
            }
            await updateFriends();
            if (!data) friendsStatus.textContent = 'Diese Anfrage wurde bereits beantwortet.';
          } catch {
            friendsStatus.textContent = 'Die Antwort konnte nicht gespeichert werden.';
            for (const control of actions.children) control.disabled = false;
          }
        }, accept);
        button.setAttribute('aria-label', label + ': @' + entry.username);
        actions.append(button);
      }
      row.append(actions);
    }
    groups[entry.relationship].append(row);
  }
  byId('incoming-section').hidden = !groups.incoming.children.length;
  byId('outgoing-section').hidden = !groups.outgoing.children.length;
  byId('friends-empty').hidden = Boolean(groups.friend.children.length);
}

async function updateFriends() {
  const version = ++listVersion;
  byId('friends-content').hidden = !profile;
  byId('friends-account').hidden = !client || Boolean(profile);
  if (!profile) {
    renderFriends([]);
    if (friendsDialog.open) friendsStatus.textContent = client
      ? 'Melde dich an und wähle einen Benutzernamen, um Freunde hinzuzufügen.'
      : 'Die Freundesfunktion wird eingerichtet.';
    return;
  }
  renderFriends(friendEntries);
  try {
    const {data, error} = await client.rpc('travelhub_friend_list');
    if (version !== listVersion) return;
    if (error) throw error;
    if (friendsDialog.open) friendsStatus.textContent = '';
    friendEntries = data || [];
    renderFriends(friendEntries);
  } catch {
    if (version === listVersion && friendsDialog.open) {
      friendsStatus.textContent = 'Die Freundesliste konnte nicht aktualisiert werden. Öffne den Dialog erneut, um es noch einmal zu versuchen.';
    }
  }
}

friendsButton.addEventListener('click', async () => {
  searchForm.hidden = true;
  searchForm.reset();
  searchResult.replaceChildren();
  friendsStatus.textContent = profile ? 'Freundesliste wird aktualisiert …' : '';
  byId('add-friend').setAttribute('aria-expanded','false');
  friendsDialog.showModal();
  if (profile) {
    byId('friends-content').hidden = false;
    renderFriends(friendEntries);
  }
  await initialLoad;
  await updateFriends();
});

byId('add-friend').onclick = () => {
  searchForm.hidden = !searchForm.hidden;
  byId('add-friend').setAttribute('aria-expanded', String(!searchForm.hidden));
  if (!searchForm.hidden) searchForm.elements.username.focus();
};

searchForm.addEventListener('submit', async event => {
  event.preventDefault();
  const handle = searchForm.elements.username.value.trim().replace(/^@/,'');
  const submit = searchForm.querySelector('button[type=submit]');
  submit.disabled = true;
  searchResult.textContent = 'Suche läuft …';
  try {
    const {data, error} = await client.rpc('travelhub_find_friend', {handle});
    if (error) throw error;
    const match = data[0];
    if (!match) {
      searchResult.textContent = 'Kein Benutzer mit diesem Namen gefunden.';
      return;
    }
    const statuses = {
      incoming: 'Hat dir eine Anfrage geschickt.',
      outgoing: 'Anfrage bereits gesendet.',
      accepted: 'Ihr seid bereits befreundet.',
      declined: 'Die Anfrage wurde beantwortet.'
    };
    searchResult.textContent = '@' + match.username;
    if (match.relationship !== 'none') {
      const status = document.createElement('p');
      status.textContent = statuses[match.relationship];
      searchResult.append(status);
      return;
    }
    const actions = document.createElement('div');
    actions.className = 'plan-actions';
    const button = makeAction('Anfrage senden', async () => {
      button.disabled = true;
      try {
        const reply = await client.rpc('travelhub_request_friend', {handle:match.username});
        if (reply.error) throw reply.error;
        actions.textContent = reply.data ? 'Anfrage gesendet.' : 'Die Anfrage kann derzeit nicht gesendet werden.';
        await updateFriends();
      } catch {
        button.disabled = false;
        friendsStatus.textContent = 'Die Anfrage konnte nicht gesendet werden.';
      }
    }, true);
    actions.append(button);
    searchResult.append(actions);
  } catch {
    searchResult.textContent = 'Die Suche ist fehlgeschlagen.';
  } finally {
    submit.disabled = false;
  }
});

if (client) {
  initialLoad = loadAccount();
  client.auth.onAuthStateChange((event, session) => {
    if ((event === 'SIGNED_IN' && session?.user?.id !== userId) || event === 'SIGNED_OUT') {
      setTimeout(() => loadAccount(session), 0);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && profile) updateFriends();
  });
  setInterval(() => { if (!document.hidden && profile) updateFriends(); }, 15000);
} else {
  renderAccount();
}
