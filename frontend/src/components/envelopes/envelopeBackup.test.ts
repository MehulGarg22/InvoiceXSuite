/** @jest-environment node */
import {Blob as NodeBlob,File as NodeFile} from 'buffer';
import {createEnvelopeBackup,mergeEnvelopeBackup,readEnvelopeBackup} from './envelopeBackup';
import {blankAddress,newBatch,newRecipient,parseAddress} from './model';
import type {Drafts} from './storage';

Object.assign(globalThis,{Blob:NodeBlob,File:NodeFile});

function fixture():Drafts {
  const entry={...newRecipient(),approved:true,checked:true,address:{
    ...blankAddress(),name:'Synthetic Recipient',street:'15 Example Road',city:'New Delhi',state:'Delhi',pin:'110001',
  }};
  const sender={...entry.address,name:'Synthetic Sender'};
  const batch={...newBatch(),sender,title:'Synthetic camera draft',senderConfirmed:true,labelLayout:{rows:2,columns:1,fontSize:16 as const},
    sources:[{id:'example-source',file:new File(['synthetic original'],'camera.jpg',{type:'image/jpeg',lastModified:42}),
      hash:'synthetic',status:'ready' as const,excluded:false,pages:[{number:1,recipients:[entry],excluded:false,
        preview:new Blob(['synthetic proof'],{type:'image/jpeg'})}]}]};
  return {batches:[batch],profiles:[],defaultSender:sender,current:batch.id};
}

test.each([undefined,'envelope-4x9','a4'] as const)('round-trips drafts and print format %s',async paperSize=>{
  const source=fixture();
  const layout={rows:2,columns:1,fontSize:16 as const,...(paperSize&&{paperSize})};
  source.batches[0].labelLayout=layout;
  const restored=await readEnvelopeBackup(createEnvelopeBackup(source));
  expect(restored).toMatchObject({current:source.current,defaultSender:source.defaultSender});
  const [batch]=restored.batches;
  const [upload]=batch.sources;
  expect(batch.labelLayout).toEqual(layout);
  expect(upload.pages[0].recipients[0]).toMatchObject({approved:true,address:{pin:'110001'}});
  expect(upload.file).toMatchObject({name:'camera.jpg',type:'image/jpeg',lastModified:42});
  expect(await upload.file.text()).toBe('synthetic original');
  expect(await upload.pages[0].preview?.text()).toBe('synthetic proof');
});

test('rejects invalid, truncated and trailing archive data',async()=>{
  const archive=createEnvelopeBackup(fixture());
  for(const candidate of [new Blob(['not a backup']),archive.slice(0,-1),new Blob([archive,'junk'])]){
    await expect(readEnvelopeBackup(candidate)).rejects.toThrow('Choose a valid NyayDesk Envelope Labels backup');
  }
});

test('restoring twice preserves target data and default sender',()=>{
  const source=fixture();
  const existing=fixture();
  const once=mergeEnvelopeBackup(existing,source);
  expect(once.added).toBe(1);
  expect(once.drafts.batches[0]).toEqual(existing.batches[0]);
  expect(once.drafts.current).toBe(source.current);
  expect(once.drafts.defaultSender).toBe(existing.defaultSender);
  expect(mergeEnvelopeBackup(once.drafts,source)).toEqual({added:0,drafts:once.drafts});
});

test('keeps Delhi intact and normalizes a spaced explicit PIN',()=>{
  expect(parseAddress('Synthetic Recipient\n15 Example Road\nNew Delhi - 110001')).toMatchObject({city:'New Delhi',state:'Delhi',pin:'110001'});
  expect(parseAddress('Synthetic Recipient\n15 Example Road\nCity: New Delhi\nState: Delhi\nPIN: 110 001').pin).toBe('110001');
});
