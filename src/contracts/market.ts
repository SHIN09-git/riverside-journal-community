import { z } from 'zod';

const amount = z.number().int().nonnegative();
export const unitPrice = z.number().int().min(1).max(200);
export const maxTradeQuantity = 10;
export const quantity = z.number().int().min(1).max(maxTradeQuantity);
export const marketState = z.strictObject({ schemaVersion: z.literal(1), totalBought: amount });
const input = z.strictObject({
  view: z.strictObject({
    merchant: z.strictObject({ id: z.string().min(1).max(160), grain: amount }),
    facts: z.strictObject({ grainDonated: amount })
  }),
  state: marketState,
  quantity
});
export const marketInput = z.discriminatedUnion('kind', [
  input.extend({ kind: z.literal('quote') }),
  input.extend({ kind: z.literal('buy'), expectedUnitPrice: unitPrice })
]);
export const marketOutput = z.strictObject({
  kind: z.enum(['quote', 'requote', 'purchase']),
  commands: z
    .array(
      z.strictObject({
        kind: z.literal('exchange'),
        counterpartyId: z.string().max(160),
        give: z.tuple([z.strictObject({ assetId: z.literal('gold'), amount: amount.positive() })]),
        receive: z.tuple([z.strictObject({ assetId: z.literal('grain'), amount: quantity })])
      })
    )
    .max(1),
  nextState: marketState,
  ui: z.strictObject({ unitPrice, message: z.string().max(200) })
});
export type MarketInput = z.infer<typeof marketInput>;
export type MarketOutput = z.infer<typeof marketOutput>;
export const merchantBag = z.strictObject({ gold: amount, grain: amount, revision: amount });
export const installedMarket = z.strictObject({
  state: marketState,
  revision: amount,
  suspended: z.string().max(300).optional()
});
export const tradeReceipt = z.strictObject({
  kind: z.enum(['purchase', 'requote', 'rejected']),
  text: z.string().max(350),
  unitPrice: unitPrice.optional(),
  quantity: quantity.optional()
});
export type TradeReceipt = z.infer<typeof tradeReceipt>;

export function checkOutput(input: MarketInput, raw: unknown): MarketOutput {
  const result = marketOutput.parse(raw);
  const price = result.ui.unitPrice;
  if (result.kind === 'purchase') {
    const cmd = result.commands[0];
    if (
      input.kind !== 'buy' ||
      price !== input.expectedUnitPrice ||
      !cmd ||
      cmd.counterpartyId !== input.view.merchant.id ||
      cmd.give[0].amount !== price * input.quantity ||
      cmd.receive[0].amount !== input.quantity ||
      result.nextState.totalBought !== input.state.totalBought + input.quantity
    )
      throw Error('成交指令与所确认的报价不符。');
  } else if (
    result.kind !== (input.kind === 'quote' ? 'quote' : 'requote') ||
    result.commands.length ||
    result.nextState.totalBought !== input.state.totalBought
  ) {
    throw Error('报价不能执行交易或改写成交记录。');
  }
  return result;
}
