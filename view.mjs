// The family as seen from one person: them, everyone above them, and the way down to A-1. Husbands and wives on the way down are
// left out with their families. The website serves this at an address of its own, such as /one/a-4/, for someone who may see only that.

const above = (n, m) => { while (n > m) n >>= 1; return n === m; };   // whether A-n is A-m, or an ancestor of theirs

/* data is what read.js gives. The answer is the same kind of thing, or null if there is no such view. */
export function view(data, from) {
  const people = data.people.filter(p => above(p.n, from) || above(from, p.n)), here = new Set(people.map(p => p.n));
  if (!here.has(from) || people.some(p => p.same && !here.has(p.same))) return null;   // when cousins married, a line can go on outside the view

  /* Text is kept whole or not at all: only if everyone it links to is here. On the way down none is, as it is about the families left out. */
  const clear = text => [...text.matchAll(/\bA-(\d+)\b/g)].every(m => here.has(+m[1]));
  const told = people.map(p => {
    const keep = text => p.n >= from && text && clear(text) ? text : '';
    return { ...p, bio: keep(p.bio), sum: keep(p.sum), need: keep(p.need), life: p.life.map(([year, place, what, note]) => [year, place, what, keep(note)]) };
  });
  const shown = s => here.has(s.n) && clear(`${s.title} ${s.html}`);
  const used = new Set(people.flatMap(p => [p.start, ...p.life.map(e => e[1])])), pick = all => Object.fromEntries(Object.entries(all).filter(([place]) => used.has(place)));
  return { ...data, people: told, stories: data.stories.filter(shown), crossings: data.crossings.filter(shown), places: pick(data.places), borders: pick(data.borders) };
}
