let majorCities;
function loadMajorCities() {
  majorCities ??= fetch('major-cities.json').then(response => {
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
  const font = view.width * .028;
  const placed = [];
  for (const [name,lat,lon] of cities) {
    const {x,y} = projectPlace({lat,lon});
    if (x < view.x || x > view.x+view.width || y < view.y || y > view.y+view.height) continue;
    const dot = svgMark('circle',{cx:x,cy:y,r:font*.23,class:'major-city-dot'});
    const title = svgMark('title',{});
    title.textContent = name;
    dot.append(title);
    layer.append(dot);
    const width = Math.max(font, name.length * font * .55);
    const offsets = [[font*.42,-font*.28],[-width-font*.42,-font*.28],[font*.42,font],[ -width-font*.42,font]];
    for (const [dx,dy] of offsets) {
      const px=x+dx, py=y+dy;
      if (px<view.x || px+width>view.x+view.width || py-font<view.y || py>view.y+view.height) continue;
      if (placed.some(old => px<old.x+old.width && px+width>old.x && Math.abs(old.y-py)<font*1.1)) continue;
      const label = svgMark('text',{x:px,y:py,'font-size':font,class:'major-city-label'});
      label.textContent = name;
      layer.append(label);
      placed.push({x:px,y:py,width});
      break;
    }
  }
  svg.insertBefore(layer,svg.querySelector('.map-marking'));
  return cities.map(([name]) => name);
}

async function findPlaces(value,country) {
  const query = value.trim();
  if (query.length < 2) return [];
  const region = countryRegions.get(country);
  const known = (await loadMajorCities())[region] || [];
  const exact = known.filter(([name,,,ascii]) => searchKey(name) === searchKey(query) || searchKey(ascii) === searchKey(query));
  if (exact.length) return exact.map(([name,lat,lon]) => ({name,lat,lon,country}));
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({name:query,count:'7',language:'de',...(region ? {countryCode:region} : {})});
  const response = await fetch(url,{signal:AbortSignal.timeout(6000)});
  if (!response.ok) throw new Error('Ortssuche nicht erreichbar');
  const results = (await response.json()).results || [];
  return results.filter(place => Number.isFinite(place.latitude) && Number.isFinite(place.longitude))
    .map(place => ({
      name:place.name,lat:place.latitude,lon:place.longitude,
      country:country || [...countryRegions].find(([,region]) => region === place.country_code)?.[0],
      label:[place.name,place.admin1,place.country].filter(Boolean).join(' · ')
    }));
}

function drawPlaceRoute(svg, locations, connect) {
  const view = svg.viewBox.baseVal;
  const points = locations.map(projectPlace);
  const font = view.width * .027;
  const layer = svgMark('g',{class:'place-route-layer','aria-hidden':'true'});
  if (connect && points.length>1) {
    const segments = [];
    for (let i=1;i<points.length;i++) {
      const from=points[i-1], to=points[i];
      if (Math.abs(to.x-from.x)<486) {
        segments.push('M'+from.x+','+from.y+'L'+to.x+','+to.y);
      } else {
        const east=to.x<from.x;
        const edge=east ? 986 : 14;
        const destination=to.x+(east ? 972 : -972);
        const y=from.y+(to.y-from.y)*(edge-from.x)/(destination-from.x);
        segments.push('M'+from.x+','+from.y+'L'+edge+','+y);
        segments.push('M'+(east ? 14 : 986)+','+y+'L'+to.x+','+to.y);
      }
    }
    layer.append(svgMark('path',{d:segments.join(' '),class:'place-route-line'}));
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
