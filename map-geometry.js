// Unwrap each ring, then split it at the date line before projecting it.
function projectRing(points) {
  function clip(ring, longitude, keep) {
    return ring.flatMap((end, index) => {
      const start = ring[(index + ring.length - 1) % ring.length];
      if (keep(start[0]) === keep(end[0])) return keep(end[0]) ? [end] : [];
      const latitude = start[1] + (end[1] - start[1]) * (longitude - start[0]) / (end[0] - start[0]);
      const crossing = [longitude, latitude];
      return keep(end[0]) ? [crossing, end] : [crossing];
    });
  }

  let previous = points[0][0];
  const ring = points.map(([lon, lat]) => {
    const longitude = lon + 360 * Math.round((previous - lon) / 360);
    previous = longitude;
    return [longitude, lat];
  });
  const longitudes = ring.map(([lon]) => lon);
  const first = Math.floor((Math.min(...longitudes) + 180) / 360);
  const last = Math.floor((Math.max(...longitudes) + 180) / 360);
  const parts = [];
  for (let strip = first; strip <= last; strip++) {
    const west = -180 + strip * 360;
    const east = west + 360;
    const part = clip(clip(ring, west, lon => lon >= west), east, lon => lon <= east);
    if (part.length < 3) continue;
    const coordinates = part.map(([lon, lat]) => {
      return [(lon - west) * 2.7 + 14, (85 - lat) * 2.7 + 12].map(value => value.toFixed(1)).join(',');
    });
    parts.push('M' + coordinates.join('L') + 'Z');
  }
  return parts.join('');
}
