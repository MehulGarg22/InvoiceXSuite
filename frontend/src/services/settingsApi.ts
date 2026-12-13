import {record} from './apiClient';
import {settingsSchema,type Settings} from '../models/invoice';

export const settings = {
  get: () => record(settingsSchema, '/settings'),
  update: (value: Settings) => record(settingsSchema, '/settings', 'PUT', settingsSchema.parse(value)),
};
