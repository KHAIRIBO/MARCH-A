// Records the real MARCHA website (local dev server) scene by scene.
// Usage: node record.cjs [site|account|till|pay|staff|admin ...]   (default: all except admin)
const { chromium } = require("playwright");
const { BASE, sleep, accounts, preparePage, login, startRecording, smoothScroll, glide, typeSlow, waitImages } = require("./lib.cjs");

const DESKTOP = { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: "fr-FR", timezoneId: "Africa/Tunis" };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "fr-FR", timezoneId: "Africa/Tunis",
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" };

async function desktop(browser) {
  const context = await browser.newContext(DESKTOP);
  await preparePage(context);
  return context;
}

async function closePromo(page) {
  const close = page.locator(".promo-popup-close");
  if (await close.isVisible().catch(() => false)) await close.click();
}

const scenes = {
  // Scene 2 — shopping: hero, search, catalog, product page.
  async site(browser) {
    const context = await desktop(browser);
    const page = await context.newPage();
    await page.goto(`${BASE}/`); await waitImages(page); await closePromo(page);
    await page.mouse.move(1500, 500);
    const rec = await startRecording(page, "site-home");
    await sleep(1600);
    await glide(page, page.locator("#market-search"));
    await typeSlow(page.locator("#market-search"), "Orange", 120);
    await sleep(1500);
    await page.locator("#market-search").fill("");
    await smoothScroll(page, 900, 2200);
    await sleep(900);
    await smoothScroll(page, 1800, 2200);
    await sleep(1000);
    await rec.stop();

    await context.close();
  },

  async catalog(browser) {
    const context = await desktop(browser);
    const page = await context.newPage();
    await page.goto(`${BASE}/marche`); await page.waitForLoadState("networkidle").catch(() => {}); await sleep(1500); await closePromo(page);
    const rec2 = await startRecording(page, "site-catalog");
    await sleep(900);
    await typeSlow(page.locator("#catalog-search"), "Pomme", 110);
    await sleep(1300);
    const cards = page.locator(".product-card");
    if (await cards.count()) {
      await glide(page, cards.first().locator(".product-image-button"));
      await sleep(700);
      await glide(page, cards.first().locator(".product-add-button"), { click: true });
      await sleep(900);
    }
    await page.locator("#catalog-search").fill("");
    await sleep(800);
    await smoothScroll(page, 500, 1600);
    await sleep(700);
    const card = page.locator(".product-card").nth(2);
    await glide(page, card.locator(".product-image-button"), { click: true });
    await waitImages(page);
    await sleep(2600);
    await rec2.stop();
    await context.close();
  },

  // Scene 3 — customer account: dashboard, wallet, redeem the demo recharge code.
  async account(browser) {
    const { customer, rechargeCode } = accounts();
    const context = await desktop(browser);
    await login(context, customer.email, customer.password);
    const page = await context.newPage();
    await page.goto(`${BASE}/compte`); await page.locator(".cd-hero").waitFor(); await waitImages(page);
    await page.mouse.move(1200, 600);
    const rec = await startRecording(page, "account");
    await sleep(2200);
    await smoothScroll(page, 420, 1800);
    await sleep(1200);
    await smoothScroll(page, 0, 1200);
    const walletTab = page.locator(".cd-nav-item").nth(1);
    await glide(page, walletTab, { click: true });
    await sleep(1400);
    const codeInput = page.locator("#cd-code");
    const code = typeof rechargeCode === "string" ? rechargeCode : rechargeCode?.code;
    if (code && await codeInput.isVisible().catch(() => false)) {
      await typeSlow(codeInput, code, 70);
      await sleep(500);
      await glide(page, page.locator(".cd-redeem button[type=submit]").first(), { click: true });
      await sleep(3200);
    }
    await smoothScroll(page, 380, 1800);
    await sleep(1800);
    const ordersTab = page.locator(".cd-nav-item").nth(2);
    await glide(page, ordersTab, { click: true });
    await sleep(2400);
    await rec.stop();
    await context.close();
  },

  // Scene 4a — shop till: build a cart by scanning (read-only, nothing is sold).
  async till(browser) {
    const { employee } = accounts();
    const context = await desktop(browser);
    await login(context, employee.email, employee.password);
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("marcha-till-mode", "scan"));
    await page.goto(`${BASE}/caisse`); await page.locator(".tm-modes").waitFor(); await sleep(800);
    const rec = await startRecording(page, "till-scan");
    await sleep(1200);
    const input = page.locator(".tm-scan-form input");
    for (const name of ["Pomme de terre", "Orange", "Carotte"]) {
      await typeSlow(input, name, 75);
      await page.keyboard.press("Enter");
      const result = page.locator(".tm-results button").first();
      await result.waitFor({ timeout: 6000 }).catch(() => {});
      await sleep(600);
      if (await result.isVisible().catch(() => false)) await glide(page, result, { click: true, steps: 18 });
      await sleep(900);
    }
    const plus = page.locator(".tm-qty button[aria-label='Plus']").first();
    if (await plus.isVisible().catch(() => false)) { await glide(page, plus, { click: true }); await sleep(400); await plus.click(); }
    await sleep(1200);
    await glide(page, page.locator(".tm-charge"));
    await sleep(1600);
    await rec.stop();
    // Clear the cart without selling anything.
    await page.locator(".tm-cart-foot .tm-btn").first().click().catch(() => {});
    await context.close();
  },

  // Scene 4b — QR payment: till (desktop) and customer phone recorded at the same time.
  async pay(browser) {
    const { employee, customer } = accounts();
    const tillContext = await desktop(browser);
    await login(tillContext, employee.email, employee.password);
    const phoneContext = await browser.newContext(PHONE);
    await preparePage(phoneContext);
    await login(phoneContext, customer.email, customer.password);

    const point = await (await tillContext.request.get(`${BASE}/api/employee/pay-point`)).json();
    const till = await tillContext.newPage();
    await till.addInitScript(() => localStorage.setItem("marcha-till-mode", "amount"));
    await till.goto(`${BASE}/caisse`); await till.locator(".tm-keys").waitFor(); await sleep(800);
    const phone = await phoneContext.newPage();
    await phone.goto(`${BASE}${point.path}`); await sleep(1500);

    const recTill = await startRecording(till, "pay-till");
    const recPhone = await startRecording(phone, "pay-phone", { width: 780, height: 1688 });
    await sleep(1000);
    for (const key of ["1", "2"]) { await glide(till, till.locator(".tm-key", { hasText: key }).first(), { click: true, steps: 14 }); await sleep(350); }
    await typeSlow(till.locator(".tm-description"), "Démo vidéo", 60);
    await sleep(500);
    await glide(till, till.locator(".tm-charge"), { click: true });
    await till.locator(".tm-customer-view").waitFor({ timeout: 8000 });
    // The customer's open pay page picks the new request up, then auto-pays from the wallet.
    await phone.locator(".pay-success").first().waitFor({ timeout: 25000 }).catch(() => console.warn("  ! phone success not detected"));
    await sleep(4200);
    const tillTimes = await recTill.stop();
    const phoneTimes = await recPhone.stop();
    console.log(`  sync offset phone-till: ${(phoneTimes.start - tillTimes.start).toFixed(3)} s`);
    require("node:fs").writeFileSync(require("node:path").join(__dirname, "..", "clips", "pay-sync.json"),
      JSON.stringify({ offset: phoneTimes.start - tillTimes.start }, null, 2));
    await tillContext.close(); await phoneContext.close();
  },

  // Scene 5 — staff space: the day's sales split by method, history.
  async staff(browser) {
    const { employee } = accounts();
    const context = await desktop(browser);
    await login(context, employee.email, employee.password);
    const page = await context.newPage();
    await page.goto(`${BASE}/employe`); await waitImages(page); await sleep(1200);
    const rec = await startRecording(page, "staff");
    await sleep(2000);
    await smoothScroll(page, 600, 2200);
    await sleep(1500);
    await smoothScroll(page, 1200, 2200);
    await sleep(1500);
    await rec.stop();
    await context.close();
  },

  // Scene 5 — admin (only with an admin login supplied by the owner in ADMIN_ENV).
  async admin(browser) {
    const file = process.env.ADMIN_ENV;
    if (!file || !require("node:fs").existsSync(file)) { console.log("  - admin skipped (no ADMIN_ENV file)"); return; }
    const env = Object.fromEntries(require("node:fs").readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
    const context = await desktop(browser);
    await context.addInitScript(() => {
      const css = document.createElement("style");
      // Admin views list real customers: blur personal columns.
      css.textContent = "td:has(a[href^='mailto']), .admin-email, [data-pii] { filter: blur(6px) }";
      document.addEventListener("DOMContentLoaded", () => document.head.appendChild(css));
    });
    await login(context, env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
    const page = await context.newPage();
    await page.goto(`${BASE}/admin`); await waitImages(page); await sleep(1500);
    const rec = await startRecording(page, "admin");
    await sleep(2500);
    await smoothScroll(page, 700, 2400);
    await sleep(2000);
    await rec.stop();
    await context.close();
  },
};

(async () => {
  const wanted = process.argv.slice(2);
  const list = wanted.length ? wanted : ["site", "catalog", "account", "till", "pay", "staff"];
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--hide-scrollbars", "--disable-gpu", "--disable-dev-shm-usage"] });
  try {
    for (const name of list) {
      console.log(`▶ ${name}`);
      await scenes[name](browser);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
