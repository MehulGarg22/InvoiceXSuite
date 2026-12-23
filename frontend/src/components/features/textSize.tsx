import {createContext,useContext,useEffect,useLayoutEffect,useState,type ReactNode} from 'react';
import {Type} from 'lucide-react';

const textSizes={standard:100,large:112.5,larger:125} as const;
type TextSize=keyof typeof textSizes;
const key='nyaydesk:text-size';
function readSize():TextSize {
  try {
    const value=localStorage.getItem(key);
    if(value==='large'||value==='larger')return value;
  } catch { /* Browser storage can be disabled. */ }
  return 'standard';
}
const TextSizeContext=createContext<{size:TextSize;setSize:(size:TextSize)=>void}>({size:'standard',setSize:()=>{}});

export function TextSizeProvider({children}:{children:ReactNode}) {
  const [size,setSize]=useState(readSize);
  useLayoutEffect(()=>{document.documentElement.dataset.textSize=size;},[size]);
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(!event.key||event.key===key)setSize(readSize());};
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  function change(next:TextSize){
    setSize(next);
    try{localStorage.setItem(key,next);}catch{/* The open workspace still uses the selected size. */}
  }
  return <TextSizeContext.Provider value={{size,setSize:change}}>{children}</TextSizeContext.Provider>;
}

export function useTextScale() {
  return textSizes[useContext(TextSizeContext).size]/100;
}

export function TextSizeControl() {
  const {size,setSize}=useContext(TextSizeContext);
  return <label className="theme-select"><Type size={17} aria-hidden="true"/>
    <span className="theme-control-label">App text size</span>
    <select aria-label="App text size" value={size} onChange={event=>{
      const next=event.target.value;
      if(next==='standard'||next==='large'||next==='larger')setSize(next);
    }}>
      <option value="standard">Standard</option><option value="large">Large</option><option value="larger">Extra large</option>
    </select>
  </label>;
}
