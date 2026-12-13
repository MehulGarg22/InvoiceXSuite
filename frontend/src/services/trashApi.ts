import { z } from 'zod';
import { all, api } from './api';
import { invoiceSchema, identifier } from '../models/invoice';
const summary=z.strictObject({id:identifier,name:z.string(),deletedAt:z.string().datetime(),expiresAt:z.string().datetime(),version:z.number().int().positive()});
export type TrashBill=z.infer<typeof summary>;
export const trashApi={
  list:()=>all(summary,'/trash'),
  restore:async(row:TrashBill)=>invoiceSchema.parse(await api('/trash/'+encodeURIComponent(row.id)+'/restore','POST',{version:row.version})),
  delete:(row:TrashBill)=>api<void>('/trash/'+encodeURIComponent(row.id),'DELETE',{version:row.version}),
};
