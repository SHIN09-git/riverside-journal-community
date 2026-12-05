import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import ts from 'typescript';
import { NORTH_GATE } from '../../content/seed/regions.ts';
import { errandSchema } from '../contracts/story.ts';

const prose = z.string().trim().min(1).max(300);
const narration = z.string().trim().min(1).max(300);
const priceCase = z.strictObject({
  stock: z.number().int().min(0).max(40),
  donated: z.number().int().min(0).max(40),
  price: z.number().int().min(1).max(12)
});
export const draftSchema = z.strictObject({
  name: z.string().min(2).max(12),
  english: z.string().min(2).max(45),
  arrival: narration,
  merchant: z.string().min(2).max(12),
  greeting: prose,
  donorGreeting: prose,
  guide: z.string().min(2).max(12),
  rumor: prose,
  landscape: z.enum(['reedbank', 'terraces', 'quay']),
  stallX: z.union([z.literal(9), z.literal(17), z.literal(24)]),
  landmarks: z.array(z.enum(['oak', 'pine', 'garden', 'rock', 'barrel', 'crate'])).length(5),
  feature: z.enum(['boat', 'garden', 'log']),
  light: z.enum(['blue', 'amber', 'red', 'green']),
  featureName: z.string().min(2).max(16),
  featureText: prose,
  errand: errandSchema,
  priceExpression: z.string().min(5).max(500),
  cases: z.array(priceCase).min(3).max(6)
});
export const proactiveDraft = draftSchema.extend({
  basisIndex: z.number().int().min(0).max(11),
  possibility: narration
});
function validateExpression(expression) {
  const file = ts.createSourceFile(
    'price.ts',
    'const price = (' + expression + ');',
    ts.ScriptTarget.ES2022,
    true
  );
  const declaration = file.statements[0];
  if (
    file.parseDiagnostics.length ||
    file.statements.length !== 1 ||
    !ts.isVariableStatement(declaration) ||
    declaration.declarationList.declarations.length !== 1
  )
    throw Error('价格必须是一个独立的数值表达式。');
  const binary = new Set(['+', '-', '*', '/', '%', '<', '>', '<=', '>=', '===', '!==']);
  function inspect(n) {
    if (ts.isNumericLiteral(n) || (ts.isIdentifier(n) && ['stock', 'donated'].includes(n.text))) return;
    if (ts.isParenthesizedExpression(n)) return inspect(n.expression);
    if (ts.isBinaryExpression(n) && binary.has(n.operatorToken.getText(file))) {
      inspect(n.left);
      inspect(n.right);
      return;
    }
    if (ts.isConditionalExpression(n)) {
      inspect(n.condition);
      inspect(n.whenTrue);
      inspect(n.whenFalse);
      return;
    }
    if (
      ts.isPrefixUnaryExpression(n) &&
      [ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken].includes(n.operator)
    )
      return inspect(n.operand);
    if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      n.expression.expression.getText(file) === 'Math' &&
      ['floor', 'ceil', 'round', 'abs', 'min', 'max'].includes(n.expression.name.text)
    ) {
      n.arguments.forEach(inspect);
      return;
    }
    throw Error('粮价表达式使用了契约外的操作。');
  }
  inspect(declaration.declarationList.declarations[0].initializer);
}
function sourceFor(expression) {
  validateExpression(expression);
  return [
    "import type { MarketInput, MarketOutput } from '@riverside/market';",
    'function localPrice(stock:number, donated:number):number { return ' + expression + '; }',
    'export function evaluate(input: MarketInput): MarketOutput {',
    '  const {view,state,quantity}=input;',
    '  const unitPrice=localPrice(view.merchant.grain,view.facts.grainDonated);',
    "  const ui={unitPrice,message:'每份粮食 '+unitPrice+' 金币。'};",
    "  if(input.kind==='quote')return {kind:'quote',commands:[],nextState:state,ui};",
    "  if(input.expectedUnitPrice!==unitPrice)return {kind:'requote',commands:[],nextState:state,ui};",
    "  return {kind:'purchase',commands:[{kind:'exchange',counterpartyId:view.merchant.id,",
    "    give:[{assetId:'gold',amount:unitPrice*quantity}],receive:[{assetId:'grain',amount:quantity}]}],",
    '    nextState:{schemaVersion:1,totalBought:state.totalBought+quantity},ui};',
    '}'
  ].join('\n');
}
export async function writeDestination(dir, raw, target, packageId, anchorId = NORTH_GATE, lead) {
  const d = draftSchema.parse(raw),
    id = (s) => packageId + '/' + s,
    merchantId = id('keeper');
  const expected = (stock, donated) => d.cases.find((c) => c.stock === stock && c.donated === donated)?.price;
  const base = expected(12, 0),
    low = expected(11, 0),
    relief = expected(12, 3);
  if (!base || !low || !relief || base >= low || relief >= base)
    throw Error('须写出库存 12、11 和捐粮 3 份的三组用例，体现缺粮涨价和捐赠降价。');
  const rule = sourceFor(d.priceExpression);
  if (d.merchant === d.guide || [d.merchant, d.guide].some((name) => /桑婆婆|陶叔|阿芦/.test(name)))
    throw Error('请给当地掌柜和船工起两个不同的新名字。桑婆婆、陶叔和阿芦在河岸镇。');
  if (d.errand.returnTo !== 'guide' && /回来告诉我|回来找我|回来向我|回来交给我/.test(d.errand.request))
    throw Error('当地船工只说明差事的缘由。收信人在河岸镇，请删掉让玩家回来向船工交差的指示。');
  if (lead?.after?.title === d.errand.title) throw Error('下一站须沿着上一站的线索另写一项委托。');
  if (lead?.choice && d.errand.returnTo === 'guide')
    throw Error('井边约好的第一趟须回河岸镇向桑婆婆或陶叔交差。');
  if (
    lead?.choice === 'reeds' &&
    (d.landscape !== 'reedbank' || d.feature !== 'boat' || !(d.featureName + d.featureText).includes('药'))
  )
    throw Error('井边说好去芦湾找药船。使用 reedbank 和 boat，地标的名称或调查内容须写到药。');
  if (
    lead?.choice === 'terraces' &&
    (d.landscape !== 'terraces' || !(d.name + d.featureName + d.featureText).includes('粮仓'))
  )
    throw Error('井边说好去梯田找粮仓。使用 terraces，在地点名或地标名称、调查内容写到粮仓。');
  const width = 34,
    height = 21,
    terrain = [],
    blocked = [];
  for (let y = 0; y < height; y++) {
    let row = '',
      walls = '';
    for (let x = 0; x < width; x++) {
      const water =
        d.landscape === 'reedbank'
          ? x < 4 + (y % 7 < 3 ? 2 : 0)
          : d.landscape === 'quay'
            ? y < 3 + (x < 9 ? 1 : 0)
            : x > 29 && y < 14;
      let tile = water ? 'w' : x >= 6 && x <= 27 && y >= 7 && y <= 14 ? 'c' : 'g';
      if ((Math.abs(x - 16) <= 1 && y >= 11) || (y === 15 && x >= 8 && x <= 25)) tile = 'p';
      if (!water && d.landscape === 'terraces' && y < 7) tile = y % 2 ? 'g' : 's';
      row += tile;
      walls += water || x === 0 || y === 0 || x === width - 1 || y === height - 1 ? '1' : '0';
    }
    terrain.push(row);
    blocked.push(walls);
  }
  const props = [
    { kind: 'cottage', x: 11, y: 6, variant: 0 },
    { kind: 'lodge', x: 23, y: 6, variant: 1 },
    { kind: 'stall', x: d.stallX, y: 10, variant: 1 },
    { kind: 'well', x: 7, y: 13, variant: 0 },
    { kind: 'crate', x: d.stallX + 2, y: 11, variant: 0 },
    { kind: 'fence', x: 11, y: 17, variant: 0 },
    { kind: 'fence', x: 21, y: 17, variant: 0 }
  ];
  const shore =
    d.landscape === 'reedbank'
      ? { x: 6, y: 10 }
      : d.landscape === 'terraces'
        ? { x: 28, y: 9 }
        : { x: 17, y: 4 };
  props.push(
    { kind: d.feature, x: shore.x, y: shore.y - 1, variant: 0 },
    {
      kind: 'lantern',
      x: shore.x + 1,
      y: shore.y - 1,
      variant: ['blue', 'amber', 'red', 'green'].indexOf(d.light)
    }
  );
  [
    [7, 6],
    [27, 8],
    [5, 16],
    [28, 15],
    [23, 18]
  ].forEach(([x, y], i) => props.push({ kind: d.landmarks[i], x, y, variant: i % 3 }));
  const region = {
    id: id('landing'),
    name: d.name,
    english: d.english,
    note: d.arrival,
    seed: parseInt(Buffer.from(d.name).toString('hex').slice(-6), 16),
    width,
    height,
    terrain,
    blocked,
    spawn: { x: 16, y: 17 },
    exits: [{ id: id('south-gate'), x: 16, y: 19, direction: 'down' }],
    story: {
      origin: lead?.origin,
      giverId: id('guide'),
      objectiveId: id({ inspect: 'landmark', gather: 'herbs', ask: 'keeper' }[d.errand.task]),
      errand: d.errand
    },
    props,
    places: [
      {
        id: merchantId,
        kind: 'merchant',
        name: d.merchant,
        x: d.stallX,
        y: 11,
        text: d.greeting,
        byOutcome: { donated: d.donorGreeting }
      },
      {
        id: id('guide'),
        kind: 'speaker',
        appearance: 'ferryman',
        name: d.guide,
        x: 12,
        y: 14,
        text: d.rumor
      },
      { id: id('landmark'), kind: 'sign', name: d.featureName, x: shore.x, y: shore.y, text: d.featureText },
      {
        id: id('notice'),
        kind: 'sign',
        name: '埠头木牌',
        x: 18,
        y: 15,
        text: lead
          ? lead.speaker + '从' + lead.place + '捎来的话贴在木牌上。「' + lead.detail + '」'
          : d.arrival
      },
      { id: id('herbs'), kind: 'herb', name: '岸边青叶草', x: 25, y: 16 }
    ],
    decorations: []
  };
  const manifest = {
    formatVersion: 1,
    packageId,
    version: '1.0.0',
    mode: 'append',
    hostApiVersion: 1,
    assetCatalogVersion: 'riverside-seed-1',
    dependencies: ['seed'],
    target,
    attachment: {
      anchorId,
      entryRegionId: region.id,
      returnAnchorId: id('south-gate')
    },
    requires: [{ kind: 'entity-exists', entityId: anchorId }],
    rule: {
      moduleId: id('grain-price'),
      merchantId,
      sourceEntry: 'rules/grain.ts',
      handlerId: 'market/v1',
      stateSchemaVersion: 1,
      capabilities: ['exchange'],
      initialGrain: 12
    },
    files: ['regions/landing.json', 'rules/grain.ts', 'rules/grain.js', 'cases/quotes.json', 'design-note.md']
  };
  const texts = {
    'manifest.json': JSON.stringify(manifest, null, 2),
    'regions/landing.json': JSON.stringify(region, null, 2),
    'rules/grain.ts': rule,
    'cases/quotes.json': JSON.stringify(d.cases, null, 2),
    'design-note.md': '# ' + d.name + '\n\n' + d.arrival + '\n\n' + d.rumor + '\n'
  };
  for (const [name, value] of Object.entries(texts)) {
    const file = path.join(dir, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, value);
  }
}
