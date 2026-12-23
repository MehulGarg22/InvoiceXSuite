import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Crop,RotateCcw} from 'lucide-react';
import {Dialog,Notice} from '../invoices/Controls';
import {assertPhotoDimensions,cropEnvelopePhoto,fileKind} from './photo';
import {reason,useBlobUrl} from './useEnvelopeDrafts';

const wholePhoto={left:0,top:0,right:100,bottom:100};
type Selection=typeof wholePhoto;
const minSpan=3;
const edges=[
  {key:'left',opposite:'right',start:true,label:'Left edge'},
  {key:'right',opposite:'left',start:false,label:'Right edge'},
  {key:'top',opposite:'bottom',start:true,label:'Top edge'},
  {key:'bottom',opposite:'top',start:false,label:'Bottom edge'},
] as const;

function location(event:PointerEvent<HTMLDivElement>) {
  const rect=event.currentTarget.getBoundingClientRect();
  const percent=(point:number,extent:number)=>Math.max(0,Math.min(100,Math.round(100*point/extent)));
  return {x:percent(event.clientX-rect.left,rect.width),y:percent(event.clientY-rect.top,rect.height)};
}

export function EnvelopePhotoCrop({file,close,accept}:{
  file:File; close:()=>void; accept:(photo:File)=>void;
}) {
  const url=useBlobUrl(file);
  const input=useRef<HTMLImageElement>(null);
  const start=useRef<{id:number;x:number;y:number}|undefined>(undefined);
  const [valid,setValid]=useState(false);
  const [aspect,setAspect]=useState<number>();
  const ready=aspect!==undefined;
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [region,setRegion]=useState<Selection>(wholePhoto);
  const cropped=edges.some(({key})=>region[key]!==wholePhoto[key]);

  useEffect(()=>{
    let active=true;
    void fileKind(file).then(kind=>{
      if(kind==='pdf')throw new Error('Choose a photo to crop.');
      if(active)setValid(true);
    }).catch(error=>{if(active)setError(reason(error));});
    return ()=>{active=false;};
  },[file]);

  function drawSelection(event:PointerEvent<HTMLDivElement>) {
    const anchor=start.current;
    if(!anchor||anchor.id!==event.pointerId)return;
    const {x,y}=location(event);
    if(Math.abs(x-anchor.x)<minSpan||Math.abs(y-anchor.y)<minSpan)return;
    setRegion({left:Math.min(x,anchor.x),right:Math.max(x,anchor.x),top:Math.min(y,anchor.y),bottom:Math.max(y,anchor.y)});
  }

  async function readPhoto() {
    if(!valid||saving)return;
    if(!cropped){accept(file);return;}
    if(!input.current||!ready)return;
    setSaving(true);
    setError('');
    try {
      const result=await cropEnvelopePhoto(file,input.current,{
        x:region.left/100,y:region.top/100,width:(region.right-region.left)/100,height:(region.bottom-region.top)/100,
      });
      accept(result);
    } catch(error) {
      setError(reason(error));
      setSaving(false);
    }
  }

  return <Dialog title="Crop address photo" close={close} busy={saving} className="envelope-photo-editor">
    {valid&&url&&<div className="envelope-photo-stage">
      <div className="envelope-photo-frame" style={aspect?{inlineSize:'min(100%, '+(48*aspect)+'dvh, '+(30*aspect)+'rem)'}:undefined}
        onPointerDown={event=>{
          if(!ready||saving||event.button!==0||!event.isPrimary)return;
          start.current={id:event.pointerId,...location(event)};
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={drawSelection}
        onPointerUp={event=>{
          drawSelection(event);
          if(start.current?.id===event.pointerId)start.current=undefined;
        }}
        onLostPointerCapture={event=>{if(start.current?.id===event.pointerId)start.current=undefined;}}>
        <img ref={input} src={url} alt="Photo to crop" draggable={false}
          onLoad={event=>{
            try {
              const {naturalWidth,naturalHeight}=event.currentTarget;
              assertPhotoDimensions(naturalWidth,naturalHeight);
              setAspect(naturalWidth/naturalHeight);
            } catch(error) {setValid(false);setError(reason(error));}
          }}
          onError={()=>{
            setAspect(undefined);
            setError('The preview could not open this photo. Try reading the full photo or choose another one.');
          }}/>
        {ready&&<div aria-hidden="true" className="envelope-photo-selection"
          style={{inset:region.top+'% '+(100-region.right)+'% '+(100-region.bottom)+'% '+region.left+'%'}}/>}
      </div>
    </div>}
    {ready&&<>
      <p className="muted">Drag a box around the address, or use the crop edges.</p>
      <details className="envelope-photo-edges">
        <summary>Adjust crop edges</summary>
        <div>
          {edges.map(edge=><label key={edge.key}>{edge.label}
            <input type="range" min={edge.start?0:region[edge.opposite]+minSpan}
              max={edge.start?region[edge.opposite]-minSpan:100} value={region[edge.key]} aria-valuetext={region[edge.key]+'%'}
              disabled={saving} onChange={event=>setRegion({...region,[edge.key]:Number(event.target.value)})}/>
          </label>)}
        </div>
      </details>
    </>}
    {error&&<Notice kind="error" message={error}/>}
    <div className="actions envelope-photo-tools">
      <button type="button" disabled={saving} onClick={close}>Cancel</button>
      {ready&&cropped&&<button type="button" disabled={saving} onClick={()=>setRegion(wholePhoto)}><RotateCcw size={16}/>Reset crop</button>}
      <button type="button" className="primary" disabled={saving||!valid||(!ready&&!error)} onClick={()=>void readPhoto()}>
        <Crop size={17}/>{cropped?'Read selected area':'Read full photo'}
      </button>
    </div>
  </Dialog>;
}
