const travelCurrencies = 'EUR USD GBP CHF CAD AUD NZD JPY CNY HKD SGD INR KRW THB IDR MYR PHP VND TWD NOK SEK DKK ISK PLN CZK HUF RON TRY UAH AED SAR QAR ILS EGP MAD ZAR KES MUR MXN BRL ARS CLP COP PEN CRC GEL AMD ALL RSD BAM MKD'.split(' ');
const currencyNames = new Intl.DisplayNames('de',{type:'currency'});
const currencyRates = new Map();
let homeCurrency = 'EUR';

function populateTravelCurrencies(input,value) {
  input.replaceChildren(...travelCurrencies.map(code => new Option(code+' · '+currencyNames.of(code),code)));
  input.value = travelCurrencies.includes(value) ? value : 'EUR';
}

function moneyAmount(value) {
  let text = (value || '').trim().replace(/[\s\u00a0]/g,'');
  if (text.includes(',') && text.includes('.')) {
    if (text.lastIndexOf(',') > text.lastIndexOf('.')) text = text.replaceAll('.','').replace(',','.');
    else text = text.replaceAll(',','');
  } else if (text.includes(',')) text = text.replace(',','.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replaceAll('.','');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount <= 1e9 ? amount : null;
}

function readTravelPrice(value) {
  const match = (value || '').trim().match(/^(.*?)\s*(EUR|USD|GBP|CHF|[A-Z]{3}|€|\$|£|¥)?$/);
  const symbols = {'€':'EUR','$':'USD','£':'GBP','¥':'JPY'};
  if (!match) return null;
  const amount = moneyAmount(match[1]);
  return amount === null ? null : {amount,currency:symbols[match[2]] || match[2] || 'EUR'};
}

function formatTravelMoney(amount,currency) {
  return new Intl.NumberFormat('de',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
}

async function convertTravelMoney(price,to) {
  if (price.currency === to || price.amount === 0) return price.amount;
  const key = price.currency+'/'+to;
  let cached = currencyRates.get(key);
  if (!cached || cached.expires < Date.now()) {
    const rate = fetch('https://api.frankfurter.dev/v2/rate/'+key,{signal:AbortSignal.timeout(7000)})
      .then(async response => {
        if (!response.ok) throw new Error('Wechselkurs fehlt');
        const result = await response.json();
        if (!Number.isFinite(result.rate) || result.rate <= 0) throw new Error('Ungültiger Wechselkurs');
        return result.rate;
      }).catch(error => {
        if (currencyRates.get(key)?.rate === rate) currencyRates.delete(key);
        throw error;
      });
    cached = {rate,expires:Date.now()+3600000};
    currencyRates.set(key,cached);
  }
  return price.amount * await cached.rate;
}

const budgetRenders = new WeakMap();
async function renderTravelBudget(output,prices,budget,unreadable=0,showBar=false) {
  const version = {};
  budgetRenders.set(output,version);
  const currency = homeCurrency;
  const all = budget ? [...prices,budget] : prices;
  const hasForeign = all.some(price => price.currency !== currency);
  if (hasForeign) output.textContent = 'Wechselkurse werden geladen …';
  const values = await Promise.allSettled(all.map(price => convertTravelMoney(price,currency)));
  if (budgetRenders.get(output) !== version) return;
  const limit = budget ? values.pop() : null;
  const missing = unreadable + values.filter(result => result.status === 'rejected').length;
  const total = values.reduce((sum,result) => sum+(result.status === 'fulfilled' ? result.value : 0),0);
  const target = limit?.status === 'fulfilled' ? ' / '+formatTravelMoney(limit.value,currency) : '';
  const label = (missing ? 'Erfasste Teilsumme' : 'Gesamtkosten')+' · '+(hasForeign ? 'ca. ' : '')+
    formatTravelMoney(total,currency)+target;
  let balance = '';
  let remainingCents;
  if (!missing && limit?.status === 'fulfilled') {
    const cents = Math.round(limit.value*100) - Math.round(total*100);
    remainingCents = cents;
    const difference = (hasForeign ? 'ca. ' : '')+formatTravelMoney(Math.abs(cents)/100,currency);
    balance = cents < 0 ? 'Budget um '+difference+' überschritten.'
      : cents > 0 ? 'Noch '+difference+' übrig.' : 'Budget genau ausgeschöpft.';
  }
  const message = [
    missing ? missing+' Preis'+(missing === 1 ? ' fehlt in der Summe.' : 'e fehlen in der Summe.') : '',
    limit?.status === 'rejected' ? 'Das Budget konnte nicht umgerechnet werden.' : '',
    balance
  ].filter(Boolean).join(' ');
  output.textContent = label+(message ? ' · '+message : '');
  if (showBar && remainingCents !== undefined) {
    const budgetCents = Math.round(limit.value*100);
    const usedCents = Math.round(total*100);
    const percent = budgetCents ? usedCents/budgetCents*100 : usedCents ? 100 : 0;
    const bar = document.createElement('progress');
    bar.className = 'budget-progress';
    bar.classList.toggle('budget-over',remainingCents < 0);
    bar.max = 100;
    bar.value = Math.min(100,percent);
    bar.setAttribute('aria-label','Verbrauchtes Urlaubsbudget');
    bar.setAttribute('aria-valuetext',budgetCents
      ? new Intl.NumberFormat('de',{maximumFractionDigits:1}).format(percent)+' % verbraucht. '+balance
      : balance);
    output.append(bar);
  }
}

function showPriceConversion(output,price) {
  const version = {};
  budgetRenders.set(output,version);
  const currency = homeCurrency;
  output.textContent = '';
  if (!price || price.currency === currency) return;
  output.textContent = 'Wechselkurs wird geladen …';
  convertTravelMoney(price,currency).then(amount => {
    if (budgetRenders.get(output) === version) output.textContent = '≈ '+formatTravelMoney(amount,currency);
  }).catch(() => {
    if (budgetRenders.get(output) === version) output.textContent = 'Wechselkurs gerade nicht verfügbar.';
  });
}
