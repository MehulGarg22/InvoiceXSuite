import type {Preset} from '../../models/invoice';
import {parseAddress,type Address} from './model';

export function senderFromProfile(profile?:Preset):Address | undefined {
  const issuer=profile?.issuer;
  if(!issuer)return undefined;
  const name=issuer.businessName.trim()||issuer.name.trim();
  const office=(issuer.officeAddress.trim()||issuer.address.trim())
    .replace(/(^|[\s,])U\.?\s*P\.?(?=\s*(?:[-–,]?\s*\d{6})?\s*$)/gim,'$1Uttar Pradesh');
  const sender=parseAddress([name,office].join('\n'));
  sender.phones=issuer.mobile.trim()||sender.phones;
  const embeddedPin=sender.state&&!sender.pin?/\b([1-9]\d{5})$/.exec(sender.city):null;
  if(embeddedPin){
    sender.pin=embeddedPin[1];
    sender.city=sender.city.slice(0,embeddedPin.index).replace(/[\s,–-]+$/,'');
  }

  // The letterhead stores an address as text. Keep the street portion when the city shares its line.
  const comma=sender.city.lastIndexOf(',');
  if(comma>=0){
    const street=sender.city.slice(0,comma).trim();
    sender.city=sender.city.slice(comma+1).trim();
    sender.street=[sender.street,street].filter(Boolean).join('\n');
  }else if(!sender.city&&sender.state&&sender.pin){
    const lines=sender.street.split('\n');
    const last=lines.at(-1)?.trim()??'';
    if(lines.length>1&&/^[\p{L}][\p{L} .'-]{0,39}$/u.test(last)){
      sender.city=last;
      sender.street=lines.slice(0,-1).join('\n');
    }
  }
  return sender;
}

export function hasSender(address:Address) {
  return Object.values(address).some(value=>value.trim());
}
