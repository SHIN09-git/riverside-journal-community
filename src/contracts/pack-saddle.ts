import {z} from 'zod';

const cargoId=z.enum(['wheat','oats','oil','beans','barley','salt']);
const position=z.enum(['left','right','ground']);
const positions=z.record(cargoId,position);

export const packSaddleSchema=z.strictObject({positions,completedEvent:z.string().min(1).optional()});
export type PackSaddleCargo=z.infer<typeof cargoId>;
export type PackSaddlePosition=z.infer<typeof position>;
export type PackSaddlePositions=z.infer<typeof positions>;
export const packSaddleCargoIds=cargoId.options;

const action=z.union([z.templateLiteral(['saddle-',position,'-',cargoId]),z.enum(['saddle-reset','saddle-test'])]);
export type PackSaddleAction=z.infer<typeof action>;
export const isPackSaddleAction=(value:string):value is PackSaddleAction=>action.safeParse(value).success;
