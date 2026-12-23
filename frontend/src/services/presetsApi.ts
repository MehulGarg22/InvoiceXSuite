import {z} from 'zod';
import {api,all,record,pathId} from './apiClient';
import {presetSchema,presetRequestSchema} from '../models/invoice';

import {wireLayout} from './layoutWire';

export const presets = {
  list: () => all(presetSchema, '/presets'),
  create: (body: z.input<typeof presetRequestSchema>) => record(presetSchema, '/presets', 'POST', wireLayout(presetRequestSchema.parse(body))),
  delete: (presetId: string) => api<void>('/presets/' + pathId(presetId), 'DELETE'),
};
