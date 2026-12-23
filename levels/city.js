import { registerLevel } from '../src/engine/registry.js';

const WORLD_W = 6400;

const PLAT_SPECS = [
  {x:600,  dy:110, w:170},
  {x:900,  dy:192, w:150},

  {x:2050, dy:110, w:180}, // було 1900
  {x:2300, dy:198, w:170},

  {x:3250, dy:116, w:180}, // було 3400
  {x:3800, dy:208, w:160},

  {x:5200, dy:110, w:180}, // було 5000
  {x:5400, dy:198, w:170},
];

const MOVER_SPEC = {x:2600, baseX:2600, dy:82, w:120, range:130, speed:0.9, dx:0, y:378};
const CUSTOMER_SPECS = [
  {x:960,  dy:192},
  {x:2370, dy:198},
  {x:2880, dy:0},
  {x:3860, dy:208},
  {x:5460, dy:198},
  {x:6150, dy:0},
];

const grounds = [
  {x:-200, w:1700},
  {x:1650, w:1350},
  {x:3150, w:1450},
  {x:4750, w:1650},
];
const pads = [ {x:1180, w:110, wasInside:false}, {x:4180, w:110, wasInside:false} ];

const shops = [280, 1950, 3550, 5050].map(x => ({x, pending:[]}));

registerLevel('city', { WORLD_W, PLAT_SPECS, MOVER_SPEC, CUSTOMER_SPECS, grounds, pads, shops });
