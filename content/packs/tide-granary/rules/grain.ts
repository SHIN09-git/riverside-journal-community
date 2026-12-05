import type { MarketInput, MarketOutput } from '@riverside/market';
function localPrice(stock: number, donated: number): number {
  return Math.max(2, Math.min(12, 5 + Math.ceil(Math.max(0, 12 - stock) / 3) - Math.floor(donated / 3)));
}
export function evaluate(input: MarketInput): MarketOutput {
  const { view, state, quantity } = input;
  const unitPrice = localPrice(view.merchant.grain, view.facts.grainDonated);
  const ui = { unitPrice, message: '每份粮食 ' + unitPrice + ' 金币。' };
  if (input.kind === 'quote') return { kind: 'quote', commands: [], nextState: state, ui };
  if (input.expectedUnitPrice !== unitPrice) return { kind: 'requote', commands: [], nextState: state, ui };
  return {
    kind: 'purchase',
    commands: [
      {
        kind: 'exchange',
        counterpartyId: view.merchant.id,
        give: [{ assetId: 'gold', amount: unitPrice * quantity }],
        receive: [{ assetId: 'grain', amount: quantity }]
      }
    ],
    nextState: { schemaVersion: 1, totalBought: state.totalBought + quantity },
    ui
  };
}
