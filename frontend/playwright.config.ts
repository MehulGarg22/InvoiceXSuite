import {defineConfig,devices} from '@playwright/test';
const port=process.env.NYAYDESK_TEST_PORT||'3011';
if(!/^\d+$/.test(port)||Number(port)<1024||Number(port)>65535)throw new Error('Choose a valid test port.');
export default defineConfig({
 testDir:'cloud-smoke',timeout:20000,workers:1,
 use:{...devices['Desktop Chrome'],baseURL:'http://localhost:'+port,channel:process.platform==='win32'?'msedge':undefined},
 webServer:{command:'npm start',url:'http://localhost:'+port,reuseExistingServer:false,timeout:120000,env:{BROWSER:'none',HOST:'localhost',PORT:port}}
});
