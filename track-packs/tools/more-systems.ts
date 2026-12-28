// Track systems described as data: build-additional-packs.cts makes a pack of each one.
// Sizes marked `approx` are estimates and go through approximate.ts like every other estimated piece.
import * as A from './approximate.ts';
import type { Source, SourceIssue } from './pack-types.d.ts';
type P = SF.PieceParameters;
interface SystemPiece {
  code: string;
  name: string;
  category: string;
  /** The piece's dimensions, in mm. */
  p: P;
  /** The length or shape is an estimate, or the piece is not a plain straight or curve. */
  approx?: boolean;
  sku?: string;
  /** How many a retail pack holds; null (the default) when unknown. */
  qty?: number | null;
  /** A trackside item, not a piece of road. */
  item?: boolean;
  note: string;
}
interface System {
  id: string;
  title: string;
  manufacturer: string;
  scale: string;
  width: number;
  spacing: number;
  color: string;
  /** The road has a dashed line down the middle. */
  centreLine?: boolean;
  /** A short remark under the pack's name in the builder. */
  remark: string;
  sources: Source[];
  issues: SourceIssue[];
  intro: string[];
  excluded: string[];
  pieces: SystemPiece[];
}
const inch = (n: number) => Number((n * 25.4).toFixed(4));
const { box } = A;
/** Straight and curve makers for a road of this width and slot spacing; curves take the radius to the road's middle. */
const maker = (w: number, s: number) => ({
  s: (L: number, extra: Partial<P> = {}) => A.straight(L, w, s, extra),
  c: (r: number, a: number, extra: Partial<P> = {}) => A.curve(Number((r - w / 2).toFixed(4)), a, w, s, extra),
});

// ---------------------------------------------------------------- Airfix / MRRC Motor Ace
const AFW = inch(6),
  AFS = inch(3),
  af = maker(AFW, AFS),
  afNarrow = 31;
const airfix: System = {
  id: 'airfix-motor-ace',
  title: 'Airfix / MRRC Motor Ace',
  manufacturer: 'Airfix',
  scale: '1:32',
  width: AFW,
  spacing: AFS,
  color: '#6f6b6a',
  remark: 'Curve radii worked out from catalogue sets',
  sources: [
    {
      id: 'af-1968',
      title: 'Airfix Motor Ace catalogue 1968, printed pp. 9–12',
      url: 'https://slotracer.online/library/airfix/airfix-catalogue-1968.php',
      note: 'Part numbers, lengths and angles with scale drawings; sets with their sizes and track lengths.',
    },
    {
      id: 'af-1966',
      title: 'Airfix Motor Racing catalogue, 3rd edition 1966',
      url: 'https://slotracer.online/library/airfix/airfix-catalogue-3.php',
      note: 'The same lengths, and the hump-back bridge (14 in).',
    },
    {
      id: 'af-1981',
      title: 'Airfix / MRRC catalogue 1981',
      url: 'https://slotracer.online/library/mrrc/mrrc-airfix-catalogue-1981.php',
      note: 'MRRC continued the same sets and track.',
    },
  ],
  issues: [
    {
      field: 'Curve radii',
      detail:
        'Worked out, not printed: 6, 12 and 18 in to the middle of the road. With them, the Monte Carlo and MR300 sets come within half an inch of their stated track length.',
    },
    {
      field: 'Width and slot spacing',
      detail: 'The 6 in road and 3 in slot spacing are measured from the scale drawings in the 1968 catalogue.',
    },
    {
      field: 'Chicane',
      detail: 'The narrow slot spacing (31 mm) is measured from the catalogue drawing.',
    },
    {
      field: 'Banked curve',
      detail: 'Drawn as the flat outer curve; the four run-out wedges of the set are left out.',
    },
  ],
  intro: [
    'The British Motor Ace track of the 1960s and 70s, later sold by MRRC. Straights are 14½, 7¼ and 3⅝ inches, and three curve sizes nest.',
    'Lengths and angles are printed in the 1968 catalogue. Radii are worked out from the catalogue’s own sets.',
  ],
  excluded: ['5091 jump section: no size found', '5084 and 5085 borders: no width found', 'MRRC hardboard track'],
  pieces: [
    {
      code: '5056',
      name: 'Double straight · 14½ in',
      category: 'Straights',
      p: af.s(inch(14.5)),
      note: 'Published length.',
    },
    { code: '5030', name: 'Straight · 7¼ in', category: 'Straights', p: af.s(inch(7.25)), note: 'Published length.' },
    {
      code: '5088',
      name: 'Half straight · 3⅝ in',
      category: 'Straights',
      p: af.s(inch(3.625)),
      note: 'Published length.',
    },
    { code: '5060', name: 'Inner curve · 90°', category: 'Curves', p: af.c(inch(6), 90), note: 'Published angle.' },
    { code: '5032', name: 'Inner curve · 45°', category: 'Curves', p: af.c(inch(6), 45), note: 'Published angle.' },
    { code: '5087', name: 'Inner curve · 22½°', category: 'Curves', p: af.c(inch(6), 22.5), note: 'Published angle.' },
    { code: '5057', name: 'Outer curve · 45°', category: 'Curves', p: af.c(inch(12), 45), note: 'Published angle.' },
    { code: '5086', name: 'Outer curve · 22½°', category: 'Curves', p: af.c(inch(12), 22.5), note: 'Published angle.' },
    {
      code: '5072',
      name: 'Large radius curve · 22½°',
      category: 'Curves',
      p: af.c(inch(18), 22.5),
      note: 'Published angle.',
    },
    {
      code: '5145',
      name: 'Banked curve · 45°',
      category: 'Curves',
      p: af.c(inch(12), 45, { detail: 'banked' }),
      approx: true,
      qty: 4,
      note: 'Four make a half circle.',
    },
    {
      code: '5031',
      name: 'Terminal straight · 7¼ in',
      category: 'Special track',
      p: af.s(inch(7.25), box(60, AFW + 3, 64, 26, 'POWER')),
      approx: true,
      note: 'Published length.',
    },
    {
      code: '5108',
      name: 'Double terminal straight · 14½ in',
      category: 'Special track',
      p: af.s(inch(14.5), box(150, AFW + 3, 64, 26, 'POWER')),
      approx: true,
      note: 'Published length.',
    },
    {
      code: '5080',
      name: 'Lap recorder · 7¼ in',
      category: 'Special track',
      p: af.s(inch(7.25), { detail: 'finish' }),
      approx: true,
      note: 'Published length.',
    },
    {
      code: '5049',
      name: 'Crossover · 7¼ in',
      category: 'Special track',
      p: A.crossover(inch(7.25), AFW, AFS),
      approx: true,
      qty: 2,
      note: 'Sold as a pair; the slots cross once on each piece.',
    },
    {
      code: '5045',
      name: 'Chicane taper · 7¼ in',
      category: 'Special track',
      p: A.narrowing(inch(7.25), AFW, AFS, afNarrow),
      approx: true,
      qty: 2,
      note: 'Sold as a pair: turn one round for the way out.',
    },
    {
      code: '5090',
      name: 'Chicane extension · 14½ in',
      category: 'Special track',
      p: A.straight(inch(14.5), AFW, afNarrow),
      approx: true,
      note: 'Fits between the two chicane tapers.',
    },
    {
      code: '5099',
      name: 'Hump-back bridge · 14 in',
      category: 'Special track',
      p: af.s(inch(14), { detail: 'crest' }),
      approx: true,
      note: 'Listed length.',
    },
    {
      code: '5109',
      name: 'Bridge support',
      category: 'Accessories',
      p: A.item(150, 40, 'support', { tint: A.WHITE }),
      approx: true,
      item: true,
      note: 'Footprint approximated.',
    },
  ],
};

// ---------------------------------------------------------------- VIP Viptrak
const VW = inch(6.125),
  VS = inch(3.0625),
  vi = maker(VW, VS),
  vR = inch(11.39);
const vip: System = {
  id: 'vip-viptrak',
  title: 'VIP Viptrak',
  manufacturer: 'VIP',
  scale: '1:32',
  width: VW,
  spacing: VS,
  color: '#2b2c2f',
  remark: 'Curve radii worked out from catalogue sets',
  sources: [
    {
      id: 'vip-manual',
      title: 'VIP Raceways instruction manual, 1965, back cover',
      url: 'https://slotracer.online/library/vip/vip-instruction-manual.php',
      note: 'Part list with straight lengths and curve angles.',
    },
    {
      id: 'vip-1968',
      title: 'VIP catalogue 1968',
      url: 'https://slotracer.online/library/vip/vip-catalogue-1968.php',
      note: 'Contents and sizes of the oval, figure-eight, chicane and four-lane sets.',
    },
  ],
  issues: [
    {
      field: 'Standard curve',
      detail:
        'The radius (11.4 in to the middle of the road) is worked out from the figure-eight set, which only closes with it; the oval then has its stated size.',
    },
    {
      field: 'Inner and outer curves',
      detail:
        'Their radii are assumed to nest with the standard curve, one road width apart. No set confirms them, least of all the inner curves.',
    },
    {
      field: 'Width and slot spacing',
      detail: 'The 6⅛ in road and 3 1⁄16 in slot spacing are worked out from the mini straight and a catalogue photo.',
    },
    { field: 'Chicane', detail: 'Lengths fit the FR1900C set. The narrow slot spacing (40 mm) is an estimate.' },
  ],
  intro: [
    'Viptrak by Victory Industries, a British system of the 1960s, with a 13¾ inch standard straight.',
    'Straight lengths and curve angles are printed in the manual. Radii are worked out from the catalogue sets.',
  ],
  excluded: ['Camber supports: no size found'],
  pieces: [
    {
      code: 'ST1375',
      sku: 'ST.1375',
      name: 'Standard straight · 13¾ in',
      category: 'Straights',
      p: vi.s(inch(13.75)),
      note: 'Published length.',
    },
    {
      code: 'ST687',
      sku: 'ST.687',
      name: 'Half straight · 6⅞ in',
      category: 'Straights',
      p: vi.s(inch(6.875)),
      note: 'Published length.',
    },
    {
      code: 'ST343',
      sku: 'ST.343',
      name: 'Quarter straight · 3 7⁄16 in',
      category: 'Straights',
      p: vi.s(inch(3.4375)),
      note: 'Published length.',
    },
    {
      code: 'ST306',
      sku: 'ST.306',
      name: 'Mini straight · 3 1⁄16 in',
      category: 'Straights',
      p: vi.s(inch(3.0625)),
      note: 'Published length.',
    },
    {
      code: 'CT245',
      sku: 'CT.245',
      name: 'Standard curve · 45°',
      category: 'Curves',
      p: vi.c(vR, 45),
      note: 'Published angle; radius from the figure-eight set.',
    },
    {
      code: 'CT222',
      sku: 'CT.222',
      name: 'Half standard curve · 22½°',
      category: 'Curves',
      p: vi.c(vR, 22.5),
      note: 'Published angle; radius from the figure-eight set.',
    },
    {
      code: 'CT322',
      sku: 'CT.322',
      name: 'Outer curve · 22½°',
      category: 'Curves',
      p: vi.c(vR + VW, 22.5),
      note: 'Published angle; the radius is assumed to nest.',
    },
    {
      code: 'CT190',
      sku: 'CT.190',
      name: 'Inner curve · 90°',
      category: 'Curves',
      p: vi.c(vR - VW, 90),
      note: 'Published angle; the radius is assumed to nest.',
    },
    {
      code: 'CT145',
      sku: 'CT.145',
      name: 'Inner curve · 45°',
      category: 'Curves',
      p: vi.c(vR - VW, 45),
      note: 'Published angle; the radius is assumed to nest.',
    },
    {
      code: 'AT7',
      sku: 'AT.7',
      name: 'Bridge approach · 6⅞ in',
      category: 'Special track',
      p: vi.s(inch(6.875), { detail: 'rise' }),
      approx: true,
      note: 'Length from the figure-eight set.',
    },
    {
      code: 'HT1',
      sku: 'HT.1',
      name: 'Crossover · 13¾ in',
      category: 'Special track',
      p: A.crossover(inch(13.75), VW, VS),
      approx: true,
      note: 'Published length.',
    },
    {
      code: 'HT3',
      sku: 'HT.3',
      name: 'Chicane taper · 6⅞ in',
      category: 'Special track',
      p: A.narrowing(inch(6.875), VW, VS, 40),
      approx: true,
      note: 'Two of these and HT.2 make the complete chicane HT.4. Turn one round for the way out.',
    },
    {
      code: 'HT2',
      sku: 'HT.2',
      name: 'Chicane centre · 13¾ in',
      category: 'Special track',
      p: A.straight(inch(13.75), VW, 40),
      approx: true,
      note: 'Fits between the two chicane tapers.',
    },
    {
      code: 'FR5',
      sku: 'FR.5',
      name: 'Bridge support',
      category: 'Accessories',
      p: A.item(155, 40, 'support', { tint: A.GREY }),
      approx: true,
      item: true,
      note: 'Footprint approximated.',
    },
    {
      code: 'FR1',
      sku: 'FR.1',
      name: 'Crash fencing · 14 in',
      category: 'Accessories',
      p: A.item(inch(14), 12, 'rail', { tint: A.WHITE }),
      approx: true,
      item: true,
      note: 'Published length.',
    },
  ],
};

// ---------------------------------------------------------------- Strombecker and Revell / Riggen: 7 in road, 3½ in slots
const RW = inch(7),
  RS = inch(3.5),
  rv = maker(RW, RS),
  ultimate: Source = {
    id: 'ultimate-racer',
    title: 'Ultimate Racer 3 track libraries (hobbyist software)',
    url: 'https://www.slottrackpro.com/ultimate-racer/',
    note: 'Hobbyist track library with widths, slot spacing, lengths, radii and angles. Not a maker’s publication.',
  };
const strombecker: System = {
  id: 'strombecker',
  title: 'Strombecker 1/32',
  manufacturer: 'Strombecker',
  scale: '1:32',
  width: RW,
  spacing: RS,
  color: '#2c2d2f',
  remark: 'Sizes from a hobbyist track library',
  sources: [
    ultimate,
    {
      id: 'sb-listing',
      title: 'Slot car collection listing: outer curves 9185',
      url: 'https://slotcar.collectionhero.com/view_item.php?id=53373',
      note: 'Part number of the outer curve.',
    },
  ],
  issues: [
    {
      field: 'All sizes',
      detail:
        'From a hobbyist track library, not from Strombecker. The four-lane Mark IV figure eight comes out at its stated 42 in width, and its two curve sizes close it to within half an inch.',
    },
    { field: 'Part numbers', detail: 'Only the straight (9195) and outer curve (9185) numbers were found.' },
    { field: 'Chicane', detail: 'The narrow slot spacing (40 mm) is an estimate.' },
  ],
  intro: [
    'The American two-lane 1/32 track of the 1960s: 12 inch straights and two curve sizes that nest, 14 and 21 inches to the outer edge.',
    'Sizes come from a hobbyist track library. Measure a piece before you build to a tight space.',
  ],
  excluded: ['Three-lane set and 1/24 track: different systems', 'Monza banked curves: no size found'],
  pieces: [
    { code: '9195', name: 'Straight · 12 in', category: 'Straights', p: rv.s(inch(12)), note: 'Hobbyist library.' },
    {
      code: 'half',
      sku: 'Strombecker half straight',
      name: 'Half straight · 6 in',
      category: 'Straights',
      p: rv.s(inch(6)),
      note: 'Hobbyist library.',
    },
    {
      code: 'R1-60',
      sku: 'Strombecker curve 60°',
      name: 'Standard curve · 60°',
      category: 'Curves',
      p: rv.c(inch(10.5), 60),
      note: 'Outer edge 14 in. Hobbyist library.',
    },
    {
      code: 'R1-30',
      sku: 'Strombecker curve 30°',
      name: 'Half standard curve · 30°',
      category: 'Curves',
      p: rv.c(inch(10.5), 30),
      note: 'Outer edge 14 in. Hobbyist library.',
    },
    {
      code: '9185',
      name: 'Outer curve · 30°',
      category: 'Curves',
      p: rv.c(inch(17.5), 30),
      note: 'Outer edge 21 in. Hobbyist library.',
    },
    {
      code: 'terminal',
      sku: 'Strombecker terminal',
      name: 'Terminal straight · 12 in',
      category: 'Special track',
      p: rv.s(inch(12), box(120, RW + 3, 64, 26, 'POWER')),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: 'lap',
      sku: 'Strombecker lap counter',
      name: 'Lap counter straight · 12 in',
      category: 'Special track',
      p: rv.s(inch(12), { detail: 'finish' }),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: 'crossover',
      sku: 'Strombecker crossover',
      name: 'Crossover · 12 in',
      category: 'Special track',
      p: A.crossover(inch(12), RW, RS),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: 'chicane',
      sku: 'Strombecker chicane',
      name: 'Chicane · 12 in',
      category: 'Special track',
      p: A.pinch(rv.s(inch(12)), 40),
      approx: true,
      note: 'Hobbyist library.',
    },
  ],
};
const revell: System = {
  id: 'revell-raceway',
  title: 'Revell / Riggen 1/32',
  manufacturer: 'Revell',
  scale: '1:32',
  width: RW,
  spacing: RS,
  color: '#34353a',
  remark: 'Sizes from a hobbyist track library',
  sources: [
    ultimate,
    {
      id: 'rv-americana',
      title: 'Slot car collection listing: Revell Americana four-lane set',
      url: 'https://slotcar.collectionhero.com/view_item.php?id=75620',
      note: 'Piece counts of the set, with 14 and 21 inch curves.',
    },
  ],
  issues: [
    {
      field: 'All sizes',
      detail:
        'From a hobbyist track library, not from Revell. The only set check is rough: the Americana set comes out about 5% shorter than the 27 feet a seller states.',
    },
    { field: 'Curve names', detail: 'The 14 and 21 inches Revell advertises are the outer edges of the road.' },
    { field: 'Chicane', detail: 'The narrow slot spacing (40 mm) is an estimate.' },
  ],
  intro: [
    'Revell’s home raceway of the 1960s, also sold as Riggen: 12 inch straights and curves of 14 and 21 inches to the outer edge.',
    'Nominal sizes equal Strombecker’s, but the two do not plug together. Sizes come from a hobbyist track library.',
  ],
  excluded: ['Monza banked curves: no radius found'],
  pieces: [
    { code: 'R3600', name: 'Straight · 12 in', category: 'Straights', p: rv.s(inch(12)), note: 'Hobbyist library.' },
    { code: 'R3620', name: 'Half straight · 6 in', category: 'Straights', p: rv.s(inch(6)), note: 'Hobbyist library.' },
    {
      code: 'R3601',
      name: '14 in curve · 60°',
      category: 'Curves',
      p: rv.c(inch(10.5), 60),
      note: 'Outer edge 14 in. Hobbyist library.',
    },
    {
      code: 'R3621',
      name: '14 in half curve · 30°',
      category: 'Curves',
      p: rv.c(inch(10.5), 30),
      note: 'Outer edge 14 in. Hobbyist library.',
    },
    {
      code: 'R3610',
      name: '21 in curve · 30°',
      category: 'Curves',
      p: rv.c(inch(17.5), 30),
      note: 'Outer edge 21 in. Hobbyist library.',
    },
    {
      code: 'R3604',
      name: 'Terminal straight · 12 in',
      category: 'Special track',
      p: rv.s(inch(12), box(120, RW + 3, 64, 26, 'POWER')),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: 'R3602',
      name: 'Terminal curve · 60°',
      category: 'Special track',
      p: rv.c(inch(10.5), 60),
      approx: true,
      note: 'The size of the 14 in curve.',
    },
    {
      code: 'R3608',
      name: 'Chicane · 12 in',
      category: 'Special track',
      p: A.pinch(rv.s(inch(12)), 40),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: 'R3609',
      name: 'Crossover · 12 in',
      category: 'Special track',
      p: A.crossover(inch(12), RW, RS),
      approx: true,
      note: 'Hobbyist library.',
    },
  ],
};

// ---------------------------------------------------------------- Jouef Record 64
const JW = 119,
  JS = 60,
  jo = maker(JW, JS);
const jouef: System = {
  id: 'jouef-record-64',
  title: 'Jouef Record 64',
  manufacturer: 'Jouef',
  scale: '1:40',
  width: JW,
  spacing: JS,
  color: '#33353a',
  remark: 'Slot spacing measured from photos',
  sources: [
    {
      id: 'jo-1963',
      title: 'Jouef Record 64 leaflet, 1963',
      url: 'http://www.broguiere.com/jouef/record64.htm',
      note: 'Part numbers, 260 and 120 mm straights, curve radii and angles, and the 2.80 m set 390.',
    },
    {
      id: 'jo-dealer',
      title: 'Passion Miniatures: Jouef track 310',
      url: 'https://www.passion-miniatures.com/produit/circuits-routiers/circuits-routiers-jouef/4-pistes-droites-25-8-cm-jouef-310-1ere-generation/',
      note: 'Dealer’s measurements of real pieces: straight 258 mm, road 119 mm wide.',
    },
    ultimate,
  ],
  issues: [
    {
      field: 'Straight length',
      detail:
        'The leaflet says 260 mm, a real piece measures 258. The pack uses 260: set 390 then comes within 2 cm of its stated 2.80 m.',
    },
    { field: 'Slot spacing', detail: '60 mm, measured from photos of real pieces. A hobbyist library says 65.' },
    {
      field: 'Curves 322, 325 and 326',
      detail: 'Their size comes only from a hobbyist track library.',
    },
  ],
  intro: [
    'The French 1:40 system from 1963, sold in Britain as Playcraft Champion. Both generations of Record 64 track fit each other.',
    'Lengths and radii are published; the road width is measured on real pieces.',
  ],
  excluded: ['Later Z Racing track: a different system'],
  pieces: [
    { code: '310', name: 'Straight · 260 mm', category: 'Straights', p: jo.s(260), note: 'Published length.' },
    {
      code: '310-3',
      sku: '310/3',
      name: 'One-third straight · 120 mm',
      category: 'Straights',
      p: jo.s(120),
      note: 'Published length.',
    },
    {
      code: '320',
      name: 'Small curve · 90°',
      category: 'Curves',
      p: jo.c(130, 90),
      note: 'Radius 130 mm to the middle of the road.',
    },
    {
      code: '320-2',
      sku: '320/2',
      name: 'Small half curve · 45°',
      category: 'Curves',
      p: jo.c(130, 45),
      note: 'Radius 130 mm to the middle of the road.',
    },
    {
      code: '321',
      name: 'Large curve · 45°',
      category: 'Curves',
      p: jo.c(250, 45),
      note: 'Published radius, 250 mm to the middle of the road.',
    },
    {
      code: '322',
      name: 'Large curve · 60°',
      category: 'Curves',
      p: jo.c(250, 60),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: '325',
      name: 'Extra large curve · 45°',
      category: 'Curves',
      p: jo.c(370, 45),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: '323',
      name: 'Banked large curve · 45°',
      category: 'Curves',
      p: jo.c(250, 45, { detail: 'banked' }),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: '326',
      name: 'Banked extra large curve · 45°',
      category: 'Curves',
      p: jo.c(370, 45, { detail: 'banked' }),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: '310-A',
      sku: '310/A',
      name: 'Power straight · 260 mm',
      category: 'Special track',
      p: jo.s(260, box(98, JW + 3, 64, 26, 'POWER')),
      approx: true,
      note: 'Published length.',
    },
    {
      code: '311',
      name: 'Ramp straight · 260 mm',
      category: 'Special track',
      p: jo.s(260, { detail: 'rise' }),
      approx: true,
      note: 'Published length.',
    },
    {
      code: '312',
      name: 'Chicane · 260 mm',
      category: 'Special track',
      p: A.pinch(jo.s(260), 30),
      approx: true,
      note: 'Published length; the narrow slot spacing is an estimate.',
    },
    {
      code: '385',
      name: 'Lap counter · 260 mm',
      category: 'Special track',
      p: jo.s(260, { detail: 'finish' }),
      approx: true,
      note: 'Hobbyist library.',
    },
    {
      code: 'crossover',
      sku: 'Record 64 crossover',
      name: 'Crossover · 260 mm',
      category: 'Special track',
      p: A.crossover(260, JW, JS),
      approx: true,
      note: 'Hobbyist library; part number unknown.',
    },
  ],
};

// ---------------------------------------------------------------- Eldon
const EW = inch(6),
  ES = inch(3),
  el = maker(EW, ES);
const eldon: System = {
  id: 'eldon',
  title: 'Eldon 1/32 (estimated)',
  manufacturer: 'Eldon',
  scale: '1:32',
  width: EW,
  spacing: ES,
  color: '#3a3b3d',
  remark: 'Every size is an estimate: measure yours',
  sources: [
    {
      id: 'el-review',
      title: 'Speed Inc.: 1968 Eldon International 500 race set review',
      url: 'https://speedincslotcars.com/slot-car-history/slot-car-manufacturers-cars-race-sets-accessories/eldon-slot-cars/eldon-1-32nd-scale-race-sets/1968-eldon-international-500-race-set-retro-review/',
      note: 'Factory layout, part numbers and the set’s 4 × 8½ ft size.',
    },
  ],
  issues: [
    {
      field: 'All sizes',
      detail:
        'No published size was found. Everything is worked out from one factory layout, assuming a 6 in straight. The circuit closes and is 48 in wide as stated, but 96 in long instead of 102.',
    },
  ],
  intro: [
    'Eldon’s click-together track of 1966 to 1969. Every size is an estimate worked out from the layout of one set.',
    'Good for trying out ideas. Measure a straight and a curve before you rely on it.',
  ],
  excluded: ['Eldon track from before 1966: possibly another system', 'Lane-change pieces: no size found'],
  pieces: [
    {
      code: '6-26-829',
      name: 'Straight · 6 in',
      category: 'Straights',
      p: el.s(inch(6)),
      approx: true,
      note: 'Estimated.',
    },
    {
      code: '6-26-432',
      name: 'Double straight · 12 in',
      category: 'Straights',
      p: el.s(inch(12)),
      approx: true,
      note: 'Estimated.',
    },
    {
      code: '6-26-565',
      name: 'Curve · 45°',
      category: 'Curves',
      p: el.c(inch(9), 45),
      approx: true,
      note: 'Estimated: 9 in to the middle of the road.',
    },
    {
      code: '6-26-813',
      name: 'Banked curve · 45°',
      category: 'Curves',
      p: el.c(inch(15), 45, { detail: 'banked' }),
      approx: true,
      note: 'Estimated: 15 in to the middle of the road.',
    },
    {
      code: '6-26-627',
      name: 'Lap counter and power · 6 in',
      category: 'Special track',
      p: el.s(inch(6), { detail: 'finish', ...box(44, EW + 3, 64, 26, 'POWER') }),
      approx: true,
      note: 'Estimated.',
    },
  ],
};
// ---------------------------------------------------------------- HO: 3 in road; the named radius is the outer edge
const HW = inch(3),
  /** Slot spacing of Aurora, modern AFX and Auto World track. */
  NARROW = inch(1.375),
  /** Slot spacing of Tyco and Life-Like track. */
  WIDE = inch(1.5),
  HO_COLOR = '#1c1e20';
/** Piece makers for an HO system: sizes in inches, curves by the radius of the outer edge. */
function ho(spacing: number) {
  const s = (code: string, L: number, note = '', sku = code): SystemPiece => ({
      code,
      sku,
      name: `Straight · ${L} in`,
      category: 'Straights',
      p: A.straight(inch(L), HW, spacing),
      note: note || 'Published length.',
    }),
    c = (code: string, r: number, a: number, note = '', sku = code): SystemPiece => ({
      code,
      sku,
      name: `${r} in curve · ${a}°`,
      category: 'Curves',
      p: A.curve(inch(r - 3), a, HW, spacing),
      note: note || 'Named radius is the outer edge of the road.',
    }),
    bank = (code: string, r: number, a: number, note: string, qty: number | null = null): SystemPiece => ({
      code,
      name: `Banked ${r} in curve · ${a}°`,
      category: 'Curves',
      p: A.curve(inch(r - 3), a, HW, spacing, { detail: 'banked' }),
      approx: true,
      qty,
      note,
    }),
    x = (code: string, name: string, p: P, note: string, sku = code, qty: number | null = null): SystemPiece => ({
      code,
      sku,
      name,
      category: 'Special track',
      p,
      approx: true,
      qty,
      note,
    }),
    road9 = (extra: Partial<P> = {}) => A.straight(inch(9), HW, spacing, extra),
    terminal = (L: number) => A.straight(inch(L), HW, spacing, box(inch(L) / 2 - 45, 79, 90, 26, 'TERMINAL')),
    counter = road9(box(74, 79, 80, 26, 'LAPS')),
    swap = A.crossover(inch(9), HW, spacing),
    squeeze = (L: number) => A.pinch(A.straight(inch(L), HW, spacing), 16),
    intersection = A.crossing(inch(9), HW, spacing),
    /** Both slots weave from side to side together. */
    wiggle = (L: number): P => {
      const at = [0, 0.2, 0.4, 0.6, 0.8, 1],
        side = [0, 7, -7, 7, -7, 0];
      return A.straight(inch(L), HW, spacing, {
        laneRoutes: [-1, 1].map(k => at.map((t, i) => [t, HW / 2 + (k * spacing) / 2 + side[i]])),
      });
    },
    /** A 3 in piece whose far end has another system's connector and slot spacing. */
    adapter = (family: string, end: number): P => ({
      ...(end === spacing ? A.straight(inch(3), HW, spacing) : A.narrowing(inch(3), HW, spacing, end)),
      endFamily: 'slotforge.' + family,
      endWidthMm: HW,
    });
  return { s, c, bank, x, road9, terminal, counter, swap, squeeze, intersection, wiggle, adapter };
}
const collector = (page: string): Source => ({
    id: 'collector',
    title: `ModelMotorist: ${page} track identification (archived 2022)`,
    url: `https://web.archive.org/web/2022/https://modelmotorist.com/identificationTrack${page}.jsp`,
    note: 'A collector’s list of pieces, sizes and part numbers.',
  }),
  hoWidth: Source = {
    id: 'ho-width',
    title: 'HO Slot Car Racing: track',
    url: 'https://hoslotcarracing.net/Track.php',
    note: 'All makes of HO track are 3 in wide.',
  },
  hoComparison: Source = {
    id: 'ho-comparison',
    title: 'NTX Slot Cars: track comparisons',
    url: 'https://www.ntxslotcars.com/track-comparisons',
    note: 'An owner’s comparison of slot spacing and connectors between makes.',
  },
  hoSpecial: SourceIssue = {
    field: 'Special pieces',
    detail: 'Lengths are published; the slot paths, banking and housings are drawn schematically.',
  };

const aw = ho(NARROW);
const autoWorld: System = {
  id: 'auto-world',
  title: 'Auto World HO',
  manufacturer: 'Auto World',
  scale: 'HO / 1:64',
  width: HW,
  spacing: NARROW,
  color: HO_COLOR,
  remark: 'Joins modern AFX / Tomy track',
  sources: [
    {
      id: 'aw-2010',
      title: 'Auto World catalogue 2010, p. 9',
      url: 'https://slotracer.online/library/auto-world/auto-world-catalogue-2010.php',
      note: 'Part numbers and sizes with a scale drawing; “compatible with Tomy/AFX race track sections”.',
    },
    collector('AutoWorld'),
    hoWidth,
  ],
  issues: [
    {
      field: 'Slot spacing',
      detail: '1⅜ in, measured from the drawing in the 2010 catalogue. It equals modern AFX track.',
    },
    { field: 'Part numbers', detail: 'None were found for the 6 and 3 in straights and some curves.' },
    hoSpecial,
  ],
  intro: [
    'Auto World’s HO track plugs straight into modern AFX / Tomy track, and the two packs also join in the builder.',
    'The 15 and 9 inch straights, the quarter curve, crossover and intersection come from the 2010 catalogue.',
  ],
  excluded: ['5 in straight and inverted loop: size not confirmed', 'Jump: gap length unknown'],
  pieces: [
    aw.s('RD00171', 15),
    aw.s('RD00172', 9),
    aw.s('6in', 6, 'From set contents.', 'Auto World 6 in straight'),
    aw.s('3in', 3, 'From set contents.', 'Auto World 3 in straight'),
    aw.c('RD00173', 9, 90),
    aw.c('6in-90', 6, 90, 'From set contents.', 'Auto World 6 in 90°'),
    aw.c('6in-45', 6, 45, 'From set contents.', 'Auto World 6 in 45°'),
    aw.c('9in-45', 9, 45, 'From set contents.', 'Auto World 9 in 45°'),
    aw.c('H0003', 12, 45),
    aw.c('H0062', 15, 45),
    aw.x('RD00174', 'Intersection · 9 in', aw.intersection, 'Published size.'),
    aw.x('RD00175', 'Crossover · 9 in', aw.swap, 'Published length.'),
    aw.x('RD00176', 'Lap counter · 9 in', aw.counter, 'Published length.'),
    aw.x('1000H', 'Squeeze track · 9 in', aw.squeeze(9), 'From set contents.'),
    aw.x('terminal', 'Terminal track · 15 in', aw.terminal(15), 'From set contents.', 'Auto World terminal'),
    aw.x(
      '178',
      'Adapter to Tyco · 3 in',
      aw.adapter('tyco-ho', WIDE),
      'One end has a Tyco connector; the slots spread a little.'
    ),
  ],
};

const ax = ho(NARROW);
const auroraSources: Source[] = [
  {
    id: 'aurora-1979',
    title: 'Aurora AFX catalogue 1979, pp. 25–28',
    url: 'https://slotracer.online/library/aurora/aurora-catalogue-1979.php',
    note: 'Part numbers and sizes in millimetres and inches.',
  },
  hoWidth,
  hoComparison,
];
const auroraAfx: System = {
  id: 'aurora-afx',
  title: 'Aurora A/FX (vintage)',
  manufacturer: 'Aurora',
  scale: 'HO / 1:64',
  width: HW,
  spacing: NARROW,
  color: HO_COLOR,
  remark: 'Vintage connectors: needs an adapter to modern AFX',
  sources: [...auroraSources, collector('AFX')],
  issues: [
    {
      field: 'Slot spacing',
      detail: '1⅜ in is an owner’s figure; photos in the 1979 catalogue agree with it.',
    },
    {
      field: 'Connectors',
      detail:
        'Vintage A/FX track does not plug into modern AFX / Tomy or into older Model Motoring track; adapters do.',
    },
    hoSpecial,
  ],
  intro: [
    'Aurora’s A/FX track of the 1970s and early 80s, with the part numbers of the 1979 catalogue.',
    'Curves nest in 3 inch steps, and a figure eight of six 9 inch curves and two 15 inch straights closes exactly.',
  ],
  excluded: [
    'Flex-Track, which has no fixed shape',
    'Service road turnoffs and single-lane pieces',
    '“S” bank: no size found',
    'Wide Super Model Motoring track (17xx)',
  ],
  pieces: [
    ax.s('2542', 15),
    ax.s('2517', 9),
    ax.s('2516', 7, 'From a collector’s list.'),
    ax.s('2527', 6),
    ax.s('2515', 5, 'From a collector’s list.'),
    ax.c('2518', 6, 90),
    ax.c('2540', 6, 45, 'From a collector’s list.'),
    ax.c('2519', 9, 90),
    ax.c('2514', 9, 45),
    ax.c('2528', 12, 45),
    ax.c('2533', 15, 45),
    ax.bank('2467', 9, 45, 'Four pieces make a half circle.', 4),
    ax.bank('2545', 12, 90, 'Two pieces make a half circle.', 2),
    ax.x('2534', 'Terminal track · 9 in', ax.terminal(9), 'Published length.'),
    ax.x('2535', 'Terminal track · 15 in', ax.terminal(15), 'Published length.'),
    ax.x('2550', 'Starter track · 15 in', A.straight(inch(15), HW, NARROW, { detail: 'finish' }), 'Published length.'),
    ax.x('2501', 'Wiggle · 9 in', ax.wiggle(9), 'Published length.'),
    ax.x('2539', 'Squeeze · 9 in', ax.squeeze(9), 'Published length.'),
    ax.x('2524', 'Criss-cross · 9 in', ax.swap, 'Published length; sold as a pair.', '2524', 2),
    ax.x('2523', 'Intersection · 9 in', ax.intersection, 'From a collector’s list.'),
    ax.x('2526', 'Lap counter · 9 in', ax.counter, 'From a collector’s list.'),
    ax.x(
      '70605',
      'Adapter to modern AFX / Tomy · 3 in',
      ax.adapter('afx-racing', NARROW),
      'One end has a modern AFX connector, which Auto World track also uses.'
    ),
  ],
};
const auroraTjet: System = {
  id: 'aurora-model-motoring',
  title: 'Aurora Model Motoring (T-Jet)',
  manufacturer: 'Aurora',
  scale: 'HO / 1:64',
  width: HW,
  spacing: NARROW,
  color: HO_COLOR,
  remark: 'Slot spacing estimated · lock and joiner track',
  sources: [
    {
      id: 'aurora-dealer',
      title: 'NJ Hobby: Aurora track list',
      url: 'https://njhobby.net/1-64/aurora/aurora_track.htm',
      note: 'Part numbers and sizes.',
    },
    collector('Thunderjet'),
    hoWidth,
    hoComparison,
  ],
  issues: [
    {
      field: 'Slot spacing',
      detail:
        '1⅜ in is an estimate: owners say A/FX kept the spacing of this older track. No measurement was found, and no set with a stated length to check against.',
    },
    { field: 'Connectors', detail: 'Lock and joiner track only plugs into itself; adapter 2551 leads to A/FX track.' },
    hoSpecial,
  ],
  intro: [
    'Aurora’s lock and joiner track of the 1960s, for Thunderjet cars.',
    'Sizes come from a dealer’s and a collector’s list, not from Aurora itself.',
  ],
  excluded: [
    'Service road turnoffs and single-lane pieces',
    'Curved criss-cross 1513',
    'Wide Super Model Motoring track (17xx)',
  ],
  pieces: [
    ax.s('1542', 15, 'From dealer and collector lists.'),
    ax.s('1517', 9, 'From dealer and collector lists.'),
    ax.s('1516', 7, 'From dealer and collector lists.'),
    ax.s('1527', 6, 'From dealer and collector lists.'),
    ax.s('1515', 5, 'From dealer and collector lists.'),
    ax.c('1518', 6, 90),
    ax.c('1540', 6, 45),
    ax.c('1519', 9, 90),
    ax.c('1514', 9, 45),
    ax.c('1528', 12, 45),
    ax.c('1533', 15, 45),
    ax.bank('1467', 9, 45, 'From dealer and collector lists.'),
    ax.x('1520', 'Terminal track · 9 in', ax.terminal(9), 'From dealer and collector lists.'),
    ax.x('1507', 'Starter track · 9 in', ax.road9({ detail: 'finish' }), 'From dealer and collector lists.'),
    ax.x('1501', 'Wiggle · 9 in', ax.wiggle(9), 'From dealer and collector lists.'),
    ax.x('1539', 'Squeeze · 9 in', ax.squeeze(9), 'From dealer and collector lists.'),
    ax.x('1524', 'Criss-cross · 9 in', ax.swap, 'From dealer and collector lists.'),
    ax.x('1523', 'Intersection · 9 in', ax.intersection, 'From dealer and collector lists.'),
    ax.x('1526', 'Lap counter · 9 in', ax.counter, 'From dealer and collector lists.'),
    ax.x('1506', 'Cobblestone · 9 in', ax.road9(), 'From dealer and collector lists.'),
    ax.x('1522', 'Railroad crossing · 9 in', ax.road9(), 'From dealer and collector lists; rails not drawn.'),
    ax.x('2551', 'Adapter to Aurora A/FX · 3 in', ax.adapter('aurora-afx', NARROW), 'Length assumed.'),
  ],
};

const ty = ho(WIDE);
const tyco: System = {
  id: 'tyco-ho',
  title: 'Tyco / Mattel HO',
  manufacturer: 'Tyco',
  scale: 'HO / 1:64',
  width: HW,
  spacing: WIDE,
  color: HO_COLOR,
  remark: 'Slot spacing from owners',
  sources: [
    {
      id: 'mattel-sheet',
      title: 'Mattel instruction sheet K4578',
      url: 'https://service.mattel.com/instruction_sheets/K4578-0520.PDF',
      note: 'Figure-eight layout with 9 in curves, a 15 in squeeze and 9 and 6 in straights.',
    },
    collector('Tyco'),
    {
      id: 'tyco-sets',
      title: 'Tyco Collectors: race sets',
      url: 'https://tycocollectors.com/models/',
      note: 'Set contents with their stated track length.',
    },
    hoWidth,
    hoComparison,
  ],
  issues: [
    {
      field: 'Slot spacing',
      detail: '1½ in is an owners’ figure. Lengths and radii agree with five sets and with Mattel’s own layout sheet.',
    },
    {
      field: 'Tyco and Mattel',
      detail:
        'Owners say Tyco Quick-Clik and Mattel track plug together, but one seller says the last Mattel generation does not. Try your own pieces first.',
    },
    hoSpecial,
  ],
  intro: [
    'Tyco’s Quick-Clik track and the Mattel track that followed it. The older TycoPro track has another connector.',
    'The named radius is the outer edge of the road; curves nest in 3 inch steps.',
  ],
  excluded: ['Loops, humps and jumps: no size found', 'Single-lane pieces', 'TycoPro track'],
  pieces: [
    ty.s('B5838', 15),
    ty.s('B5829', 9),
    ty.s('B5830', 6),
    ty.s('3in', 3, 'Late Mattel piece, 96899-9009.', '96899-9009'),
    ty.c('B5897', 6, 90),
    {
      ...ty.c('6in-45', 6, 45),
      sku: 'Tyco 6 in curve 45°',
      note: 'Rare; part number unknown. Piece G on the Formula Tyco 4-lane layout sheet, where it lies inside the 9 in 45° curve.',
    },
    ty.c('B5831', 9, 90),
    ty.c('B5846', 9, 45),
    ty.c('B5844', 12, 45),
    ty.bank('B5852', 9, 45, 'From a collector’s list.'),
    ty.x('B5832', 'Terminal track · 9 in', ty.terminal(9), 'Published length.'),
    ty.x('B5833', 'Terminal track · 15 in', ty.terminal(15), 'Published length.'),
    ty.x('B5872', 'Squeeze · 15 in', ty.squeeze(15), 'Published length.'),
    ty.x('B5841', 'Lane change · 9 in', ty.swap, 'Published length; the slots cross.'),
    ty.x('B5896', 'Intersection · 9 in', ty.intersection, 'Published size.'),
    ty.x('B5837', 'Railroad crossing · 9 in', ty.road9(), 'Published length; rails not drawn.'),
    ty.x('B5863', 'Lap counter · 9 in', ty.counter, 'Published length.'),
    ty.x(
      'adapter-afx',
      'Adapter to AFX / Auto World · 3 in',
      ty.adapter('afx-racing', NARROW),
      'Sold by Auto World (178) and others; the slots draw in a little.',
      'Tyco to AFX adapter'
    ),
  ],
};

const lifeLike: System = {
  id: 'life-like',
  title: 'Life-Like / Rokar HO',
  manufacturer: 'Life-Like',
  scale: 'HO / 1:64',
  width: HW,
  spacing: WIDE,
  color: HO_COLOR,
  remark: 'Slot spacing from owners',
  sources: [
    {
      id: 'll-dealer',
      title: 'Happy Hobby: Life-Like racing track',
      url: 'https://www.happyhobby.com/hobb_html/lifelike.htm',
      note: 'Part numbers and sizes.',
    },
    {
      id: 'll-dealer-2',
      title: 'Slot Car Central: Life-Like track',
      url: 'https://www.slotcarcentral.com/miva55/category/LTA7.html',
      note: '6 in straight, lane change and squeeze track.',
    },
    collector('LifeLike'),
    hoWidth,
    hoComparison,
  ],
  issues: [
    {
      field: 'Slot spacing',
      detail: '1½ in, from owners who say Life-Like shares Tyco’s spacing.',
    },
    {
      field: 'Set check',
      detail: 'Only one set could be checked: the 23 ft Daytona 500 comes out between 22 and 22.7 ft.',
    },
    hoSpecial,
  ],
  intro: [
    'Life-Like’s HO track, also sold under the Rokar name. It uses its own connector.',
    'Sizes come from dealers’ lists. The named radius is the outer edge of the road.',
  ],
  excluded: ['Flat 45° curves: none in the maker lists'],
  pieces: [
    ty.s('9934', 15, 'From dealers’ lists.'),
    ty.s('9930', 9, 'From dealers’ lists.'),
    ty.s('9931', 6, 'From dealers’ lists.'),
    ty.c('9927', 9, 90),
    ty.bank('9928', 12, 45, 'Only slightly banked, about 7°.'),
    { ...ty.bank('bank-9', 9, 45, 'From a collector’s list; part number unknown.'), sku: 'Life-Like 9 in bank' },
    ty.x('9145', 'Terminal track · 9 in', ty.terminal(9), 'From dealers’ lists.'),
    ty.x('9925', 'Lane change · 9 in', ty.swap, 'From dealers’ lists; the slots cross.'),
    ty.x('1442', 'Squeeze · 9 in', ty.squeeze(9), 'From dealers’ lists.'),
    ty.x('9926', 'Skid track · 15 in', ty.wiggle(15), 'From dealers’ lists.'),
    ty.x('9923', 'Lap counter · 9 in', ty.counter, 'From dealers’ lists.'),
    ty.x('intersection', 'Intersection · 9 in', ty.intersection, 'From a collector’s list.', 'Life-Like intersection'),
    ty.x('9932', 'Adapter to Tyco · 3 in', ty.adapter('tyco-ho', WIDE), 'One end has a Tyco connector.'),
    ty.x(
      '9933',
      'Adapter to AFX / Auto World · 3 in',
      ty.adapter('afx-racing', NARROW),
      'One end has a modern AFX connector; the slots draw in a little.'
    ),
  ],
};

const marchon: System = {
  id: 'marchon',
  title: 'Marchon MR-1 HO (estimated)',
  manufacturer: 'Marchon',
  scale: 'HO / 1:64',
  width: HW,
  spacing: WIDE,
  color: HO_COLOR,
  remark: 'Sizes from one collector: measure yours',
  sources: [collector('Marchon'), hoWidth],
  issues: [
    {
      field: 'All sizes',
      detail: 'From one collector’s list. No set with a parts list was found to check them against.',
    },
    { field: 'Slot spacing', detail: '1½ in is an estimate: an owner calls it almost identical to Tyco’s.' },
    {
      field: 'Curve names',
      detail:
        'Marchon named curves by their length along the road: its “12 in” and “6 in” curves both have a 9 in outer radius.',
    },
    hoSpecial,
  ],
  intro: [
    'Marchon’s MR-1 track of the 1980s and 90s. It does not plug into Tyco or AFX track.',
    'The least certain of the HO packs: measure your pieces before you rely on it.',
  ],
  excluded: ['Loop sections: no size found', 'Adapter to Micro Scalextric (L7658)'],
  pieces: [
    ty.s('88819', 15, 'From a collector’s list.'),
    ty.s('88820', 9, 'From a collector’s list.'),
    ty.s('88801', 6, 'From a collector’s list.'),
    ty.s('22186', 3, 'From a collector’s list.'),
    ty.c('66804', 9, 90, 'Sold as a “12 in curve”: that is its length, not its radius.'),
    ty.c('22143', 9, 45, 'Sold as a “6 in 45°”: that is its length, not its radius.'),
    ty.bank('22109', 9, 45, 'From a collector’s list.'),
    ty.x('88806', 'Terminal track · 9 in', ty.terminal(9), 'From a collector’s list.'),
    ty.x('88805', 'Lap counter · 9 in', ty.counter, 'From a collector’s list.'),
    ty.x('22126', 'Squeeze · 9 in', ty.squeeze(9), 'From a collector’s list.'),
    ty.x('22128', 'Lane change · 9 in', ty.swap, 'From a collector’s list; the slots cross.'),
    ty.x('22127', 'Wiggle · 15 in', ty.wiggle(15), 'From a collector’s list.'),
  ],
};
// ---------------------------------------------------------------- Scalextric Classic
const KW = 156,
  KS = 78,
  /** Slot spacing through the chicanes: read from the booklet's pictures. */
  KN = 40,
  kl = (code: string, name: string, L: number): SystemPiece => ({
    code,
    name: `${name} · ${L} mm`,
    category: 'Straights',
    p: A.straight(L, KW, KS),
    note: 'Published length.',
  }),
  kc = (
    code: string,
    name: string,
    inner: number,
    angle: number,
    note = 'Published angle and radius.'
  ): SystemPiece => ({
    code,
    name: `${name} · ${angle}°`,
    category: 'Curves',
    p: A.curve(inner, angle, KW, KS),
    note,
  }),
  kx = (code: string, name: string, p: P, note: string, qty: number | null = null): SystemPiece => ({
    code,
    name,
    category: 'Special track',
    p,
    approx: true,
    qty,
    note,
  });
const scalextricClassic: System = {
  id: 'scalextric-classic',
  title: 'Scalextric Classic',
  manufacturer: 'Scalextric',
  scale: '1:32',
  width: KW,
  spacing: KS,
  color: '#262a2e',
  remark: 'Joins Sport track with converter C8222',
  sources: [
    {
      id: 'sc-27',
      title: 'Scalextric: 27 Circuits, 1985, p. 3',
      url: 'https://slotracer.online/library/scalextric/27-circuits-for-scalextric.php',
      note: 'Part numbers, lengths, outer radii and angles, with pictures of every piece.',
    },
    {
      id: 'sc-36',
      title: 'Scalextric: 36 Track Plans, 1993',
      url: 'https://slotracer.online/library/scalextric/track-plans-03.php',
      note: 'Circuits with their parts and stated lap lengths.',
    },
    {
      id: 'sc-101',
      title: 'Scalextric: 101 Circuits (1960s)',
      url: 'https://slotracer.online/library/scalextric/scalextric-101-circuits.php',
      note: 'The older PT part numbers and the large radius curve.',
    },
    {
      id: 'sc-2000',
      title: 'Scalextric catalogue 2000, pp. 36–37',
      url: 'https://slotracer.online/library/scalextric/scalextric-catalogue-2000.php',
      note: 'The last Classic range: banked curve, rough terrain and rev start.',
    },
  ],
  issues: [
    {
      field: 'Curve radii',
      detail:
        'The booklets print outer radii of 215, 372 and 527 mm. The pack uses 214, 370 and 526, as on Sport track: with those, ten of fourteen published circuits come within 1% of their stated length.',
    },
    { field: 'Slot spacing', detail: '78 mm, half the road width. A photo gives about 80.' },
    {
      field: 'Large radius curve',
      detail: 'PT/84 has no printed radius; it is drawn nesting outside the outer curve.',
    },
    { field: 'Chicanes', detail: 'The close slot spacing (40 mm) is estimated from pictures.' },
    {
      field: 'Banked curve',
      detail:
        'C187 is tilted, so it is 144 mm wide on the plan (inner 208, outer 352 mm). It is drawn at the full 156 mm so its ends meet the other track.',
    },
    {
      field: 'Right-angle crossing',
      detail: 'Printed as 234 mm in one booklet and 229 mm in another; the pack uses 234.',
    },
  ],
  intro: [
    'The Scalextric track with ring and pin connectors, from the 1960s to about 2000. It has the same sizes as Sport track.',
    'Use the converter C8222 from the Scalextric Sport pack to join the two. There is no power base: controllers plug into any standard straight.',
  ],
  excluded: [
    'The rubber track of the first years (it shares this grid)',
    'Pit stop sections PT/91 to PT/94, dragster turn and lay-by: shape not dimensioned',
  ],
  pieces: [
    kl('C160', 'Standard straight', 350),
    kl('C159', 'Half straight', 175),
    kl('C158', 'Quarter straight', 87),
    kl('C157', 'Short straight', 78),
    kc('C152', 'Inner curve', 58, 45),
    kc('PT55', 'Half inner curve', 58, 22.5, 'Published angle; the radius of the inner curve.'),
    kc('C156', 'Double inner curve', 58, 90),
    kc('C151', 'Standard curve', 214, 45),
    kc('C154', 'Half standard curve', 214, 22.5),
    kc('C153', 'Outer curve', 370, 22.5),
    kc('PT84', 'Large radius curve', 526, 22.5, 'Published angle; the radius is worked out.'),
    {
      code: 'C187',
      name: 'Banked curve · 60°',
      category: 'Curves',
      p: A.curve(202, 60, KW, KS, { detail: 'banked' }),
      approx: true,
      note: 'Three make a half circle.',
    },
    kx('C168', 'Starting straight · 350 mm', A.straight(350, KW, KS, { detail: 'finish' }), 'Published length.'),
    kx('C182', 'Changeover · 350 mm', A.crossover(350, KW, KS), 'Published length; use them in pairs.', 2),
    kx(
      'C174',
      'Short chicane · 350 mm',
      A.narrowing(350, KW, KS, KN),
      'Sold as a pair: turn one round for the way out.',
      2
    ),
    kx('C176', 'Straight chicane · 350 mm', A.straight(350, KW, KN), 'Fits between the two short chicanes.'),
    kx('C179', 'Curved chicane · 45°', A.curve(214, 45, KW, KN), 'Fits between the two short chicanes.'),
    kx('C178', 'Skid chicane · 350 mm', A.pinch(A.straight(350, KW, KS), 22), 'Published length.'),
    kx('C249', 'Right-angle crossing · 234 mm', A.crossing(234, KW, KS), 'Published size.'),
    kx('C248', 'Hump bridge · 350 mm', A.straight(350, KW, KS, { detail: 'crest' }), 'Published length.'),
    kx('C164', 'Rough terrain · 350 mm', A.straight(350, KW, KS), 'Published length.'),
    kx('C367', 'Rev start · 175 mm', A.straight(175, KW, KS, box(50, 159, 76, 30, 'START')), 'Published length.'),
    kx('C277', 'Lap counter · 175 mm', A.straight(175, KW, KS, box(45, 159, 86, 50, 'LAPS')), 'Published length.'),
  ],
};

// ---------------------------------------------------------------- Micro Scalextric, both generations
const MW = 75,
  MS = 37.5,
  /** Centre radius 187.5 mm: its 45° and 90° arcs are the published 147 and 295 mm. */
  mc = (a: number, extra: Partial<P> = {}) => A.curve(150, a, MW, MS, extra),
  ms = (L: number, extra: Partial<P> = {}) => A.straight(L, MW, MS, extra),
  mx = (code: string, name: string, p: P, note: string, qty: number | null = null, sku = code): SystemPiece => ({
    code,
    sku,
    name,
    category: 'Special track',
    p,
    approx: true,
    qty,
    note,
  });
const microClassic: System = {
  id: 'micro-scalextric-classic',
  title: 'Micro Scalextric (1995–2018)',
  manufacturer: 'Scalextric',
  scale: '1:64',
  width: MW,
  spacing: MS,
  color: '#24272b',
  remark: 'Does not join the 9 V track from 2019',
  sources: [
    {
      id: 'mi-1996',
      title: 'Scalextric catalogue 1996, pp. 44–52',
      url: 'https://slotracer.online/library/scalextric/scalextric-catalogue-1996.php',
      note: 'Part numbers, straight lengths and curve arc lengths; sets with stated lap lengths.',
    },
    {
      id: 'mi-2000',
      title: 'Scalextric catalogue 2000, p. 41',
      url: 'https://slotracer.online/library/scalextric/scalextric-catalogue-2000.php',
      note: 'The same sizes, plus the lap counter and S chicane.',
    },
  ],
  issues: [
    {
      field: 'Width and slot spacing',
      detail: '75 and 37.5 mm are measured from catalogue photos, using the known lengths of the pieces.',
    },
    {
      field: 'Curve radius',
      detail:
        '187.5 mm to the middle of the road, worked out from the published arc lengths (147 and 295 mm). The figure-eight set only closes with it.',
    },
    {
      field: 'Set lengths',
      detail: 'Most sets come within 2% of their stated lap length, but three are 4 to 7% off.',
    },
  ],
  intro: [
    'The Micro Scalextric track sold from 1995 to 2018, for mains power. It does not join the later 9 V track.',
    'Straight lengths and curve arcs are published; there is one flat curve radius.',
  ],
  excluded: [
    'Hairpin G8000, island hazard G8002 and loops: shape not dimensioned',
    'MR1 track of 1994 and its converter G113',
  ],
  pieces: [
    {
      code: 'G101',
      name: 'Long straight · 375 mm',
      category: 'Straights',
      p: ms(375),
      qty: 2,
      note: 'Published length.',
    },
    {
      code: 'G102',
      name: 'Standard straight · 225 mm',
      category: 'Straights',
      p: ms(225),
      qty: 2,
      note: 'Published length.',
    },
    {
      code: 'G103',
      name: 'Short straight · 150 mm',
      category: 'Straights',
      p: ms(150),
      qty: 2,
      note: 'Published length.',
    },
    { code: 'G105', name: 'Curve · 90°', category: 'Curves', p: mc(90), qty: 2, note: 'Published arc length, 295 mm.' },
    { code: 'G106', name: 'Curve · 45°', category: 'Curves', p: mc(45), qty: 2, note: 'Published arc length, 147 mm.' },
    {
      code: 'G104',
      name: 'Banked curve · 45°',
      category: 'Curves',
      p: mc(45, { detail: 'banked' }),
      approx: true,
      qty: 2,
      note: 'Published arc length, 149 mm.',
    },
    mx('G107', 'Power base · 225 mm', ms(225, box(72, 78, 80, 26, 'POWER')), 'Published length.', 1),
    mx('G100', 'Chicane · 225 mm', A.pinch(ms(225), 14), 'Published length; the slot path is schematic.'),
    mx('G8001', 'S chicane · 375 mm', ms(375), 'Published length; drawn as a straight, because its shape is unknown.'),
    mx('G130', 'Lap counter · 225 mm', ms(225, box(72, 78, 80, 26, 'LAPS')), 'Published length.', 1),
  ],
};
const micro9v: System = {
  id: 'micro-scalextric-9v',
  title: 'Micro Scalextric 9 V (from 2019)',
  manufacturer: 'Scalextric',
  scale: '1:64',
  width: MW,
  spacing: MS,
  color: '#24272b',
  remark: 'Curve radius and width worked out',
  sources: [
    {
      id: 'mn-extension',
      title: 'Scalextric: track extension pack G8045',
      url: 'https://uk.scalextric.com/products/micro-scalextric-track-extension-pack-straights-curves-g8045',
      note: 'Six 150 mm straights and four Radius 2 curves, 1.48 m in all.',
    },
    {
      id: 'mn-stunt',
      title: 'Scalextric: stunt extension pack G8046',
      url: 'https://uk.scalextric.com/products/micro-scalextric-track-stunt-extension-pack-stunt-loop-g8046',
      note: 'The 75 mm straight.',
    },
    {
      id: 'mn-power',
      title: 'Scalextric: mains powered track piece G8043',
      url: 'https://uk.scalextric.com/products/micro-scalextric-mains-powered-track-piece-uk-g8043',
      note: 'Power base, 150 mm.',
    },
    {
      id: 'mn-2019',
      title: 'Scalextric catalogue 2019, pp. 6–13',
      url: 'https://slotracer.online/library/scalextric/scalextric-catalogue-2019.php',
      note: 'States that this track does not fit the 1998–2018 track.',
    },
  ],
  issues: [
    {
      field: 'Curve radius',
      detail:
        '187.5 mm to the middle of the road, worked out from the length of extension pack G8045. A figure-eight set closes with it.',
    },
    { field: 'Width and slot spacing', detail: '75 and 37.5 mm are estimated from product photos.' },
    { field: 'Lap counter', detail: 'Its length (75 mm) is a guess from the total length of pack G8048.' },
  ],
  intro: [
    'The Micro Scalextric track sold since 2019. It does not join the older Micro track.',
    'The 150 and 75 mm straights and the power base are published; the curve is worked out from the extension pack.',
  ],
  excluded: ['Loop pieces: they stand upright'],
  pieces: [
    {
      code: '150',
      sku: 'Micro 9V 150',
      name: 'Straight · 150 mm',
      category: 'Straights',
      p: ms(150),
      note: 'Published length.',
    },
    {
      code: '75',
      sku: 'Micro 9V 75',
      name: 'Short straight · 75 mm',
      category: 'Straights',
      p: ms(75),
      note: 'Published length.',
    },
    {
      code: 'R2-45',
      sku: 'Micro 9V R2',
      name: 'Radius 2 curve · 45°',
      category: 'Curves',
      p: mc(45),
      note: 'Radius worked out.',
    },
    mx('G8043', 'Power base · 150 mm', ms(150, box(35, 78, 80, 26, 'POWER')), 'Published length.', 1),
    mx('G8048', 'Lap counter · 75 mm', ms(75, box(5, 78, 65, 26, 'LAPS')), 'Estimated length.'),
  ],
};
// ---------------------------------------------------------------- Carrera Universal and Carrera 160
/** A plain piece whose size is as sure as its source: `group` is its catalogue tab. */
const plain = (code: string, name: string, p: P, note: string, qty: number | null = null): SystemPiece => ({
    code,
    name,
    category: p.type === 'curve' ? 'Curves' : 'Straights',
    p,
    qty,
    note,
  }),
  special = (code: string, name: string, p: P, note: string, qty: number | null = null): SystemPiece => ({
    code,
    name,
    category: p.type === 'curve' && p.detail === 'banked' ? 'Curves' : 'Special track',
    p,
    approx: true,
    qty,
    note,
  }),
  /** A curve whose slots swap sides halfway. */
  curvedSwap = (p: P): P => {
    const a = (p.widthMm - p.laneSpacingMm!) / 2,
      b = p.widthMm - a;
    return {
      ...p,
      laneRoutes: [
        [
          [0, a],
          [1, b],
        ],
        [
          [0, b],
          [1, a],
        ],
      ],
    };
  };
const UW = 178,
  US = 89,
  un = maker(UW, US);
const universal: System = {
  id: 'carrera-universal',
  title: 'Carrera Universal',
  manufacturer: 'Carrera',
  scale: '1:32',
  width: UW,
  spacing: US,
  color: '#2a2c2e',
  centreLine: true,
  remark: 'Sizes from a hobbyist track library',
  sources: [
    {
      id: 'cu-1966',
      title: 'Carrera catalogue 1966, p. 4',
      url: 'https://slotracer.online/library/carrera/carrera-catalogue-1966.php',
      note: 'Track pieces drawn at 1:20, with part numbers and pack quantities.',
    },
    {
      id: 'cu-1972',
      title: 'Carrera catalogue 1972/73, p. 5',
      url: 'https://slotracer.online/library/carrera/carrera-catalogue-1972.php',
      note: 'The later five-figure part numbers, and the angles of the banked curves.',
    },
    ultimate,
  ],
  issues: [
    {
      field: 'Lengths, width and slot spacing',
      detail: 'From a hobbyist track library; the 1:20 drawings in the 1966 catalogue agree with them.',
    },
    {
      field: 'Curve radii',
      detail:
        'Estimated: 178, 356, 534, 712 and 890 mm to the middle of the road, so the curves nest exactly. The hobbyist library says 3 to 11 mm more.',
    },
  ],
  intro: [
    'Carrera’s 1:32 track of the 1960s to 80s, with the dashed centre line. It is narrower than Evolution track.',
    'Part numbers are those of the 1970s: 510 in the 1966 catalogue became 50510.',
  ],
  excluded: [
    'Overpass, jump and single-lane pieces: no sure size',
    'Carrera Servo: slotless, and its radii are unknown',
  ],
  pieces: [
    plain('50510', 'Straight · 215 mm', un.s(215), 'Hobbyist library; the catalogue drawing agrees.', 4),
    plain('50513', 'Short straight · 90 mm', un.s(90), 'Published length.', 1),
    plain('50511', '1/3 straight · 72 mm', un.s(72), 'Hobbyist library; the catalogue drawing agrees.', 1),
    plain('50512', '1/4 straight · 53 mm', un.s(53), 'Hobbyist library.', 1),
    plain('50500', 'Curve 0 · 45°', un.c(178, 45), 'Radius estimated.', 4),
    plain('50501', 'Curve 1 · 22½°', un.c(356, 22.5), 'Radius estimated.', 4),
    plain('50502', 'Curve 2 · 22½°', un.c(534, 22.5), 'Radius estimated.', 4),
    plain('50503', 'Curve 3 · 11¼°', un.c(712, 11.25), 'Radius estimated.', 4),
    plain('50504', 'Curve 4 · 11¼°', un.c(890, 11.25), 'Radius estimated.', 4),
    special('50551', 'Banked curve 1 · 45°', un.c(349, 45, { detail: 'banked' }), 'Four make a half circle.', 4),
    special('50552', 'Banked curve 2 · 22½°', un.c(505, 22.5, { detail: 'banked' }), 'Four make a quarter circle.', 4),
    special('50520', 'Power straight · 215 mm', un.s(215, box(68, 181, 80, 30, 'POWER')), 'Hobbyist library.', 1),
    special(
      '50514',
      'Crossing · 178 mm',
      A.crossing(178, UW, US),
      'Hobbyist library; the catalogue drawing agrees.',
      1
    ),
    special('50530', 'Lane change · 215 mm', A.crossover(215, UW, US), 'Hobbyist library; the slots cross once.', 1),
    special(
      '50517',
      'Chicane · 215 mm',
      A.narrowing(215, UW, US, 43),
      'Length as drawn. Turn one round for the way out.',
      2
    ),
    special('50518', 'Narrow-lane straight · 215 mm', A.straight(215, UW, 43), 'Fits between two chicanes.', 2),
    special('50528', 'Rough road · 215 mm', un.s(215), 'Hobbyist library.', 4),
  ],
};
const c6 = maker(90, 45);
const carrera160: System = {
  id: 'carrera-160',
  title: 'Carrera 160',
  manufacturer: 'Carrera',
  scale: '1:60',
  width: 90,
  spacing: 45,
  color: '#2a2c2e',
  centreLine: true,
  remark: 'Sizes measured by a collector',
  sources: [
    {
      id: 'c160-parts',
      title: '124er.de: Carrera 160 track pieces',
      url: 'http://www.124er.de/carrera160/system/bahnteile/bahnteile.htm',
      note: 'A collector’s sizes, part numbers and pack quantities.',
    },
  ],
  issues: [
    {
      field: 'All sizes',
      detail: 'From one collector’s page. No set with a stated size was found to check them against.',
    },
  ],
  intro: [
    'Carrera’s small 1:60 slot track. It is the Universal system at half its width, with the same 215 mm straight.',
    'Curves nest: the outer diameters are 270, 450, 630 and 810 mm.',
  ],
  excluded: ['Jump 63547: it may never have been sold', 'Servo 160: slotless'],
  pieces: [
    plain('63510', 'Straight · 215 mm', c6.s(215), 'Collector’s measurement.', 4),
    plain('63511', '1/3 straight · 72 mm', c6.s(72), 'Collector’s measurement.'),
    plain('63512', '1/4 straight · 54 mm', c6.s(54), 'Collector’s measurement.'),
    plain('63500', 'Curve 0 · 90°', c6.c(90, 90), 'Outer diameter 270 mm.', 2),
    plain('63501', 'Curve 0 · 45°', c6.c(90, 45), 'Outer diameter 270 mm.', 4),
    plain('63502', 'Curve 1 · 45°', c6.c(180, 45), 'Outer diameter 450 mm.', 4),
    plain('63503', 'Curve 2 · 45°', c6.c(270, 45), 'Outer diameter 630 mm.', 4),
    plain('63504', 'Curve 3 · 45°', c6.c(360, 45), 'Outer diameter 810 mm.', 4),
    special('63551', 'Banked curve 1 · 45°', c6.c(180, 45, { detail: 'banked' }), 'Outer diameter 450 mm.', 4),
    special('63552', 'Banked curve 2 · 45°', c6.c(270, 45, { detail: 'banked' }), 'Outer diameter 630 mm.', 4),
    special('63520', 'Power straight · 215 mm', c6.s(215, box(68, 93, 80, 26, 'POWER')), 'Collector’s measurement.'),
    special('63514', 'Lane change · 215 mm', A.crossover(215, 90, 45), 'Use them in pairs.', 2),
  ],
};

// ---------------------------------------------------------------- Märklin Sprint
const sp = maker(150, 75);
const sprint: System = {
  id: 'maerklin-sprint',
  title: 'Märklin Sprint',
  manufacturer: 'Märklin',
  scale: '1:32',
  width: 150,
  spacing: 75,
  color: '#3a3c3e',
  remark: 'Road width worked out from nesting curves',
  sources: [
    {
      id: 'ms-treff',
      title: 'slotcar-treff.de: Märklin Sprint track pieces',
      url: 'https://www.slotcar-treff.de/maerklin-sprint/maerklin-sprint-schienen.htm',
      note: 'Piece sizes from the Märklin brochure, collected by an owner.',
    },
    {
      id: 'ms-second',
      title: 'maerklinsprint.hier-im-netz.de: track pieces',
      url: 'https://maerklinsprint.hier-im-netz.de/schienen.htm',
      note: 'A second collector with the same sizes.',
    },
  ],
  issues: [
    {
      field: 'Road width',
      detail: '150 mm is worked out: the brochure draws the 150, 300 and 450 mm curves side by side.',
    },
    { field: 'Set check', detail: 'No set with a stated size was found to check the pack against.' },
  ],
  intro: [
    'Märklin’s 1:32 system of the 1960s to 80s. Curve radii of 150, 300 and 450 mm are to the middle of the road.',
    'The 212.1 mm straight is the diagonal of a 150 mm square.',
  ],
  excluded: ['Ramps 1290 and 1291: no length found', 'Brake straight 1207: two pieces of 106 mm'],
  pieces: [
    plain('1205', 'Straight · 424.2 mm', sp.s(424.2), 'Brochure length, via collectors.'),
    plain('1206', 'Straight · 300 mm', sp.s(300), 'Brochure length, via collectors.'),
    plain('1201', 'Straight · 150 mm', sp.s(150), 'Brochure length, via collectors.', 4),
    plain('1202', 'Straight · 106 mm', sp.s(106), 'Brochure length, via collectors.'),
    plain('1203', 'Straight · 62.1 mm', sp.s(62.1), 'Brochure length, via collectors.'),
    plain('1204', 'Straight · 44 mm', sp.s(44), 'Brochure length, via collectors.'),
    plain('1220', 'Curve 150 mm · 90°', sp.c(150, 90), 'Brochure radius, via collectors.'),
    plain('1221', 'Curve 150 mm · 45°', sp.c(150, 45), 'Brochure radius, via collectors.'),
    plain('1241', 'Curve 300 mm · 45°', sp.c(300, 45), 'Brochure radius, via collectors.'),
    plain('1261', 'Curve 450 mm · 45°', sp.c(450, 45), 'Brochure radius, via collectors.'),
    special('1248', 'Banked curve 300 mm · 45°', sp.c(300, 45, { detail: 'banked' }), 'Via collectors.', 4),
    special('1268', 'Banked curve 450 mm · 45°', sp.c(450, 45, { detail: 'banked' }), 'Via collectors.', 4),
    special('1200', 'Power straight · 212.1 mm', sp.s(212.1, box(66, 153, 80, 30, 'POWER')), 'Via collectors.'),
    special(
      '1216',
      'Narrowing · 150 mm',
      A.narrowing(150, 150, 75, 38),
      'Two are needed: turn one round for the way out.'
    ),
    special('1217', 'Lane change · 212.1 mm', A.crossover(212.1, 150, 75), 'Via collectors.'),
    special('1227', 'Lane-change curve 150 mm · 90°', curvedSwap(sp.c(150, 90)), 'Via collectors.'),
    special('1247', 'Lane-change curve 300 mm · 45°', curvedSwap(sp.c(300, 45)), 'Via collectors.'),
  ],
};

// ---------------------------------------------------------------- Faller AMS: curves by their published outer diameter
const FW = 80,
  FS = 34,
  fa = {
    s: (L: number, extra: Partial<P> = {}) => A.straight(L, FW, FS, extra),
    c: (diameter: number, a: number, extra: Partial<P> = {}) => A.curve(diameter / 2 - FW, a, FW, FS, extra),
  };
const faller: System = {
  id: 'faller-ams',
  title: 'Faller AMS',
  manufacturer: 'Faller',
  scale: 'HO',
  width: FW,
  spacing: FS,
  color: '#55585a',
  remark: 'Catalogue sizes · curves of 310 and 540 mm do not nest',
  sources: [
    {
      id: 'fa-1971',
      title: 'Faller catalogue 1971, pp. 6, 10 and 11',
      url: 'https://slotracer.online/library/faller/faller-catalogue-1971.php',
      note: 'Part numbers, lengths, outer diameters and angles, with drawings at 1:10.',
    },
    {
      id: 'fa-1965',
      title: 'Faller catalogue 1965, p. 12',
      url: 'https://slotracer.online/library/faller/faller-catalogue-1965.php',
      note: 'Earlier part numbers and set sizes.',
    },
    {
      id: 'fa-collector',
      title: '124er.de: small-scale track compared',
      url: 'http://www.124er.de/carrera160/system/bahnteile/bahnteile.htm',
      note: 'A collector’s road width (80 mm) and slot spacing (34 mm).',
    },
  ],
  issues: [
    {
      field: 'Width and slot spacing',
      detail: '80 and 34 mm are a collector’s figures; the catalogue drawings agree within a millimetre.',
    },
    {
      field: 'Curves',
      detail: 'The 310 mm curve does not touch the 540 mm one: the catalogue itself leaves a 35 mm gap between them.',
    },
    { field: 'Smallest curve', detail: '220 mm across in the 1971 catalogue; an earlier one says 210.' },
    { field: 'Joint play', detail: 'Two catalogue sets need up to 15 mm of play in the joints to close.' },
  ],
  intro: [
    'Faller’s auto-motor-sport road system for HO model railways, from the 1960s to the 80s.',
    'Lengths and outer diameters are printed in the catalogues.',
  ],
  excluded: [
    'Junctions, single-lane pieces, S-curves and the 180° hairpin: no sure size',
    'Loop 4747: it stands upright',
  ],
  pieces: [
    plain('4120', 'Straight · 200 mm', fa.s(200), 'Published length.', 2),
    plain('4110', 'Straight · 100 mm', fa.s(100), 'Published length.', 4),
    {
      ...plain('4121-50', 'Short straight · 50 mm', fa.s(50), 'Published length; comes in set 4121.'),
      sku: '4121 (50 mm)',
    },
    {
      ...plain('4121-30', 'Short straight · 30 mm', fa.s(30), 'Published length; comes in set 4121.'),
      sku: '4121 (30 mm)',
    },
    plain('4491', 'Curve ⌀ 220 mm · 90°', fa.c(220, 90), 'Published outer diameter.', 2),
    plain('4390', 'Curve ⌀ 310 mm · 90°', fa.c(310, 90), 'Published outer diameter.', 2),
    plain('4360', 'Curve ⌀ 310 mm · 60°', fa.c(310, 60), 'Published outer diameter.'),
    plain('4345', 'Curve ⌀ 310 mm · 45°', fa.c(310, 45), 'Published outer diameter.'),
    plain('4330', 'Curve ⌀ 310 mm · 30°', fa.c(310, 30), 'Published outer diameter.'),
    {
      ...plain('4492-90', 'Curve ⌀ 380 mm · 90°', fa.c(380, 90), 'One of these comes in set 4492.'),
      sku: '4492 (90°)',
    },
    { ...plain('4492-45', 'Curve ⌀ 380 mm · 45°', fa.c(380, 45), 'Two of these come in set 4492.'), sku: '4492 (45°)' },
    plain('4245', 'Curve ⌀ 540 mm · 45°', fa.c(540, 45), 'Published outer diameter.', 2),
    special('4771', 'Banked curve ⌀ 380 mm · 45°', fa.c(380, 45, { detail: 'banked' }), 'Banked 30°.', 2),
    special('4772', 'Banked curve ⌀ 540 mm · 22½°', fa.c(540, 22.5, { detail: 'banked' }), 'Banked 30°.', 4),
    special('4702', 'Power straight · 200 mm', fa.s(200, box(60, 83, 80, 26, 'POWER')), 'Published length.', 1),
    special('4740', 'Lap counter · 200 mm', fa.s(200, box(60, 83, 80, 26, 'LAPS')), 'Published length.', 1),
    special('4728', 'Lane change · 200 mm', A.crossover(200, FW, FS), 'Length measured from the drawing.', 2),
    special('4726', 'Narrowing · 200 mm', A.pinch(fa.s(200), 12), 'Published length; the slot path is schematic.', 1),
    special(
      '4722',
      'Double crossing · 200 mm',
      A.crossing(200, FW, FS),
      'Published size; comes with a 50 mm straight.',
      1
    ),
    special('4731', 'Railway crossing · 50 mm', fa.s(50), 'Published length; rails not drawn.', 1),
    special('4741', 'Hump · 50 mm', fa.s(50, { detail: 'crest' }), 'Published length.', 4),
  ],
};

// ---------------------------------------------------------------- Artin, two unrelated widths
const A4W = 114.3,
  A4S = 54,
  a4 = maker(A4W, A4S),
  AL = 177.8,
  A3W = 163,
  A3S = 81,
  a3 = maker(A3W, A3S),
  uracer = (file: string, archived: string): Source => ({
    id: 'uracer',
    title: `Ultimate Racer library ${file} (archived 2008)`,
    url: `https://web.archive.org/web/${archived}/http://www.uracerweb.org/Library/${file}`,
    note: 'Hobbyist track library with widths, slot spacing, lengths, radii and angles.',
  });
const artin43: System = {
  id: 'artin-143',
  title: 'Artin 1:43',
  manufacturer: 'Artin',
  scale: '1:43',
  width: A4W,
  spacing: A4S,
  color: '#2b2d30',
  remark: 'Sizes from a hobbyist track library',
  sources: [
    uracer('Artin43.txt', '20081203162014'),
    {
      id: 'artin-list',
      title: 'Artin slot cars: 1:43 track list (archived 2003)',
      url: 'https://web.archive.org/web/20031202015437/http://www.artinslotcars.com:80/Artin143Track.htm',
      note: 'Part numbers and names from the American distributor.',
    },
    {
      id: 'artin-sheet',
      title: 'Artin instruction sheet, set 144050 (archived 2006)',
      url: 'https://web.archive.org/web/2006/http://www.artinslotcars.com:80/ELEC144050POWERPASSERBRICKYARD4004LANE143.jpg',
      note: 'A scale drawing that agrees with the width and both curve radii.',
    },
  ],
  issues: [
    {
      field: 'All sizes',
      detail:
        'From a hobbyist track library; Artin’s own instruction sheet agrees when measured. One owner measured the straight at 172 mm instead of 177.8, so check yours.',
    },
    {
      field: 'Set lengths',
      detail: 'Three sets come within 4% of the length on their box, which Artin printed in whole feet.',
    },
  ],
  intro: [
    'Artin’s small track, sold under many shop brands. It is a different system from Artin’s 1:32 track.',
    'The two curves nest: R1 turns 45° a piece and R2 30°.',
  ],
  excluded: [
    'Power Passer crossover, pit entry and exit: no sure size',
    'Humps, dips, loop and single-lane squiggles: no size found',
  ],
  pieces: [
    plain('4001', 'Straight · 177.8 mm', a4.s(AL), 'Hobbyist library.'),
    plain('4015', 'Half straight · 111.1 mm', a4.s(111.1), 'Hobbyist library.'),
    plain('4002', 'R1 curve · 45°', a4.c(177.8, 45), 'Hobbyist library; Artin’s drawing agrees.'),
    plain('4902', 'R2 curve · 30°', a4.c(292.1, 30), 'Hobbyist library; Artin’s drawing agrees.'),
    special('4009', 'Banked R1 curve · 45°', a4.c(177.8, 45, { detail: 'banked' }), 'Hobbyist library.'),
    special('4008', 'Power straight · 177.8 mm', a4.s(AL, box(49, 117, 80, 30, 'POWER')), 'Hobbyist library.'),
    special('4013', 'Lap counter · 177.8 mm', a4.s(AL, box(49, 117, 80, 30, 'LAPS')), 'Hobbyist library.'),
    special('4003', 'Crossover · 177.8 mm', A.crossover(AL, A4W, A4S), 'Hobbyist library.'),
    special('4004', 'Squeeze · 177.8 mm', A.pinch(a4.s(AL), 24), 'Hobbyist library; the slot path is schematic.'),
    special('4005', 'Squeeze to narrow · 177.8 mm', A.narrowing(AL, A4W, A4S, 38.3), 'Turn one round for the way out.'),
    special('4006', 'Narrow-lane straight · 177.8 mm', A.straight(AL, A4W, 38.3), 'Fits between two pieces 4005.'),
    special('4917', 'R2 crossover curve · 60°', curvedSwap(a4.c(292.1, 60)), 'Hobbyist library.'),
    special('4705', 'Rough road · 177.8 mm', a4.s(AL), 'Hobbyist library.'),
  ],
};
const artin32: System = {
  id: 'artin-132',
  title: 'Artin 1:32',
  manufacturer: 'Artin',
  scale: '1:32',
  width: A3W,
  spacing: A3S,
  color: '#2b2d30',
  remark: 'Sizes from a hobbyist track library',
  sources: [
    uracer('Artin.txt', '20081203172952'),
    {
      id: 'artin-parts',
      title: 'Artin slot cars: 1:32 track pieces (archived 2006)',
      url: 'https://web.archive.org/web/2006/http://www.artinslotcars.com:80/Track.jpg',
      note: 'Picture of the pieces with their part numbers.',
    },
  ],
  issues: [
    {
      field: 'All sizes',
      detail:
        'From a hobbyist track library. The Speed Challenge set comes within 2 cm of its stated 11.19 m, but the printed size of another set is 8% narrower than worked out.',
    },
  ],
  intro: [
    'Artin’s larger track for 1:32 cars. It does not join Artin’s 1:43 track.',
    'Four curve sizes nest, to within 2 mm.',
  ],
  excluded: ['Pieces found only as cut-down versions'],
  pieces: [
    plain('5711', 'Straight · 267 mm', a3.s(267), 'Hobbyist library.'),
    plain('5756', 'Half straight · 133 mm', a3.s(133), 'Hobbyist library.'),
    plain('5712', 'R1 curve · 60°', a3.c(231.5, 60), 'Hobbyist library.'),
    plain('5784', 'R1 curve · 30°', a3.c(231.5, 30), 'Hobbyist library.'),
    plain('5718', 'R2 curve · 30°', a3.c(392.5, 30), 'Hobbyist library.'),
    plain('5716', 'R2 curve · 15°', a3.c(392.5, 15), 'Hobbyist library.'),
    plain('5755', 'R3 curve · 22½°', a3.c(555.5, 22.5), 'Hobbyist library.'),
    plain('5785', 'R4 curve · 11¼°', a3.c(718.5, 11.25), 'Hobbyist library.'),
    special('5714', 'Banked R1 curve · 30°', a3.c(231.5, 30, { detail: 'banked' }), 'Hobbyist library.'),
    special('5719', 'Power straight · 267 mm', a3.s(267, box(93, 166, 80, 30, 'POWER')), 'Hobbyist library.'),
    special('5721', 'Lap counter · 267 mm', a3.s(267, box(93, 166, 80, 30, 'LAPS')), 'Hobbyist library.'),
    special('5713', 'Crossover · 267 mm', A.crossover(267, A3W, A3S), 'Hobbyist library.'),
    special('5717', 'Squeeze · 268 mm', A.pinch(a3.s(268), 36), 'Hobbyist library; the slot path is schematic.'),
  ],
};
const SYSTEMS: System[] = [
  scalextricClassic,
  universal,
  sprint,
  artin32,
  artin43,
  carrera160,
  microClassic,
  micro9v,
  autoWorld,
  auroraAfx,
  auroraTjet,
  tyco,
  lifeLike,
  marchon,
  faller,
  airfix,
  vip,
  strombecker,
  revell,
  jouef,
  eldon,
];
export { SYSTEMS };
export type { System, SystemPiece };
