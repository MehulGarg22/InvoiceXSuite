import {presetSchema} from '../../models/invoice';
import {envelopeSenderRequest,selectEnvelopeSender,senderFromProfile} from './sender';

const profile = (issuer:unknown) =>presetSchema.parse({
  id:'synthetic-profile',name:'InvoiceLedger — My Default Profile',createdAt:'2026-01-01T00:00:00Z',issuer,
});

test('uses the saved office details and keeps the street separate from the city',()=>{
  expect(senderFromProfile(profile({businessName:'Example Chambers',officeAddress:'Suite 3, Sample Road, Meerut, UP - 250002',mobile:'0121 2345678',
    residenceAddress:'Other address'}))).toEqual({name:'Example Chambers',street:'Suite 3, Sample Road',city:'Meerut',district:'',
    state:'Uttar Pradesh',pin:'250002',phones:'0121 2345678'});
});

test('recognizes a PIN before the state and a town on a separate line',()=>{
  expect(senderFromProfile(profile({name:'Example Advocate',address:'12 Sample Road, Meerut - 250002, Uttar Pradesh'})))
    .toMatchObject({name:'Example Advocate',street:'12 Sample Road',city:'Meerut',state:'Uttar Pradesh',pin:'250002'});
  expect(senderFromProfile(profile({name:'Example Advocate',officeAddress:'12 Sample Road\nMeerut\nUttar Pradesh - 250002'})))
    .toMatchObject({street:'12 Sample Road',city:'Meerut',state:'Uttar Pradesh',pin:'250002'});
  expect(senderFromProfile(undefined)).toBeUndefined();
});

test('round-trips the exact envelope sender independently of the billing profile',()=>{
  const envelope={name:'Example Advocate',street:'11 Sample Lane\nSuite 2',city:'Example Road, Meerut',state:'U.P.',pin:'250002',district:'',phones:'0123 4567890'};
  const old=presetSchema.parse({...envelopeSenderRequest({...envelope,street:'Old Road'}),id:'old',createdAt:'2026-01-01T00:00:00Z'});
  const latest=presetSchema.parse({...envelopeSenderRequest(envelope),id:'latest',createdAt:'2026-03-01T00:00:00Z'});
  const billing=presetSchema.parse({name:'InvoiceLedger — My Default Profile',id:'invoice',createdAt:'2026-04-01T00:00:00Z',issuer:{name:'Unrelated billing address'}});
  expect(selectEnvelopeSender([old,billing,latest])).toEqual(envelope);
  expect(selectEnvelopeSender([billing])).toBeUndefined();
});
