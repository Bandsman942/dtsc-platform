import { test, expect } from "./support/test.mjs";

const baseUrl=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const email=process.env.E2E_DTSC_ADMIN_EMAIL || process.env.E2E_USER_EMAIL;
const password=process.env.E2E_DTSC_ADMIN_PASSWORD || process.env.E2E_USER_PASSWORD;

async function auth(page) {
  const response=await page.context().request.post(`${baseUrl}/api/auth/sign-in`,{
    data:{email,password,next:"/admin"},
    headers:{origin:baseUrl,referer:`${baseUrl}/auth/sign-in`},
  });
  expect(response.ok(),await response.text()).toBeTruthy();
}

for(const width of [390,768,1024,1440]) {
  test(`console spaces, location, and no horizontal overflow at ${width}px`,async({page})=>{
    test.skip(!email||!password,"Requires isolated DTSC Console administrator");
    await page.setViewportSize({width,height:900});
    await auth(page);
    await page.goto(`${baseUrl}/admin`,{waitUntil:"domcontentloaded"});
    const spaces=page.locator("[data-console-space]:visible");
    await expect(spaces).not.toHaveCount(0);
    await expect(page.locator("[data-console-breadcrumb]")).toBeVisible();
    await spaces.filter({hasText:/Site/}).first().click();
    await expect(page.locator("[data-console-section-tab]")).not.toHaveCount(0);
    await page.locator("[data-link-row] a").first().click();
    await expect(page).toHaveURL(/focus=/);
    const back=page.locator("[data-console-depth-back]");
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).not.toHaveURL(/focus=/);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
}

test("views remain URL-addressable and paginated filters preserve depth",async({page})=>{
  test.skip(!email||!password,"Requires isolated DTSC Console administrator");
  await page.setViewportSize({width:1440,height:900});
  await auth(page);
  await page.goto(`${baseUrl}/admin/subscriptions`,{waitUntil:"domcontentloaded"});
  const views=page.locator("[data-console-views] a");
  await expect(views).toHaveCount(4);
  await views.nth(1).click();
  await expect(page).toHaveURL(/focus=billing-payments/);
  await expect(views.nth(1)).toHaveAttribute("aria-current","page");
  const pagination=page.locator("[data-console-server-pagination]");
  await expect(pagination).toBeVisible();
  const urls=await pagination.locator("a").evaluateAll(links=>links.map(link=>link.getAttribute("href")));
  expect(urls.every(url=>url?.includes("focus="))).toBe(true);
  await page.goBack();
  await expect(page).not.toHaveURL(/focus=/);
});
