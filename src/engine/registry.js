const levels = new Map();
const REQUIRED = ["WORLD_W", "PLAT_SPECS", "MOVER_SPEC", "CUSTOMER_SPECS", "grounds", "pads", "shops"];

export function registerLevel(id, data){
  const missing = REQUIRED.filter(k => data[k] === undefined);
  if(missing.length) throw new Error(`Level "${id}" is missing: ${missing.join(', ')}`);
  if(levels.has(id)) throw new Error(`Level "${id}" is already registered`);
  levels.set(id, data);
}

export function currentLevel(){
  const id = new URLSearchParams(location.search).get('level') || 'city';
  if(!levels.has(id)) console.warn(`Unknown level "${id}", loading "city"`);
  return levels.get(id) || levels.get('city');
}
