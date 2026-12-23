import {useId,type Ref} from 'react';
import {addressFields,differentFields,missing,suspiciousPhones,type Address,type Item,type Recipient} from './model';
import {useBlobUrl} from './useEnvelopeDrafts';

export function AddressFields({value,update,conflicts=[],sender=false,highlightMissing=false,nameInput}: {value:Address;update:(value:Address)=>void;conflicts?:(keyof Address)[];sender?:boolean;highlightMissing?:boolean;nameInput?:Ref<HTMLInputElement>}) {
  const absent = highlightMissing ? missing(value,sender) : [];
  return <div className="envelope-address">{addressFields.filter(([key])=>!sender||key!=='district').map(([key,label])=>{
    const conflict=conflicts.includes(key);
    const invalid=(key==='name'&&absent.includes('Name'))||(key==='state'&&absent.includes('State or UT'))
      ||(key==='pin'&&absent.includes('Six-digit Indian PIN'))||((key==='street'||key==='city')&&absent.includes('Address'))
      ||(key==='phones'&&suspiciousPhones(value.phones));
    return <label key={key} className={(key==='street'||key==='phones'?'envelope-wide ':'')+(conflict||invalid?'envelope-conflict':'')}>
      <span>{label}{invalid ? <small>Needs attention</small> : conflict&&<small>Compare with source</small>}</span>
      {key==='street'||key==='phones' ? <textarea aria-invalid={invalid||undefined} rows={key==='street'?3:2} placeholder={key==='phones'?'Optional · one number per line':undefined}
        value={value[key]} onChange={event=>update({...value,[key]:event.target.value})}/> :
        <input ref={key==='name'?nameInput:undefined} aria-invalid={invalid||undefined} value={value[key]} inputMode={key==='pin'?'numeric':undefined} onChange={event=>update({...value,[key]:event.target.value})}/>}
    </label>;
  })}</div>;
}
function RecipientSource({item}:{item:Item}) {
  const {entry,page,source}=item;
  const region=entry.region;
  const url=useBlobUrl(entry.proof??page.preview);
  if(!url)return null;

  return <figure className="envelope-proof">
    {region ? <div className="envelope-crop-preview">
      <img key={[url,region.x,region.y,region.width,region.height].join(':')} src={url} alt="Address as printed on the source"
        style={{width:(100/region.width)+'%',left:(-100*region.x/region.width)+'%',top:(-100*region.y/region.height)+'%'}}
        onLoad={event=>{
          const image=event.currentTarget;
          if(image.parentElement)image.parentElement.style.aspectRatio=(image.naturalWidth*region.width)+'/'+(image.naturalHeight*region.height);
        }}/>
    </div> : <div className="envelope-photo"><img src={url} alt="Source page"/></div>}
    <figcaption>{source.file.name} · Page {page.number}</figcaption>
  </figure>;
}

export function RecipientForm({item,similar,update,approve,remove,nameInput}:{
  item:Item;similar?:Recipient;update:(address:Address)=>void;approve:()=>void;remove:()=>void;nameInput?:Ref<HTMLInputElement>;
}) {
  const {entry,page}=item;
  const unavailable=missing(entry.address);
  const reviewPhone=suspiciousPhones(entry.address.phones);
  const approved=entry.approved&&!page.proposed&&!reviewPhone&&!unavailable.length;
  const conflicts=approved?[]:differentFields(entry);
  const statusId=useId();
  return <div className="envelope-review">
    <RecipientSource item={item}/>
    <div className="stack envelope-recipient-form">
      {page.issue&&!entry.raw&&<p className="muted">{page.issue}</p>}
      {item.duplicate&&<p className="muted">One label will print for this address.</p>}
      {similar&&<p className="muted">Compare with {similar.address.name} · {similar.address.street} · {similar.address.pin}
        {similar.address.phones&&' · '+similar.address.phones.replace(/\n/g,', ')}</p>}
      <AddressFields value={entry.address} update={update} conflicts={conflicts} highlightMissing nameInput={nameInput}/>
      <div id={statusId} role="status" className="envelope-review-status">
        {unavailable.length>0 ? <p>Required · {unavailable.join(', ')}</p>
          : reviewPhone ? <p>Check the phone number or leave it blank if it can’t be read.</p>
          : conflicts.length>0 ? <p>Compare the marked fields with the source before approving.</p> : null}
      </div>
      <div className="actions">
        <button type="button" className="primary" aria-describedby={statusId}
          disabled={unavailable.length>0||reviewPhone||approved} onClick={approve}>
          {approved?'Approved':'Approve'}
        </button>
        <button type="button" disabled={entry.excluded} onClick={remove}>Remove</button>
      </div>
    </div>
  </div>;
}
