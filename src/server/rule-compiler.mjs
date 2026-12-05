import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, Script } from 'node:vm';
import ts from 'typescript';
import { transform } from 'esbuild';
import { marketInput, checkOutput } from '../contracts/market.ts';
import { expectedEntry, readJSON } from '../contracts/content.ts';
import {verifyMechanic} from './verify-mechanic.mjs';

const sdk = fileURLToPath(new URL('../contracts/market.ts', import.meta.url));
const decode = new TextDecoder('utf-8', { fatal: true });
const cache = new Map();
async function compile(source,mechanic=false) {
  const cacheKey=(mechanic?'interaction:':'market:')+source;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const file = path.join(path.dirname(sdk), '__candidate.ts');
  const library=mechanic?'@riverside/interaction':'@riverside/market';
  if(Buffer.byteLength(source)>32768) throw Error('机关源码超出大小上限。');
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
    lib: ['lib.es2022.d.ts'],
    paths: { [library]: [mechanic?path.join(path.dirname(sdk),'interaction.ts'):sdk] }
  };
  const host = ts.createCompilerHost(options),
    read = host.readFile.bind(host);
  const check=mechanic?"\nconst __contract: (input: import('@riverside/interaction').MechanicInput) => import('@riverside/interaction').MechanicResult = evaluate;":
    "\nconst __contract: (input: import('@riverside/market').MarketInput) => import('@riverside/market').MarketOutput = evaluate;";
  host.readFile = (name) => (path.resolve(name) === path.resolve(file) ? source + check : read(name));
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.ES2022,true);
  if(ast.referencedFiles.length || ast.typeReferenceDirectives.length || ast.libReferenceDirectives.length) throw Error('规则只能引用固定的类型契约。');
  function inspect(node) {
    if (ts.isImportDeclaration(node)) {
      if (!node.importClause?.isTypeOnly || node.moduleSpecifier.text !== library)
        throw Error('规则仅可从固定 SDK 引入类型。');
    } else if (
      ts.isImportEqualsDeclaration(node) || (ts.isImportTypeNode(node) && node.argument.literal?.text!==library) ||
      (ts.isExportDeclaration(node) && node.moduleSpecifier) ||
      node.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isCallExpression(node) && ['require', 'eval', 'Function'].includes(node.expression.getText(ast)))
    )
      throw Error('规则必须是独立的计算模块。');
    ts.forEachChild(node, inspect);
  }
  inspect(ast);
  const program=ts.createProgram([file],options,host);
  const error = ts.getPreEmitDiagnostics(program)[0];
  if (error)
    throw Error('规则类型检查失败：' + ts.flattenDiagnosticMessageText(error.messageText, ' ').slice(0, 350));
  const esm = await transform(source, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none'
  });
  const test = await transform(esm.code, { format: 'iife', globalName: mechanic?'RiverProgram':'MarketRule', target: 'es2022' });
  const result = { bytes: new TextEncoder().encode(mechanic?test.code:esm.code), test: test.code };
  if (cache.size >= 8) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, result);
  return result;
}
export async function compileAndCheck(manifest, files, published = false) {
  const entry = expectedEntry(manifest),
    rule = manifest.mechanic ?? manifest.rule;
  if (!entry || !rule) return;
  if (!files.has(rule.sourceEntry) || (!published && files.has(entry)))
    throw Error('候选包必须提供源码，由发布器生成 JS。');
  const { bytes, test } = await compile(decode.decode(files.get(rule.sourceEntry)),!!manifest.mechanic);
  if (published && (!files.has(entry) || !Buffer.from(bytes).equals(Buffer.from(files.get(entry)))))
    throw Error('发布的 JS 与验证过的源码不一致。');
  files.set(entry, bytes);
  if(manifest.mechanic) {
    const cases=manifest.files.filter(p=>p.startsWith('cases/'));
    if(cases.length!==1) throw Error('机关需要一份独立的交互用例。');
    const map=readJSON(files.get(manifest.files.find(p=>p.startsWith('regions/'))));
    return verifyMechanic(rule,decode.decode(bytes),readJSON(files.get(cases[0])),
      {seed:map.seed,roadsOpen:map.episode?.site?.open});
  }
  const context = createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  new Script(test).runInContext(context, { timeout: 250 });
  const run = new Script('JSON.stringify(MarketRule.evaluate(JSON.parse(inputJSON)))');
  const evaluate = (input) => {
    context.inputJSON = JSON.stringify(input);
    const serialized = run.runInContext(context, { timeout: 250 });
    if (typeof serialized !== 'string' || serialized.length > 65536) throw Error('规则返回内容过大或缺失。');
    return checkOutput(input, JSON.parse(serialized));
  };
  for (const file of manifest.files.filter((p) => p.startsWith('cases/'))) {
    const cases = readJSON(files.get(file));
    if (!Array.isArray(cases) || cases.length < 1 || cases.length > 16) throw Error('缺少有效的报价用例。');
    for (const c of cases) {
      const input = marketInput.parse({
        kind: 'quote',
        quantity: 1,
        state: { schemaVersion: 1, totalBought: 0 },
        view: { merchant: { id: rule.merchantId, grain: c.stock }, facts: { grainDonated: c.donated } }
      });
      const answer = evaluate(input);
      if (answer.ui.unitPrice !== c.price)
        throw Error('报价用例不符，库存 ' + c.stock + '、捐粮 ' + c.donated + ' 时应为 ' + c.price + '。');
      if (
        evaluate({ ...input, kind: 'buy', expectedUnitPrice: c.price }).kind !== 'purchase' ||
        evaluate({ ...input, kind: 'buy', expectedUnitPrice: c.price + 1 }).kind !== 'requote'
      )
        throw Error('确认报价或重新询价用例失败。');
    }
  }
}
