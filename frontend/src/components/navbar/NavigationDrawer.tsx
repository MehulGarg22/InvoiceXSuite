import type {ReactNode} from 'react';
import Drawer from 'antd/lib/drawer';
export function NavigationDrawer({children,close}:{children:ReactNode;close:()=>void}){
 return <Drawer title="Navigation menu" open onClose={close} placement="left" size="default" width="min(352px, calc(100vw - 24px))" getContainer={false} rootClassName="studio-navigation" className="navigation-drawer" destroyOnClose styles={{body:{padding:16,display:'flex',flexDirection:'column',gap:20}}}>{children}</Drawer>;
}
