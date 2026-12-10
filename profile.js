const avatars = [
  ['compass','Kompass','🧭'],
  ['crampons','Bergschuh mit Steigeisen','🥾'],
  ['hat','Wanderhut','👒'],
  ['skis','Ski','🎿'],
  ['snowboard','Snowboard','🏂'],
  ['plane','Flugzeug','✈️'],
  ['mountain','Berg','🏔️'],
  ['sun','Sonne','☀️'],
  ['snowflake','Schneeflocke','❄️'],
  ['ship','Schiff','🚢'],
  ['tent','Zelt','⛺'],
  ['backpack','Rucksack','🎒'],
  ['globe','Globus','🌍'],
  ['train','Zug','🚆']
];
const profileForm = document.getElementById('profile-settings');
const choices = document.getElementById('avatar-choices');
const portrait = document.getElementById('profile-avatar');
const headerAvatar = document.getElementById('header-avatar');
const headline = document.getElementById('account-title');
const handle = document.getElementById('account-name');
let selectedAvatar = 'compass';

function paintAvatar(element, id) {
  const [key,,symbol] = avatars.find(([code]) => code === id) || avatars[0];
  element.dataset.avatar = key;
  element.textContent = symbol;
}

function choose(id) {
  selectedAvatar = id || 'compass';
  paintAvatar(portrait, selectedAvatar);
  for (const choice of choices.children) {
    choice.setAttribute('aria-pressed', String(choice.dataset.avatar === selectedAvatar));
  }
}

for (const [id,label] of avatars) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'avatar-choice';
  button.dataset.avatar = id;
  button.setAttribute('aria-label', label);
  button.title = label;
  const symbol = document.createElement('span');
  symbol.className = 'avatar-art';
  symbol.setAttribute('aria-hidden', 'true');
  paintAvatar(symbol,id);
  button.append(symbol);
  button.onclick = () => choose(id);
  choices.append(button);
}

export function renderProfile(record) {
  profileForm.hidden = !record;
  homeCurrency = travelCurrencies.includes(record?.home_currency) ? record.home_currency : 'EUR';
  populateTravelCurrencies(profileForm.elements.home_currency,homeCurrency);
  headline.textContent = record?.display_name || 'Mein Profil';
  handle.hidden = !record;
  handle.textContent = record ? '@' + record.username : '';
  profileForm.elements.display_name.value = record?.display_name || '';
  profileForm.elements.username.value = record?.username || '';
  paintAvatar(headerAvatar, record?.avatar);
  choose(record?.avatar);
}

export function onProfileSubmit(save) {
  profileForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = profileForm.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      await save({
        username:profileForm.elements.username.value.trim(),
        display_name:profileForm.elements.display_name.value.trim(),
        avatar:selectedAvatar,
        home_currency:profileForm.elements.home_currency.value
      });
    } finally {
      button.disabled = false;
    }
  });
}
