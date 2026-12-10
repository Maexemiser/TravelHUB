function countryBounds(path) {
  // Use the largest continuous part for framing countries split by the date line.
  const parts = path.getAttribute('d').slice(1).split('M').map(part => {
    const points = part.replace(/Z$/, '').split('L').map(point => point.split(',').map(Number));
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  });
  return parts.reduce((largest, part) => part.width * part.height > largest.width * largest.height ? part : largest);
}

function createCountryMap(country, aspect, activityPoints = []) {
  const path = countryPaths.get(country);
  const world = select('map').querySelector('svg');
  if (!path || !world) return;
  const svg = world.cloneNode(true);
  svg.removeAttribute('preserveAspectRatio');
  for (const selected of svg.querySelectorAll('.selected')) selected.classList.remove('selected');
  const focus = path.cloneNode(true);
  focus.classList.add('selected');
  svg.append(focus);

  const box = countryBounds(path);
  const width = Math.max(box.width * 1.24, box.height * aspect * 1.24, 16);
  const height = width / aspect;
  const centerX = Math.max(width / 2, Math.min(1000 - width / 2, box.x + box.width / 2));
  const centerY = box.y + box.height / 2;
  const left = Math.min(centerX - width / 2, ...activityPoints.map(point => point.x - width * .09));
  const right = Math.max(centerX + width / 2, ...activityPoints.map(point => point.x + width * .09));
  const top = Math.min(centerY - height / 2, ...activityPoints.map(point => point.y - height * .23));
  const bottom = Math.max(centerY + height / 2, ...activityPoints.map(point => point.y + height * .09));
  const framedWidth = Math.max(right - left, (bottom - top) * aspect);
  const framedHeight = framedWidth / aspect;
  svg.setAttribute('viewBox', [(left + right - framedWidth) / 2, (top + bottom - framedHeight) / 2, framedWidth, framedHeight].join(' '));
  const rect = document.createElementNS(svgns, 'rect');
  rect.classList.add('map-marking');
  svg.append(rect);
  return {svg, focus, rect};
}

function drawMarking(rect, area) {
  rect.style.display = area ? '' : 'none';
  if (!area) return;
  for (const key of ['x', 'y', 'width', 'height']) rect.setAttribute(key, area[key]);
}

function showDiaryMap(activity) {
  const figure = select('detail-map');
  figure.replaceChildren();
  select('activity-detail').classList.toggle('diary-detail', activity.completed);
  const point = activityPoint(activity);
  const frame = point ? [
    {x:activity.area.x, y:activity.area.y},
    {x:activity.area.x + activity.area.width, y:activity.area.y + activity.area.height}
  ] : [];
  const locations = activityLocations(activity);
  frame.push(...locations.map(projectPlace));
  const map = (activity.completed || point || locations.length) && createCountryMap(activity.country, 1, frame);
  select('activity-detail').classList.toggle('diary-detail',Boolean(map));
  figure.hidden = !map;
  if (!map) return;
  const caption = document.createElement('figcaption');
  caption.textContent = countryNames.get(activity.country);
  const wrapper = document.createElement('div');
  wrapper.className = 'diary-map-frame';
  wrapper.append(map.svg);
  drawMarking(map.rect, point && activity.area);
  if (point) {
    map.rect.classList.add('visible-travel-area');
    caption.append(' · Markierter Aktivitätsbereich');
  }
  if (point && !locations.length) {
    const pin = document.createElement('span');
    pin.className = 'activity-pin diary-map-pin';
    pin.setAttribute('aria-hidden', 'true');
    const marker = document.createElement('span');
    marker.textContent = '•';
    pin.append(marker);
    positionActivityPin(pin, map.svg.viewBox.baseVal, point);
    wrapper.append(pin);
  }
  const summary = document.createElement('div');
  summary.className = 'road-summary';
  if (locations.length) {
    const driving = activity.type === 'Roadtrip';
    const road = driving && activity.roadRoute?.key === roadRouteKey(locations) ? activity.roadRoute : undefined;
    drawPlaceRoute(map.svg,locations,activity.connectLocations && (!driving || Boolean(road)),road?.coordinates);
    showRoadSummary(summary,locations,activity.connectLocations ? road : undefined);
    if (driving && activity.connectLocations && !road?.legs && locations.length >= 2 &&
        locations.length === activity.locations.length) {
      const status = document.createElement('span');
      status.textContent = ' · Straßenroute wird berechnet …';
      caption.append(status);
      fetchRoadRoute(locations).then(route => {
        if (!route) {
          status.textContent = ' · Keine durchgehende Straßenroute gefunden.';
          return;
        }
        map.svg.querySelector('.place-route-layer')?.remove();
        drawPlaceRoute(map.svg,locations,true,route.coordinates);
        showRoadSummary(summary,locations,route);
        status.remove();
      }).catch(() => {status.textContent = ' · Straßenrouting gerade nicht erreichbar.';});
    }
    caption.append(' · ' + locations.map(place => place.name).join(' → '));
  }
  drawMajorCities(map.svg,activity.country);
  figure.append(wrapper, caption, summary);
}

function openAreaPicker(country, place, existing, save) {
  const map = createCountryMap(country, 1.55);
  if (!map) return;
  const {svg, focus, rect} = map;
  const dialog = select('area-picker');
  const accept = select('accept-area');
  const clear = select('clear-area');
  const countryName = countryNames.get(country);
  let area = existing?.country === country ? existing : undefined;
  let start;
  let pointer;
  let candidate;
  let changed = false;

  select('area-title').textContent = place ? place + ' · ' + countryName : 'Bereich in ' + countryName + ' markieren';
  select('area-map').replaceChildren(svg);
  drawMajorCities(svg,country);

  function update() {
    drawMarking(rect, candidate || area);
    accept.disabled = !area && !changed;
    clear.disabled = !area;
  }

  function position(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const bounds = svg.viewBox.baseVal;
    return {
      x: Math.max(bounds.x, Math.min(bounds.x + bounds.width, point.x)),
      y: Math.max(bounds.y, Math.min(bounds.y + bounds.height, point.y))
    };
  }

  svg.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || pointer !== undefined) return;
    const point = position(event);
    if (!focus.isPointInFill(new DOMPoint(point.x, point.y))) return;
    start = point;
    pointer = event.pointerId;
    svg.setPointerCapture(pointer);
  });
  svg.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    const end = position(event);
    candidate = {
      country,
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(start.x - end.x),
      height: Math.abs(start.y - end.y)
    };
    update();
  });
  svg.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer) return;
    if (candidate?.width > 0 && candidate.height > 0) {
      area = candidate;
      changed = true;
    }
    candidate = undefined;
    pointer = undefined;
    update();
  });
  svg.addEventListener('lostpointercapture', () => {
    candidate = undefined;
    pointer = undefined;
    update();
  });
  clear.onclick = () => {
    area = undefined;
    changed = true;
    update();
  };
  accept.onclick = () => {
    save(area);
    dialog.close();
  };
  update();
  dialog.showModal();
}
