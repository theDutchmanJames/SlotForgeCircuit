// The systems of track-packs/tools/more-systems.ts, checked against sets their makers sold.
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path'),
  F: typeof import('./core.ts') = require('./core.ts');
const INCH = 25.4;
/** A definition of a bundled pack's piece, by the code after the colon of its id. */
function pieces(dir: string, ...codes: string[]): SF.PieceDefinition[] {
  // any: pack.json read from disk
  const pack: Record<string, any> = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../track-packs', dir, 'pack.json'), 'utf8')
  );
  return codes.map(code => {
    const d = pack.pieces.find((p: { id: string }) => p.id.endsWith(':' + code));
    assert.ok(d, dir + ':' + code);
    return F.validateDefinition({
      id: d.id,
      name: d.name,
      sku: d.manufacturerSku,
      family: pack.id,
      pack: pack.title,
      status: 'nominal',
      parameters: d.geometry.parameters,
      mirror: true,
    });
  });
}
/** Lays pieces end to end ('L' turns a curve left): the gap left at the join, the mean lap and the size. */
function laid(steps: [SF.PieceDefinition, number, 'L'?][]) {
  const defs = Object.fromEntries(steps.map(([d]) => [d.id, d])),
    items: SF.PlacedPiece[] = [];
  let out = 1,
    first = 0;
  for (const [d, count, left] of steps)
    for (let i = 0; i < count; i++) {
      let p = F.pose(d);
      const end = left ? 1 : 0;
      if (items.length) p = F.join(p, d, end, F.ports(items.at(-1)!, defs)[out]);
      else first = end;
      out = 1 - end;
      items.push(p);
    }
  const a = F.ports(items[0], defs)[first].position,
    b = F.ports(items.at(-1)!, defs)[out].position,
    [, , width, height] = F.bounds(items, defs);
  return {
    gap: Math.hypot(a[0] - b[0], a[1] - b[1]),
    size: [width, height],
    length: items.reduce((n, p) => n + defs[p.definitionId].geometry.centrelineLengthMm!, 0),
  };
}
const within = (value: number, stated: number, margin: number, what: string) =>
  assert.ok(Math.abs(value - stated) <= margin, `${what}: ${value.toFixed(1)}, stated ${stated.toFixed(1)}`);
test('Airfix: the MR7 oval has its stated size, and the figure eight closes', () => {
  const [S, H, C90, C45] = pieces('airfix-motor-ace', '5056', '5030', '5060', '5032'),
    oval = laid([
      [S, 1],
      [H, 1],
      [C90, 2],
      [S, 1],
      [H, 1],
      [C90, 2],
    ]);
  assert.ok(oval.gap < 0.01);
  // 40 × 18 in, 7 ft of track.
  within(oval.size[0], 40 * INCH, 10, 'length');
  within(oval.size[1], 18 * INCH, 1, 'width');
  within(oval.length, 84 * INCH, 6 * INCH, 'track'); // stated in whole feet
  // MR11: 225° each way with 2½ and ½ double straights between.
  const eight = laid([
    [S, 2],
    [H, 1],
    [C90, 2],
    [H, 1],
    [C45, 1],
    [S, 2],
    [H, 1],
    [C90, 2, 'L'],
    [H, 1],
    [C45, 1, 'L'],
  ]);
  assert.ok(eight.gap < 2, String(eight.gap));
  within(eight.length, 11 * 12 * INCH, 6 * INCH, 'MR11 track');
});
test('Airfix: the curves nest one road width apart, and the tapers meet the chicane extension', () => {
  const [a, b, c] = pieces('airfix-motor-ace', '5032', '5057', '5072').map(d => d.parameters.innerRadiusMm!);
  assert.ok(Math.abs(b - a - 6 * INCH) < 1e-6 && Math.abs(c - b - 6 * INCH) < 1e-6);
  const [taper, middle] = pieces('airfix-motor-ace', '5045', '5090'),
    spacing = (d: SF.PieceDefinition, end: number) => {
      const [p, q] = d.geometry.connectors[end].lanes!.map(l => l.position);
      return Math.hypot(p[0] - q[0], p[1] - q[1]);
    };
  assert.ok(Math.abs(spacing(taper, 1) - spacing(middle, 0)) < 1e-6);
  assert.ok(Math.abs(spacing(taper, 0) - 3 * INCH) < 1e-6);
});
test('VIP: the oval has its stated size, and the figure eight closes', () => {
  const [S, C] = pieces('vip-viptrak', 'ST1375', 'CT245'),
    oval = laid([
      [S, 2],
      [C, 4],
      [S, 2],
      [C, 4],
    ]);
  assert.ok(oval.gap < 0.01);
  // FR1100: 4 ft 9 in × 2 ft 5 in.
  within(oval.size[0], 57 * INCH, 20, 'length');
  within(oval.size[1], 29 * INCH, 5, 'width');
  const eight = laid([
    [S, 4],
    [C, 5],
    [S, 4],
    [C, 5, 'L'],
  ]);
  assert.ok(eight.gap < 1, String(eight.gap));
});
test('Jouef: set 390 has its stated 2.80 m of track', () => {
  const [S, C] = pieces('jouef-record-64', '310', '320');
  within(6 * S.geometry.centrelineLengthMm! + 6 * C.geometry.centrelineLengthMm!, 2800, 20, 'track');
});
test('Strombecker and Revell: ovals close, and the two curve sizes nest', () => {
  for (const [dir, straight, small, large] of [
    ['strombecker', '9195', 'R1-60', '9185'],
    ['revell-raceway', 'R3600', 'R3601', 'R3610'],
  ]) {
    const [S, C, D] = pieces(dir, straight, small, large);
    assert.ok(Math.abs(D.parameters.innerRadiusMm! - C.parameters.innerRadiusMm! - 7 * INCH) < 1e-6);
    for (const [curve, half] of [
      [C, 3],
      [D, 6],
    ] as [SF.PieceDefinition, number][])
      assert.ok(
        laid([
          [S, 1],
          [curve, half],
          [S, 1],
          [curve, half],
        ]).gap < 0.01
      );
  }
});
test('Eldon: the International 500 layout closes and is four feet wide', () => {
  const [S, D, C, B] = pieces('eldon', '6-26-829', '6-26-432', '6-26-565', '6-26-813'),
    lap = laid([
      [D, 3],
      [C, 4, 'L'],
      [S, 1],
      [C, 2],
      [S, 1],
      [C, 2],
      [S, 1],
      [D, 1],
      [C, 2],
      [D, 1],
      [C, 6, 'L'],
      [D, 5],
      [S, 1],
      [B, 4, 'L'],
    ]);
  assert.ok(lap.gap < 0.5, String(lap.gap));
  within(lap.size[1], 48 * INCH, 1, 'width');
});
test('Tyco: the 6 in 45° curve lies inside the 9 in one, as on the Formula Tyco 4-lane sheet', () => {
  const [G45, E45, A90] = pieces('tyco-ho', '6in-45', 'B5846', 'B5897'),
    p = G45.parameters,
    outer = E45.parameters;
  assert.equal(p.angleDeg, 45);
  // Its outside edge is the inside edge of the 9 in curve; two of them make the 6 in 90° curve.
  assert.ok(Math.abs(p.innerRadiusMm! + p.widthMm - outer.innerRadiusMm!) < 1e-6);
  assert.equal(p.innerRadiusMm, A90.parameters.innerRadiusMm);
  assert.equal(p.laneSpacingMm, outer.laneSpacingMm);
});
test('HO: the figure eights of Mattel and Aurora close, and sets have their stated length', () => {
  const [S15, S9, S6, C9, squeeze] = pieces('tyco-ho', 'B5838', 'B5829', 'B5830', 'B5831', 'B5872');
  // Mattel K4578: six 9 in curves, a 15 in squeeze on one diagonal and 9 + 6 in on the other.
  const mattel = laid([
    [squeeze, 1],
    [C9, 3],
    [S9, 1],
    [S6, 1],
    [C9, 3, 'L'],
  ]);
  assert.ok(mattel.gap < 0.01, String(mattel.gap));
  const feet = (list: [SF.PieceDefinition, number][]) =>
    list.reduce((n, [d, count]) => n + d.geometry.centrelineLengthMm! * count, 0) / INCH / 12;
  // Tyco 6212 U-Turn Chase, 10 ft; Harley-Davidson 6216, 13 ft.
  within(
    feet([
      [C9, 6],
      [S9, 3],
      [S6, 1],
      [S15, 1],
    ]),
    10,
    0.25,
    'U-Turn Chase'
  );
  within(
    feet([
      [C9, 8],
      [S6, 1],
      [S9, 1],
      [S15, 3],
    ]),
    13,
    0.25,
    'Harley-Davidson'
  );
  const [A15, A9] = pieces('aurora-afx', '2542', '2519');
  const aurora = laid([
    [A15, 1],
    [A9, 3],
    [A15, 1],
    [A9, 3, 'L'],
  ]);
  assert.ok(aurora.gap < 0.01);
});
test('Scalextric Classic: a published lap length and a closed oval; the chicanes meet', () => {
  const [S, H, inner, standard, taper, middle, bend] = pieces(
    'scalextric-classic',
    'C160',
    'C159',
    'C152',
    'C151',
    'C174',
    'C176',
    'C179'
  );
  for (const curve of [inner, standard])
    assert.ok(
      laid([
        [S, 1],
        [H, 1],
        [curve, 4],
        [S, 1],
        [H, 1],
        [curve, 4],
      ]).gap < 0.01
    );
  assert.equal(standard.parameters.innerRadiusMm! - inner.parameters.innerRadiusMm!, 156);
  const ends = (d: SF.PieceDefinition) => {
    const p = F.pose(d);
    return F.ports(p, { [d.id]: d });
  };
  for (const d of [middle, bend]) assert.equal(F.compatible(ends(taper)[1], ends(d)[0]), true, d.name);
  assert.equal(F.compatible(ends(taper)[1], ends(S)[0]), false);
});
test('Micro Scalextric: curve arcs are the published 147 and 295 mm, and the pack G8045 is 1.48 m', () => {
  const [C90, C45] = pieces('micro-scalextric-classic', 'G105', 'G106');
  within(C90.geometry.centrelineLengthMm!, 295, 1, '90° arc');
  within(C45.geometry.centrelineLengthMm!, 147, 1, '45° arc');
  const [S, R2] = pieces('micro-scalextric-9v', '150', 'R2-45');
  within(6 * S.geometry.centrelineLengthMm! + 4 * R2.geometry.centrelineLengthMm!, 1480, 10, 'G8045');
});
test('Connectors: Auto World joins AFX; adapters and only adapters join the other systems', () => {
  const end = (dir: string, code: string, i: number) => {
      const [d] = pieces(dir, code);
      return F.ports(F.pose(d), { [d.id]: d })[i];
    },
    joins = (a: [string, string, number], b: [string, string, number]) => F.compatible(end(...a), end(...b));
  const afx: [string, string, number] = ['afx-racing', '70600', 0],
    tyco: [string, string, number] = ['tyco-ho', 'B5838', 0],
    life: [string, string, number] = ['life-like', '9934', 0],
    vintage: [string, string, number] = ['aurora-afx', '2542', 0],
    tjet: [string, string, number] = ['aurora-model-motoring', '1542', 0],
    auto: [string, string, number] = ['auto-world', 'RD00171', 0];
  assert.equal(joins(auto, afx), true);
  for (const [a, b] of [
    [tyco, afx],
    [life, tyco],
    [vintage, afx],
    [tjet, vintage],
    [tyco, auto],
    [['marchon', '88819', 0], tyco],
    [
      ['micro-scalextric-9v', '150', 0],
      ['micro-scalextric-classic', 'G103', 0],
    ],
    [
      ['strombecker', '9195', 0],
      ['revell-raceway', 'R3600', 0],
    ],
  ] as [[string, string, number], [string, string, number]][])
    assert.equal(joins(a, b), false, a[0] + ' / ' + b[0]);
  // Each adapter: its near end fits its own system, its far end the other one.
  for (const [dir, code, own, other] of [
    ['auto-world', '178', auto, tyco],
    ['tyco-ho', 'adapter-afx', tyco, afx],
    ['tyco-ho', 'adapter-afx', tyco, auto],
    ['life-like', '9932', life, tyco],
    ['life-like', '9933', life, afx],
    ['aurora-afx', '70605', vintage, afx],
    ['aurora-model-motoring', '2551', tjet, vintage],
  ] as [string, string, [string, string, number], [string, string, number]][]) {
    assert.equal(joins([dir, code, 0], own), true, code + ' near end');
    assert.equal(joins([dir, code, 1], other), true, code + ' far end');
    assert.equal(joins([dir, code, 1], own), false, code + ' ends differ');
  }
});
test('Scalextric: the converter C8222 joins Sport track to Classic', () => {
  const pack = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../track-packs/scalextric-sport-digital/pack.json'), 'utf8')
    ),
    raw = pack.pieces.find((p: { id: string }) => p.id.endsWith(':C8222')),
    d = F.validateDefinition({ id: raw.id, name: raw.name, family: pack.id, parameters: raw.geometry.parameters }),
    [near, far] = F.ports(F.pose(d), { [d.id]: d }),
    [S] = pieces('scalextric-classic', 'C160'),
    classic = F.ports(F.pose(S), { [S.id]: S })[0];
  assert.equal(F.compatible(far, classic), true);
  assert.equal(F.compatible(near, classic), false);
});
test('Faller: the Junior set has the size drawn in the catalogue', () => {
  const [S, C] = pieces('faller-ams', '4120', '4390'),
    oval = laid([
      [S, 2],
      [C, 2],
      [S, 2],
      [C, 2],
    ]);
  assert.ok(oval.gap < 0.01);
  within(oval.size[0], 716, 10, 'length');
  // Stated 35 cm; the curve alone is 31 cm across.
  assert.ok(Math.abs(oval.size[1] - 310) < 0.01);
});
test('Curves of the other systems nest one road width apart', () => {
  for (const [dir, ...codes] of [
    ['carrera-universal', '50500', '50501', '50502', '50503', '50504'],
    ['carrera-160', '63501', '63502', '63503', '63504'],
    ['maerklin-sprint', '1221', '1241', '1261'],
    ['artin-143', '4002', '4902'],
    ['artin-132', '5712', '5718', '5755', '5785'],
  ]) {
    const curves = pieces(dir, ...codes);
    curves.slice(1).forEach((d, i) => {
      const step = d.parameters.innerRadiusMm! - curves[i].parameters.innerRadiusMm!;
      assert.ok(Math.abs(step - d.parameters.widthMm) < (dir === 'artin-132' ? 2.5 : 1e-6), d.name + ': ' + step);
    });
  }
});
test('Chicanes of Carrera Universal and Artin meet their narrow straights', () => {
  for (const [dir, taper, narrow] of [
    ['carrera-universal', '50517', '50518'],
    ['artin-143', '4005', '4006'],
  ]) {
    const [a, b] = pieces(dir, taper, narrow).map(d => F.ports(F.pose(d), { [d.id]: d }));
    assert.equal(F.compatible(a[1], b[0]), true, dir);
    assert.equal(F.compatible(a[0], b[0]), false, dir);
  }
});
test('Carrera curve switches leave their lane on the straight and join the other in the curve', () => {
  // How far across the change is (0 to 1) at points along the road, read from top views of the real pieces.
  const outToIn = [
      [200, 0.11],
      [300, 0.31],
      [345, 0.4],
      [456, 0.625],
      [557, 0.835],
    ],
    inToOut = [
      [209, 0.13],
      [345, 0.38],
      [437, 0.66],
      [531, 0.87],
    ];
  for (const [code, inner, start, measured] of [
    ['30362', 0, 0, inToOut],
    ['30363', 0, 1, outToIn],
    ['30364', 1, 1, inToOut],
    ['30365', 1, 0, outToIn],
  ] as [string, number, number, number[][]][]) {
    const [d] = pieces('carrera-evolution-digital', code),
      [route] = d.geometry.alternateLanePaths!,
      // any: a sampled segment, which this route always is
      { points, referenceFractions } = route.segments[0] as any;
    assert.equal(route.fromLaneIndex, start, code);
    assert.equal(route.toLaneIndex, 1 - start, code);
    const turn = inner ? 1 : -1,
      total = 345 + 99 * Math.PI;
    for (const [s, share] of measured) {
      const i = referenceFractions.findIndex((t: number) => t * total >= s),
        part = (s / total - referenceFractions[i - 1]) / (referenceFractions[i] - referenceFractions[i - 1]),
        [x, y] = [0, 1].map(k => points[i - 1][k] + part * (points[i][k] - points[i - 1][k])),
        // The curve's centre is 297 mm to the inside of the middle of the road.
        fromMiddle = x <= 345 ? turn * (y - 99) : 297 - Math.hypot(x - 345, y - (99 + turn * 297)),
        across = (start === inner ? 49.5 - fromMiddle : fromMiddle + 49.5) / 99;
      assert.ok(Math.abs(across - share) < 0.06, `${code} at ${s} mm: ${across.toFixed(2)}, measured ${share}`);
    }
  }
});
