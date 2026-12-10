function createLocationEditor(step, activity) {
  const block = document.createElement('section');
  block.className = 'step-locations';
  const actions = document.createElement('div');
  actions.className = 'plan-actions';
  const stopList = document.createElement('div');
  stopList.className = 'location-stops';
  const preview = document.createElement('div');
  preview.className = 'location-preview';
  preview.hidden = true;
  const connectField = document.createElement('label');
  connectField.className = 'route-connect';
  const connect = document.createElement('input');
  connect.type = 'checkbox';
  connect.checked = Boolean(activity?.connectLocations);
  const connectLabel = document.createTextNode('');
  connectField.append(connect,connectLabel);
  connectField.hidden = true;
  const status = document.createElement('p');
  status.className = 'route-status';
  status.setAttribute('role','status');
  const summary = document.createElement('div');
  summary.className = 'road-summary';
  const stops = [];
  let requestedKey;
  let road = activity?.roadRoute;
  let roadMessage = '';
  let pendingRoute;
  const isRoadtrip = () => step.type.value === 'Roadtrip';
  const filledRows = () => [primary,...stops].filter(row => row?.input.value.trim());
  let primary;

  function locations() {
    return [primary,...stops].filter(row => row?.point).map(row => row.point);
  }

  function render() {
    const points = locations();
    const driving = isRoadtrip();
    connectLabel.data = driving ? 'Stopps über Straßen verbinden' : 'Stopps mit einer Linie verbinden';
    const key = driving && connect.checked && points.length >= 2 && points.length === filledRows().length
      ? roadRouteKey(points) : undefined;
    if (key !== requestedKey) {
      requestedKey = key;
      roadMessage = '';
      if (key && (road?.key !== key || !road.legs)) {
        roadMessage = 'Straßenroute wird berechnet …';
        pendingRoute = fetchRoadRoute(points).then(route => {
          if (requestedKey !== key) return;
          road = route || undefined;
          roadMessage = route ? '' : 'Keine durchgehende Straßenroute für diese Stopps gefunden.';
        }).catch(() => {
          if (requestedKey === key) roadMessage = 'Straßenrouting gerade nicht erreichbar. Erneut aktivieren, um es noch einmal zu versuchen.';
        }).then(() => {if (requestedKey === key) render();});
      }
    }
    const geometry = key && road?.key === key ? road.coordinates : undefined;
    status.textContent = roadMessage || (driving && connect.checked && points.length !== filledRows().length
      ? 'Wähle für jeden eingegebenen Stopp einen Ort, damit er in die Straßenroute aufgenommen wird.' : '');
    showRoadSummary(summary,points,key && road?.key === key ? road : undefined);
    preview.hidden = !points.length;
    connectField.hidden = !stops.length;
    preview.replaceChildren();
    if (!points.length) return;
    const country = step.country.value || points[0].country;
    const map = createCountryMap(country,1.8,points.map(projectPlace));
    if (!map) return;
    drawMarking(map.rect,step.area?.country === country ? step.area : undefined);
    drawPlaceRoute(map.svg,points,connect.checked && (!driving || Boolean(geometry)),geometry);
    preview.append(map.svg);
  }
  connect.onchange = render;

  function locationRow(input, countryInput, initial) {
    const country = () => countryInput.value;
    const feedback = document.createElement('div');
    feedback.className = 'place-results';
    feedback.setAttribute('aria-live','polite');
    let revision = 0;
    let lastQuery;
    let pending;
    let timer;
    const row = {input,country,feedback,point:initial,search};

    function pick(place) {
      clearTimeout(timer);
      ++revision;
      const inferredCountry = !countryInput.value && place.country;
      if (inferredCountry) countryInput.value = inferredCountry;
      const {population, ...point} = place;
      row.point = point;
      lastQuery = country() + ':' + input.value.trim();
      feedback.textContent = place.label || place.name;
      if (inferredCountry) countryInput.dispatchEvent(new Event('change'));
      render();
    }

    async function search() {
      clearTimeout(timer);
      const term = input.value.trim();
      const code = country();
      const signature = code + ':' + term;
      if (lastQuery === signature) return pending;
      lastQuery = signature;
      const request = ++revision;
      row.point = undefined;
      render();
      feedback.replaceChildren();
      if (term.length < 2) return;
      feedback.textContent = 'Ort wird gesucht …';
      pending = (async () => {
        try {
          const results = await findPlaces(term,code);
          if (revision !== request) return;
          const exact = results.filter(place => searchKey(place.name) === searchKey(term));
          const cities = exact.filter(place => place.population > 0);
          const identified = exact.length === 1 ? exact[0] : cities.length === 1 ? cities[0] : undefined;
          if (identified || results.length === 1) {
            pick(identified || results[0]);
            return;
          }
          feedback.replaceChildren();
          if (!results.length) feedback.textContent = 'Kein Ort gefunden. Du kannst einen Bereich auf der Karte markieren.';
          else {
            for (const result of results) feedback.append(planAction(result.label || result.name,() => pick(result)));
          }
        } catch {
          if (revision !== request) return;
          lastQuery = undefined;
          feedback.textContent = 'Ortssuche gerade nicht verfügbar.';
        }
      })();
      return pending;
    }

    input.addEventListener('change',search);
    input.addEventListener('keydown',event => {
      if (event.key === 'Enter') {event.preventDefault();search();}
    });
    input.addEventListener('input',() => {
      ++revision;
      lastQuery = undefined;
      row.point = undefined;
      feedback.replaceChildren();
      render();
      clearTimeout(timer);
      if (input.value.trim().length >= 2) timer = setTimeout(search,350);
    });
    if (initial) pick(initial);
    return row;
  }

  function addStop(initial) {
    const row = document.createElement('div');
    row.className = 'location-stop plan-fields';
    const chosen = initial?.country || (!stops.length && step.origin.value) || step.country.value;
    const country = trackCountry(countryField('Land des Stopps',chosen),chosen);
    const place = planField('Weiterer Ort','text',initial?.text || initial?.name);
    const location = locationRow(place.input,country.input,initial?.point);
    location.row = row;
    location.countryInput = country.input;
    country.input.onchange = location.search;
    const remove = planAction('Stopp entfernen',() => {
      stops.splice(stops.indexOf(location),1);
      row.remove();
      render();
    });
    location.feedback.classList.add('full-field');
    row.append(country.wrapper,place.wrapper,location.feedback,remove);
    stops.push(location);
    stopList.append(row);
    render();
  }

  actions.append(planAction('Weiteren Ort hinzufügen',() => addStop()),connectField);
  block.append(actions,stopList,status,preview,summary);
  const old = activity?.locations || [];
  const main = old.find(entry => entry.primary);
  for (const entry of old.filter(entry => !entry.primary)) addStop(entry);
  return {
    block, render,
    renderPrimary(input) {
      const existing = primary ? primary.point : main?.point;
      primary = locationRow(input,step.country,existing);
      input.parentElement.after(primary.feedback);
      render();
    },
    countryChanged() { primary?.search();render(); },
    async resolve() {
      await Promise.all([primary,...stops].map(row => row?.search()));
      render();
      if (requestedKey) await pendingRoute;
    },
    data() {
      return {
        locations:[
          ...(primary?.input.value.trim() ? [{primary:true,text:primary.input.value.trim(),country:step.country.value,point:primary.point}] : []),
          ...stops.filter(row => row.input.value.trim()).map(row => ({
            text:row.input.value.trim(),country:row.countryInput.value,point:row.point
          }))
        ],
        roadRoute:requestedKey && road?.key === requestedKey ? road : undefined,
        connectLocations:connect.checked
      };
    }
  };
}

function activityLocations(activity) {
  return (activity.locations || []).flatMap(location => {
    const point = location.point;
    return point && Number.isFinite(point.lat) && Number.isFinite(point.lon) ? [point] : [];
  });
}
