import { useEffect, useLayoutEffect, useState } from 'react';

export function useSize(ref) {
  const [size, set] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = ref.current, read = () => set(s => s[0] === el.clientWidth && s[1] === el.clientHeight ? s : [el.clientWidth, el.clientHeight]);
    read(); const watch = new ResizeObserver(read); watch.observe(el); return () => watch.disconnect();
  }, []);
  return size;
}

/* The address says what is on the page, so links and the back button need no code of their own:
   #a-12 a person, #whole the whole river, #map, #map-12 a person on the map, #stories, #story-7.
   #a-12-arrival and #map-12-arrival open the person at their arrival */
export const parse = () => {
  const [, word, id, arrival] = location.hash.match(/^#([a-z]+)(?:-(\d+)(-arrival)?)?$/) || [], n = id && +id;
  if (word === 'story' || word === 'stories') return { view: 'stories', story: n };
  if (word === 'map') return { view: 'map', n, arrival: !!arrival };
  return { view: 'river', n, whole: word === 'whole', arrival: !!arrival };
};
export function useRoute() {
  const [route, set] = useState(parse);
  useEffect(() => { const on = () => set(parse()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return route;
}

export function useKept(key, start) {                         // remembered between visits, for each family's page
  const full = `${key}: ${document.title}`;
  const [v, set] = useState(() => { try { return JSON.parse(localStorage.getItem(full)) ?? start; } catch { return start; } });
  return [v, x => { set(x); try { localStorage.setItem(full, JSON.stringify(x)); } catch { /* private windows may refuse */ } }];
}
