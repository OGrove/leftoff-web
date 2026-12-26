"use strict";
/* =====================================================================
   Recipes from videos — "recipe below" usually means the video description.
   1. Read the YouTube description (the app can; Claude's sandbox can't).
   2. If it links to the creator's site, read that page's built-in recipe data
      (schema.org Recipe JSON-LD): exact ingredients + numbered steps.
   3. Otherwise pull ingredients/steps out of the description text itself.
   4. Nothing found → mark the link recipe:'wanted'; a daily Claude task fills
      in a clearly labelled similar recipe.
   Link on a card → steps on that card. Link on a step → that step's notes.
   Runs by itself for food-sounding videos, or with "Get recipe" on any video link.
   ===================================================================== */
const RECIPE_WORDS = /\b(recipes?|meal ?prep|cook|bake[ds]?|baking|chicken|beef|pork|steak|salmon|shrimp|tofu|salad|soup|stew|sauce|pasta|noodles?|rice|curry|taco|burrito|pie|cake|cookies?|bread|sourdough|quiche|breakfast|lunch|dinner|protein|stir.?fry|marinade)\b/i;

const recipeText = u => window.__loPhone
  ? fetch(u, { headers: { Accept: 'text/html', 'Accept-Language': 'en-US' } }).then(r => r.ok ? r.text() : '')
  : ipcRenderer.invoke('fetch-text', u);

// a JSON string value that starts right after `"key":"` — read it with escapes intact
function jsonStrAfter(html, key) {
  const k = '"' + key + '":"'; const i = html.indexOf(k); if (i < 0) return '';
  let j = i + k.length, out = '';
  for (; j < html.length; j++) { const ch = html[j]; if (ch === '\\') { out += ch + html[j + 1]; j++; continue; } if (ch === '"') break; out += ch; }
  try { return JSON.parse('"' + out + '"'); } catch (e) { return ''; }
}
async function ytDescription(id) {
  const html = await recipeText('https://www.youtube.com/watch?v=' + encodeURIComponent(id) + '&hl=en');
  return html ? jsonStrAfter(html, 'shortDescription') : '';
}

// schema.org Recipe from a page's <script type="application/ld+json">
function findRecipeLd(html) {
  const blocks = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  const isRecipe = o => o && (o['@type'] === 'Recipe' || (Array.isArray(o['@type']) && o['@type'].includes('Recipe')));
  const walk = o => { if (!o || typeof o !== 'object') return null; if (isRecipe(o)) return o;
    for (const v of Array.isArray(o) ? o : [o['@graph'], ...Object.values(o)]) { const r = v && typeof v === 'object' ? walk(v) : null; if (r) return r; } return null; };
  for (const b of blocks) { try { const r = walk(JSON.parse(b.trim())); if (r) return r; } catch (e) { /* bad JSON block */ } }
  return null;
}
const clean = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
function ldSteps(ins) {
  const out = [];
  const add = x => { if (!x) return; if (typeof x === 'string') { clean(x).split(/\n+/).forEach(t => t && out.push(t)); return; }
    if (Array.isArray(x)) { x.forEach(add); return; }
    if (x.itemListElement) { add(x.itemListElement); return; } if (x.text) out.push(clean(x.text)); else if (x.name) out.push(clean(x.name)); };
  add(ins); return out.filter(Boolean);
}
async function siteRecipe(url) {
  try { const html = await recipeText(url); if (!html) return null; const r = findRecipeLd(html); if (!r) return null;
    const ing = (r.recipeIngredient || r.ingredients || []).map(clean).filter(Boolean), steps = ldSteps(r.recipeInstructions);
    if (!ing.length && !steps.length) return null;
    let site = ''; try { site = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
    return { ingredients: ing, steps, source: 'From ' + site, url };
  } catch (e) { return null; }
}

// ingredients/steps written straight into the description
const SKIP_HOSTS = /(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com|twitter\.com|x\.com|amazon\.|amzn\.|linktr\.ee|patreon\.com|spotify\.com|threads\.net|pinterest\.)/i;
function descRecipe(desc) {
  const lines = desc.split(/\r?\n/).map(l => l.trim());
  const strip = l => l.replace(/^([-•*▪◦·–]|\d{1,2}[.)]|step\s*\d+[:.)]?)\s*/i, '').trim();
  const isHead = (l, re) => re.test(l.replace(/[^a-z ]/gi, '').trim()) && l.length < 40;
  const ING = /^(ingredients?|you will need|what you need|shopping list)\b/i, INS = /^(instructions?|directions?|method|steps|how to make( it)?|preparation|prep)\b/i;
  const STOP = l => !l || /^#/.test(l) || /https?:\/\//.test(l) || /^(macros|nutrition|calories|follow|subscribe|music|equipment)\b/i.test(l);
  let ing = [], steps = [], mode = null;
  for (const l of lines) {
    if (isHead(l, ING)) { mode = 'i'; continue; } if (isHead(l, INS)) { mode = 's'; continue; }
    if (mode && STOP(l)) { if (l) mode = null; continue; }
    if (mode === 'i') ing.push(strip(l)); else if (mode === 's') steps.push(strip(l));
  }
  if (!ing.length && !steps.length) { // no headings: numbered lines are steps, measured lines are ingredients
    const AMT = /^([-•*]\s*)?(\d+([./]\d+)?|[½¼¾⅓⅔⅛]|a |an |one |two |half )\s*(cups?|c\.|tbsp|tablespoons?|tsp|teaspoons?|g|grams?|kg|oz|ounces?|lbs?|pounds?|ml|l|cloves?|cans?|pinch|handful|slices?|large|medium|small|eggs?|whole)?\b/i;
    lines.forEach(l => { if (/^\d{1,2}[.)]\s+\S/.test(l) && l.length > 12) steps.push(strip(l)); else if (AMT.test(l) && l.length < 80 && !/https?:/.test(l)) ing.push(strip(l)); });
    if (ing.length < 2 && steps.length < 2) { ing = []; steps = []; }
  }
  if (ing.length || steps.length) return { ingredients: ing.filter(Boolean), steps: steps.filter(Boolean), source: 'From the video description' };
  return null;
}

async function findRecipe(L) {
  const desc = L.yt ? await ytDescription(L.yt) : '';
  const links = (desc.match(/https?:\/\/[^\s)]+/g) || []).filter(u => !SKIP_HOSTS.test(u)).slice(0, 3);
  for (const u of links) { const r = await siteRecipe(u); if (r) return r; }
  if (!L.yt) { const r = await siteRecipe(L.url); if (r) return r; }
  return desc ? descRecipe(desc) : null;
}

function recipeNotes(r) {
  const parts = [];
  if (r.ingredients.length) parts.push('Ingredients:\n' + r.ingredients.map(x => '• ' + x).join('\n'));
  if (r.steps.length) parts.push('Steps:\n' + r.steps.map((x, i) => `${i + 1}. ${x}`).join('\n'));
  parts.push(r.source + (r.url ? ' — ' + r.url : ''));
  return parts.join('\n\n');
}
function applyRecipe(card, target, r) {
  if (target === card) {
    const add = [];
    if (r.ingredients.length) add.push({ text: 'Gather ingredients', notes: r.ingredients.map(x => '• ' + x).join('\n') + '\n\n' + r.source + (r.url ? ' — ' + r.url : '') });
    r.steps.forEach(t => add.push({ text: t.length > 190 ? t.slice(0, 187) + '…' : t, notes: t.length > 190 ? t : '' }));
    if (!r.steps.length && !r.ingredients.length) return false;
    add.forEach(st => items(card).push({ id: uid(), text: st.text, done: false, links: [], images: [], notes: st.notes || '', autoTitle: false }));
  } else {
    target.notes = (target.notes ? target.notes.trim() + '\n\n' : '') + recipeNotes(r);
  }
  return true;
}

const recipeBusy = new Set();
async function getRecipe(card, target, L, auto) {
  if (recipeBusy.has(L.id) || L.recipe === 'done') return;
  recipeBusy.add(L.id); if (!auto) toast('Looking for the recipe…'); renderBoard(true);
  let r = null; try { r = await findRecipe(L); } catch (e) { r = null; }
  recipeBusy.delete(L.id);
  if (r && applyRecipe(card, target, r)) {
    L.recipe = 'done'; touch(card); save(); renderBoard();
    toast(target === card ? `Recipe added as ${r.steps.length + (r.ingredients.length ? 1 : 0)} steps` : 'Recipe added to the step\'s notes');
  } else {
    L.recipe = 'wanted'; touch(card); save(); renderBoard(true);
    toast('No recipe in the description — Claude will look for a similar one', 4500);
  }
}
// after a new link gets its title: food-sounding videos fetch their recipe by themselves
function maybeAutoRecipe(card, target, L) {
  if (!L.yt || L.recipe || !RECIPE_WORDS.test(L.title || '')) return;
  if (target === card && items(card).length) return; // a card that already has steps: leave it alone
  getRecipe(card, target, L, true);
}
