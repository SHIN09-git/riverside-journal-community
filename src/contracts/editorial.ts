import {z} from 'zod';

const note=z.string().trim().min(2).max(180);
export const editorialNote=z.strictObject({
  sourceEventIds:z.array(z.string().min(1).max(160)).min(1).max(4),
  question:note,
  decision:note,
  consequence:note,
  distinction:note
});
