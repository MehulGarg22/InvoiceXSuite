import {useEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react';
import {Check,GripHorizontal,GripVertical,RotateCcw} from 'lucide-react';
import {Dialog,Notice} from '../invoices/Controls';
import {assertPhotoDimensions,cropEnvelopePhoto,fileKind} from './photo';
import {reason,useBlobUrl} from './useEnvelopeDrafts';

const wholePhoto={left:0,top:0,right:100,bottom:100};
type Selection=typeof wholePhoto;
const minSpan=3;
const edges=[
  {key:'left',opposite:'right',start:true,axis:'x',label:'Left edge'},
  {key:'right',opposite:'left',start:false,axis:'x',label:'Right edge'},
  {key:'top',opposite:'bottom',start:true,axis:'y',label:'Top edge'},
  {key:'bottom',opposite:'top',start:false,axis:'y',label:'Bottom edge'},
] as const;
type Edge=(typeof edges)[number];
type Point={x:number;y:number};
type Gesture={id:number;point:Point;edge?:Edge;initial:Selection};
const keySteps:Readonly<Record<string,number|undefined>>={
  ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageDown:-10,PageUp:10,
};

function location(event:PointerEvent,frame:HTMLDivElement):Point {
  const {left,top,width,height}=frame.getBoundingClientRect();
  return {x:100*(event.clientX-left)/width,y:100*(event.clientY-top)/height};
}

function edgeRange(region:Selection,edge:Edge) {
  return edge.start?[0,region[edge.opposite]-minSpan]:[region[edge.opposite]+minSpan,100];
}

function setEdge(region:Selection,edge:Edge,value:number):Selection {
  const [min,max]=edgeRange(region,edge);
  return {...region,[edge.key]:Math.max(min,Math.min(max,Math.round(value)))};
}

export function EnvelopePhotoCrop({file,close,accept}:{
  file:File; close:()=>void; accept:(photo:File)=>void;
}) {
  const url=useBlobUrl(file);
  const input=useRef<HTMLImageElement>(null);
  const frame=useRef<HTMLDivElement>(null);
  const start=useRef<Gesture|undefined>(undefined);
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

  function beginSelection(event:PointerEvent<HTMLDivElement>,edge?:Edge) {
    if(edge)event.stopPropagation();
    if(!frame.current||!ready||saving||event.button!==0||!event.isPrimary)return;
    start.current={id:event.pointerId,point:location(event,frame.current),edge,initial:region};
    frame.current.setPointerCapture(event.pointerId);
  }

  function moveSelection(event:PointerEvent<HTMLDivElement>) {
    const anchor=start.current;
    if(!frame.current||!anchor||anchor.id!==event.pointerId)return;
    const point=location(event,frame.current);
    if(anchor.edge){
      const edge=anchor.edge;
      const delta=point[edge.axis]-anchor.point[edge.axis];
      setRegion(setEdge(anchor.initial,edge,anchor.initial[edge.key]+delta));
      return;
    }
    const clamp=(value:number)=>Math.max(0,Math.min(100,Math.round(value)));
    const x=clamp(point.x),y=clamp(point.y);
    const fromX=clamp(anchor.point.x),fromY=clamp(anchor.point.y);
    if(Math.abs(x-fromX)<minSpan||Math.abs(y-fromY)<minSpan)return;
    setRegion({left:Math.min(x,fromX),right:Math.max(x,fromX),top:Math.min(y,fromY),bottom:Math.max(y,fromY)});
  }

  function moveEdgeWithKeyboard(event:KeyboardEvent<HTMLDivElement>,edge:Edge) {
    const step=keySteps[event.key];
    if(event.key!=='Home'&&event.key!=='End'&&typeof step!=='number')return;
    event.preventDefault();
    setRegion(current=>{
      const vertical=edge.axis==='y';
      const [min,max]=edgeRange(current,edge);
      if(event.key==='Home')return setEdge(current,edge,vertical?max:min);
      if(event.key==='End')return setEdge(current,edge,vertical?min:max);
      return setEdge(current,edge,current[edge.key]+(step??0)*(vertical?-1:1));
    });
  }

  async function saveEdit() {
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
    {ready&&<p className="muted">Drag the sliders around the address.</p>}
    {valid&&url&&<div className="envelope-photo-stage">
      <div ref={frame} className="envelope-photo-frame" style={aspect?{inlineSize:'min(100%, '+(48*aspect)+'dvh, '+(30*aspect)+'rem)'}:undefined}
        onPointerDown={event=>beginSelection(event)}
        onPointerMove={moveSelection}
        onPointerUp={event=>{
          moveSelection(event);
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
            setError('The preview could not open this photo. Save the full photo or choose another one.');
          }}/>
        {ready&&<>
          <div aria-hidden="true" className="envelope-photo-mask">
            <div className="envelope-photo-selection"
              style={{inset:region.top+'% '+(100-region.right)+'% '+(100-region.bottom)+'% '+region.left+'%'}}/>
          </div>
          {edges.map(edge=>{
            const vertical=edge.axis==='y';
            const [min,max]=edgeRange(region,edge);
            const x=vertical?(region.left+region.right)/2:region[edge.key];
            const y=vertical?region[edge.key]:(region.top+region.bottom)/2;
            const Grip=vertical?GripHorizontal:GripVertical;
            return <div key={edge.key} className="envelope-photo-grip" role="slider"
              tabIndex={saving?-1:0} aria-disabled={saving||undefined} aria-label={'Crop '+edge.label.toLowerCase()}
              aria-orientation={vertical?'vertical':'horizontal'}
              aria-valuemin={vertical?100-max:min} aria-valuemax={vertical?100-min:max}
              aria-valuenow={vertical?100-region[edge.key]:region[edge.key]}
              aria-valuetext={region[edge.key]+'% from the '+(vertical?'top':'left')}
              style={{left:x+'%',top:y+'%'}}
              onPointerDown={event=>beginSelection(event,edge)}
              onKeyDown={event=>{if(!saving)moveEdgeWithKeyboard(event,edge);}}>
              <span aria-hidden="true"><Grip size={18}/></span>
            </div>;
          })}
        </>}
      </div>
    </div>}
    {ready&&<details className="envelope-photo-edges">
      <summary>Adjust crop edges</summary>
      <div>
        {edges.map(edge=>{
          const [min,max]=edgeRange(region,edge);
          return <label key={edge.key}>{edge.label}
            <input type="range" min={min} max={max} value={region[edge.key]} aria-valuetext={region[edge.key]+'%'}
              disabled={saving} onChange={event=>{
                const value=Number(event.target.value);
                setRegion(current=>setEdge(current,edge,value));
              }}/>
          </label>;
        })}
      </div>
    </details>}
    {error&&<Notice kind="error" message={error}/>}
    <div className="actions envelope-photo-tools">
      <button type="button" disabled={saving} onClick={close}>Cancel</button>
      {ready&&cropped&&<button type="button" disabled={saving} onClick={()=>setRegion(wholePhoto)}><RotateCcw size={16}/>Reset crop</button>}
      <button type="button" className="primary" disabled={saving||!valid||(!ready&&!error)} onClick={()=>void saveEdit()}>
        <Check size={17}/>{saving?'Saving edit\u2026':'Save edit'}
      </button>
    </div>
  </Dialog>;
}
