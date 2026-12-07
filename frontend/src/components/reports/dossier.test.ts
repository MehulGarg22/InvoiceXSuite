import { buildDossier, clientChoices, dossierSchema, statementFilename } from './dossier';
import { bill, options, sources } from './reportFixtures';
const build=()=>buildDossier({client:'Example Client',month:'2026-12',options,sources:sources(),preparedOn:'2026-12-08'});
test('single-client whitelist excludes every other client and all internal data without mutating inputs',()=>{
  const input=sources(),before=JSON.stringify(input);const data=buildDossier({client:'  Ｅxample   Client ',month:'2026-12',options,sources:input});
  const serialized=JSON.stringify(data);
  for(const secret of ['Other Secret','OTHER-SECRET','interest','totalOverride','feePercent','feeAmount','feeOverride','feeBalance','lessPartPayment','feeSettled','PRIVATE','88777.99','89777.99','93817.23','82716.34','paid-secret','draft-secret'])expect(serialized).not.toContain(secret);
  expect(data.petitions[0].principal).toBe('1000.00');expect(data.bills).toHaveLength(1);expect(JSON.stringify(input)).toBe(before);
});
test('normalizes client names across datasets and rejects blank, All Clients or unknown selection',()=>{
  const input=sources();input.recoveries[0].clientName='Ｅxample   Client';
  expect(clientChoices(input).filter(c=>c.value==='example client')).toHaveLength(1);
  for(const client of ['', '__ALL__','Unknown Client'])expect(()=>buildDossier({client,month:'2026-12',options,sources:input})).toThrow();
  expect(buildDossier({client:'example client',month:'2026-12',options,sources:input}).recoveries).toHaveLength(1);
});
test('strict schemas reject injected office fields, interest, paid status, and another client key',()=>{
  const data=build();
  expect(dossierSchema.safeParse({...data,interest:'1'}).success).toBe(false);
  expect(dossierSchema.safeParse({...data,petitions:[{...data.petitions[0],interest:'1'}]}).success).toBe(false);
  expect(dossierSchema.safeParse({...data,recoveries:[{...data.recoveries[0],feeBalance:'1'}]}).success).toBe(false);
  expect(dossierSchema.safeParse({...data,summary:{...data.summary,feeAmount:'1'}}).success).toBe(false);
  expect(dossierSchema.safeParse({...data,bills:[{...data.bills[0],status:'paid'}]}).success).toBe(false);
  expect(dossierSchema.safeParse({...data,petitions:[{...data.petitions[0],clientKey:'other client'}]}).success).toBe(false);
});
test('uses only credited payments through month end, retains excluded history, and calculates remaining balance',()=>{
  const data=build();expect(data.recoveries[0].payments).toHaveLength(2);expect(data.recoveries[0].payments[1].included).toBe(false);
  expect(data.summary.recovered).toBe('100.00');expect(data.summary.remaining).toBe('900.00');
  expect(data.recoveries[0].remainingDue).toBe('900.00');
});
test('groups open bill totals by currency, explicitly includes drafts, and excludes archived/paid/void bills',()=>{
  const input=sources();input.bills.push(bill('usd-open','Example Client','issued','USD'),{...bill('archived'),archived:true},bill('void','Example Client','void'));
  const data=buildDossier({client:'Example Client',month:'2026-12',options:{...options,drafts:true},sources:input});
  expect(data.bills.map(b=>b.number)).toEqual(['open-bill','draft-secret','usd-open']);
  expect(data.summary.openBills).toEqual([{currency:'INR',amount:'40.00',unknownCount:0},{currency:'USD',amount:'20.00',unknownCount:0}]);
});
test('excluded sections cannot enter the report and future records do not enter the selected period',()=>{
  const input=sources();input.petitions[0].filingDate='2027-01-01';input.bills[0].snapshot.metadata.issueDate='2027-01-01';
  const data=buildDossier({client:'Example Client',month:'2026-12',options:{...options,recoveries:false},sources:input});
  expect(data.petitions).toEqual([]);expect(data.bills).toEqual([]);expect(data.recoveries).toEqual([]);expect(data.summary.recovered).toBe('0.00');
});
test('handles undated payments, overpayments and unknown bill amounts without offsetting unpaid parties',()=>{
  const input=sources();input.recoveries[0].recoveries=[{...input.recoveries[0].recoveries[0],recoveryDate:null,amount:'1100.00'}];
  input.bills[0].snapshot.lineItems=[];const data=buildDossier({client:'Example Client',month:'2026-12',options,sources:input});
  expect(data.summary.overpaid).toBe('100.00');expect(data.summary.remaining).toBe('0.00');expect(data.recoveries[0].remainingDue).toBe('-100.00');
  expect(data.bills[0].amount).toBeNull();expect(data.summary.openBills[0].unknownCount).toBe(1);
});
test('creates a safe monthly filename and validates month input',()=>{
  expect(statementFilename(build())).toBe('nyaydesk-client-statement-example-client-2026-12.pdf');
  expect(statementFilename({clientName:'../../Example / Client',month:'2026-12'})).toBe('nyaydesk-client-statement-example-client-2026-12.pdf');
  expect(()=>buildDossier({client:'Example Client',month:'2026-13',options,sources:sources()})).toThrow('valid statement month');
});
