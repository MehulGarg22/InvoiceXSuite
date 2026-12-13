import {test,expect} from '@playwright/test';
// Isolated UI smoke checks never contact cloud services or use a real account.
for(const width of [320,1440])test('sign-in and account forms fit at '+width+'px',async({page,baseURL})=>{
 await page.setViewportSize({width,height:900});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(baseURL!).origin?route.continue():route.abort());
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Sign in to your workspace'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Create your account'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
