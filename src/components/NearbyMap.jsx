import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const COLORS = { Critical: '#c8102e', Urgent: '#a86800', Routine: '#0f766e' };

// Map of the user's position and nearby requests (for donors) or matched donors (for hospitals)
export default function NearbyMap({ me, alerts = [], donors = [], radiusKm = 25 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    map.current = L.map(el.current, { scrollWheelZoom: false }).setView([me.lat, me.lng], 11);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const g = layer.current;
    g.clearLayers();
    L.circle([me.lat, me.lng], { radius: radiusKm * 1000, color: '#14213d', weight: 1, fillOpacity: 0.04 }).addTo(g);
    L.circleMarker([me.lat, me.lng], { radius: 8, color: '#14213d', fillColor: '#14213d', fillOpacity: 1 }).bindTooltip('You').addTo(g);
    const pts = [[me.lat, me.lng]];

    alerts.forEach((a) => {
      if (a.lat == null || a.lng == null) return;
      const m = L.circleMarker([a.lat, a.lng], { radius: 11, color: '#fff', weight: 2, fillColor: COLORS[a.urgency] || '#c8102e', fillOpacity: 1 }).addTo(g);
      const box = document.createElement('div');
      const title = document.createElement('b'); title.textContent = a.hospitalName;
      const line = document.createElement('div'); line.textContent = `${a.group} · ${a.units} unit(s) · ${a.urgency} · ${a.km.toFixed(1)} km`;
      box.append(title, line);
      m.bindPopup(box);
      pts.push([a.lat, a.lng]);
    });

    donors.forEach((d) => {
      if (d.lat == null || d.lng == null) return;
      const fill = d.response === 'accepted' || d.response === 'donated' ? '#0f766e' : '#c8102e';
      const m = L.circleMarker([d.lat, d.lng], { radius: 10, color: '#fff', weight: 2, fillColor: fill, fillOpacity: 1 }).addTo(g);
      const box = document.createElement('div');
      const title = document.createElement('b'); title.textContent = `${d.name} (${d.group})`;
      const line = document.createElement('div'); line.textContent = `${d.response || 'Alerted'}${d.km != null ? ` · ${d.km.toFixed(1)} km` : ''}`;
      box.append(title, line);
      m.bindPopup(box);
      pts.push([d.lat, d.lng]);
    });

    if (pts.length > 1) map.current.fitBounds(pts, { padding: [40, 40], maxZoom: 14 });
    else map.current.setView([me.lat, me.lng], 11);
  }, [me.lat, me.lng, alerts, donors, radiusKm]);

  return <div ref={el} className="map" role="img" aria-label="Map of nearby blood requests and donors" />;
}
