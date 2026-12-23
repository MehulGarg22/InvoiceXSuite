import {useEffect,useLayoutEffect,useState,type ReactNode} from 'react';
import AntApp from 'antd/lib/app';
import ConfigProvider from 'antd/lib/config-provider';
import theme from 'antd/lib/theme';
import {useTextScale} from './textSize';
export type Appearance='light'|'dark'|'system';
const storageKey='nyaydesk:theme';
const readTheme=():Appearance=>{try{const value=localStorage.getItem(storageKey);return value==='light'||value==='dark'?value:'system';}catch{return 'system';}};
export function StudioProvider({children,preference}:{children:ReactNode;preference?:Appearance}){
 const [saved,setSaved]=useState(readTheme),[systemDark,setSystemDark]=useState(()=>window.matchMedia?.('(prefers-color-scheme: dark)').matches??false);
 const textScale=useTextScale();
 const appearance=preference??saved,dark=appearance==='dark'||(appearance==='system'&&systemDark);
 useEffect(()=>{const media=window.matchMedia?.('(prefers-color-scheme: dark)');const update=()=>setSystemDark(media?.matches??false);media?.addEventListener('change',update);const sync=()=>setSaved(readTheme());window.addEventListener('storage',sync);window.addEventListener('nyaydesk:theme',sync);return()=>{media?.removeEventListener('change',update);window.removeEventListener('storage',sync);window.removeEventListener('nyaydesk:theme',sync);};},[]);
 useLayoutEffect(()=>{document.documentElement.dataset.theme=appearance;if(preference){try{const previous=localStorage.getItem(storageKey);localStorage.setItem(storageKey,preference);if(previous!==preference)window.dispatchEvent(new Event('nyaydesk:theme'));}catch{/* Theme remains available without browser storage. */}}},[appearance,preference]);
 return <ConfigProvider theme={{algorithm:dark?theme.darkAlgorithm:theme.defaultAlgorithm,token:{colorPrimary:dark?'#a9c2ff':'#3158ce',colorInfo:dark?'#a9c2ff':'#3158ce',colorBgContainer:dark?'#152135':'#ffffff',colorText:dark?'#edf3ff':'#17243b',colorBorder:dark?'#40536f':'#dfe6f0',borderRadius:12,controlHeight:44,fontFamily:'Ledger, system-ui, sans-serif',fontSize:14*textScale}}}><AntApp className="studio-provider">{children}</AntApp></ConfigProvider>;
}
