let majorCities;
function loadMajorCities() {
  majorCities ??= fetch('major-cities.json?v=13').then(response => {
    if (!response.ok) throw new Error('Städtedaten fehlen');
    return response.json();
  }).catch(() => ({}));
  return majorCities;
}

async function loadWorldBoundaries() {
  try {
    const response = await fetch('world-50m.json.gz');
    if (!response.ok || !response.body) throw new Error('Kartendaten fehlen');
    return await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
  } catch {
    const response = await fetch('world.json');
    if (!response.ok) throw new Error('Kartendaten fehlen');
    return response.json();
  }
}

function projectPlace({lat,lon}) {
  return {x:(lon+180) * 2.7 + 14,y:(85-lat) * 2.7 + 12};
}

function svgMark(tag,attrs) {
  const shape = document.createElementNS(svgns,tag);
  for (const [key,value] of Object.entries(attrs)) shape.setAttribute(key,value);
  return shape;
}

async function drawMajorCities(svg,country) {
  const cities = (await loadMajorCities())[countryRegions.get(country)] || [];
  const view = svg.viewBox.baseVal;
  const layer = svgMark('g',{class:'major-city-layer','aria-hidden':'true'});
  const font = Math.min(view.width * .021, view.height * .045);
  const mapped = cities.map(([name,lat,lon],index) => ({name,index,...projectPlace({lat,lon})}))
    .filter(({x,y}) => x >= view.x && x <= view.x+view.width && y >= view.y && y <= view.y+view.height);
  const labels = svgMark('g',{});
  for (const right of [false,true]) {
    const side = mapped.filter(({x}) => (x >= view.x+view.width/2) === right).sort((a,b) => a.y-b.y);
    const gap = font * 1.65;
    let previous = view.y + font - gap;
    side.forEach(({name,index,x,y},i) => {
      const row = Math.min(view.y+view.height-font-(side.length-1-i)*gap,Math.max(y,previous+gap));
      const edge = view.x + (right ? view.width-font*.65 : font*.65);
      const width = (name.length + 3) * font * .58;
      const end = right ? edge-width : edge+width;
      previous = row;
      layer.append(svgMark('path',{d:`M${x},${y} L${end},${row}`,class:'major-city-leader'}));
      labels.append(svgMark('circle',{cx:x,cy:y,r:font*.26,class:'major-city-dot'}));
      const label = svgMark('text',{x:edge,y:row+font*.33,'text-anchor':right?'end':'start','font-size':font,class:'major-city-label'});
      label.textContent = `${index+1}. ${name}`;
      labels.append(label);
    });
  }
  layer.append(labels);
  svg.insertBefore(layer,svg.querySelector('.map-marking'));
  return cities.map(([name]) => name);
}

async function findPlaces(value,country) {
  const query = value.trim();
  if (query.length < 2) return [];
  const region = countryRegions.get(country);
  const data = await loadMajorCities();
  const known = region ? [[country,region]] : [...countryRegions];
  const exact = known.flatMap(([id,code]) => (data[code] || []).filter(([name,,,ascii]) =>
    searchKey(name) === searchKey(query) || searchKey(ascii) === searchKey(query)
  ).map(([name,lat,lon]) => ({name,lat,lon,country:id,label:name+' · '+countryNames.get(id)})));
  if (exact.length) return exact;
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({name:query,count:'7',language:'de',...(region ? {countryCode:region} : {})});
  const response = await fetch(url,{signal:AbortSignal.timeout(6000)});
  if (!response.ok) throw new Error('Ortssuche nicht erreichbar');
  const results = (await response.json()).results || [];
  return results.filter(place => Number.isFinite(place.latitude) && Number.isFinite(place.longitude))
    .map(place => ({
      name:place.name,lat:place.latitude,lon:place.longitude,population:place.population,
      country:country || [...countryRegions].find(([,region]) => region === place.country_code)?.[0],
      label:[place.name,place.admin1,place.country].filter(Boolean).join(' · ')
    }));
}

function drawPlaceRoute(svg, locations, connect, road) {
  const view = svg.viewBox.baseVal;
  const points = locations.map(projectPlace);
  const font = view.width * .027;
  const layer = svgMark('g',{class:'place-route-layer','aria-hidden':'true'});
  const line = road ? road.map(([lon,lat]) => projectPlace({lon,lat})) : points;
  if (connect && line.length>1) {
    const coordinate = ({x,y}) => x.toFixed(3)+','+y.toFixed(3);
    const segments = ['M'+coordinate(line[0])];
    for (let i=1;i<line.length;i++) {
      const from=line[i-1], to=line[i];
      if (Math.abs(to.x-from.x)<486) {
        segments.push('L'+coordinate(to));
      } else {
        const east=to.x<from.x;
        const edge=east ? 986 : 14;
        const destination=to.x+(east ? 972 : -972);
        const y=from.y+(to.y-from.y)*(edge-from.x)/(destination-from.x);
        segments.push('L'+coordinate({x:edge,y}));
        segments.push('M'+coordinate({x:east ? 14 : 986,y})+'L'+coordinate(to));
      }
    }
    layer.append(svgMark('path',{d:segments.join(' '),class:road ? 'place-route-line road-route-line' : 'place-route-line'}));
  }
  for (const [index,{x,y}] of points.entries()) {
    const pin = svgMark('g',{transform:'translate('+x+' '+y+') scale('+font+')'});
    pin.append(svgMark('path',{d:'M0 0C-.15-.22-.56-.56-.56-.96a.56.56 0 1 1 1.12 0C.56-.56.15-.22 0 0Z',class:'place-route-pin'}));
    const text=svgMark('text',{x:0,y:-.74,'text-anchor':'middle','font-size':.57,class:'place-route-number'});
    text.textContent = points.length > 1 ? index+1 : '•';
    const title=svgMark('title',{});
    title.textContent=locations[index].name;
    pin.append(text,title);
    layer.append(pin);
  }
  svg.append(layer);
}

const roadRoutes = new Map();
let nextRouteRequest = 0;
function roadRouteKey(points) {
  return points.map(({lon,lat}) => lon.toFixed(5)+','+lat.toFixed(5)).join(';');
}

function fetchRoadRoute(points) {
  const key = roadRouteKey(points);
  if (!roadRoutes.has(key)) {
    const delay = Math.max(0,nextRouteRequest-Date.now());
    nextRouteRequest = Date.now()+delay+1100;
    const pending = new Promise(resolve => setTimeout(resolve,delay)).then(async () => {
      const url = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'+key+
        '?overview=full&geometries=geojson&steps=false&generate_hints=false';
      const response = await fetch(url,{signal:AbortSignal.timeout(10000)});
      const result = await response.json();
      if (['NoRoute','NoSegment'].includes(result.code)) return null;
      const route = result.routes?.[0];
      if (!response.ok || route?.legs?.length !== points.length-1 || !route.geometry?.coordinates?.length) {
        throw new Error('Straßenrouting nicht verfügbar');
      }
      const legs = route.legs.map(({duration,distance}) => ({duration,distance}));
      if (!legs.every(leg => Number.isFinite(leg.duration) && Number.isFinite(leg.distance))) {
        throw new Error('Etappendaten fehlen');
      }
      return {key,coordinates:route.geometry.coordinates,legs};
    }).catch(error => {
      roadRoutes.delete(key);
      throw error;
    });
    if (roadRoutes.size >= 24) roadRoutes.delete(roadRoutes.keys().next().value);
    roadRoutes.set(key,pending);
  }
  return roadRoutes.get(key);
}

function showRoadSummary(container, points, route) {
  container.replaceChildren();
  if (route?.legs?.length !== points.length-1 || !route.legs.length) return;
  const heading = document.createElement('h3');
  heading.textContent = 'Fahrstrecke und geschätzte Fahrzeit';
  const list = document.createElement('ul');
  const number = new Intl.NumberFormat('de-DE',{maximumFractionDigits:1});
  function measure({distance,duration}) {
    const minutes = Math.round(duration / 60);
    const hours = Math.floor(minutes / 60);
    const time = hours ? hours + ' Std. ' + minutes % 60 + ' Min.' : minutes + ' Min.';
    return number.format(distance / 1000) + ' km · ' + time;
  }
  let duration = 0;
  let distance = 0;
  route.legs.forEach((leg,index) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = points[index].name + ' → ' + points[index+1].name;
    const value = document.createElement('span');
    value.textContent = measure(leg);
    item.append(label,value);
    list.append(item);
    duration += leg.duration;
    distance += leg.distance;
  });
  const total = document.createElement('p');
  const label = document.createElement('strong');
  label.textContent = 'Gesamt';
  const value = document.createElement('strong');
  value.textContent = measure({distance,duration});
  total.append(label,value);
  container.append(heading,list,total);
}
