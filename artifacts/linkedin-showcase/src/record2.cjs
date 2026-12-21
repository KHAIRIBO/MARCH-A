// Full-site scenes for the MARCHA showcase (local dev server, demo accounts only).
// Usage: node record2.cjs [tour|arabic|browse|admin|cart|checkout|orders|adminOrders ...]
//   checkout creates one demo order for Demo Client; adminOrders cancels it again (releases its stock).
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { ROOT, BASE, sleep, accounts, preparePage, login, startRecording, smoothScroll, glide, typeSlow, waitImages, protectAdmin } = require("./lib.cjs");

const DESKTOP = { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: "fr-FR", timezoneId: "Africa/Tunis" };
const clipFile = (name) => path.join(ROOT, "clips", name);

async function desktop(browser, setup) {
  const context = await browser.newContext(DESKTOP);
  await preparePage(context);
  if (setup) await setup(context);
  return context;
}
async function closePromo(page) {
  const close = page.locator(".promo-popup-close");
  if (await close.isVisible().catch(() => false)) await close.click();
}
async function seedCart(context) {
  const cart = fs.existsSync(clipFile("cart.json")) ? fs.readFileSync(clipFile("cart.json"), "utf8") : null;
  if (cart) await context.addInitScript((value) => localStorage.setItem("marcheo-cart", value), cart);
}
// Demo Client gets one made-up delivery address (fictional street and number) if it has none.
async function ensureAddress(context) {
  const list = await (await context.request.get(`${BASE}/api/customer/addresses`)).json();
  if ((list.addresses ?? list).length) return;
  const res = await context.request.post(`${BASE}/api/customer/addresses`, { data: { label: "Maison", recipient: "Demo Client", phone: "+21620000000", street: "12 Rue du Marché", city: "Tunis", postalCode: "1000", region: "Tunis" } });
  if (!res.ok()) throw new Error(`demo address: ${res.status()}`);
  console.log("  + demo address added");
}
// Smoothly scrolls an element to `top` px below the viewport edge, so a later click never jump-scrolls.
async function scrollToElement(page, locator, ms = 1300, top = 160) {
  const y = await locator.evaluate((el, offset) => Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset), top);
  await smoothScroll(page, y, ms);
}

const scenes = {
  // Home page from the hero to the footer.
  async tour(browser) {
    const context = await desktop(browser);
    const page = await context.newPage();
    await page.goto(`${BASE}/`); await waitImages(page); await closePromo(page);
    await page.mouse.move(1500, 520);
    const rec = await startRecording(page, "tour");
    await sleep(1300);
    await glide(page, page.locator("#market-search"));
    await typeSlow(page.locator("#market-search"), "Ora", 150);
    rec.mark("search");
    await sleep(1500);
    await page.locator("#market-search").fill("");
    await smoothScroll(page, "#categories", 1700);
    const card = page.locator(".category-grid > *").nth(1);
    if (await card.isVisible().catch(() => false)) await glide(page, card);
    rec.mark("categories");
    await sleep(900);
    await smoothScroll(page, "#catalogue", 1600);
    rec.mark("featured");
    await sleep(1000);
    await smoothScroll(page, "#engagements", 1600);
    rec.mark("engagements");
    await sleep(900);
    await smoothScroll(page, "#vision", 1600);
    rec.mark("vision");
    await sleep(900);
    await smoothScroll(page, "footer", 1800);
    rec.mark("footer");
    await sleep(1000);
    await rec.stop();
    await context.close();
  },

  // The same page switching to Tunisian Arabic, right-to-left.
  async arabic(browser) {
    const context = await desktop(browser);
    const page = await context.newPage();
    await page.goto(`${BASE}/`); await waitImages(page); await closePromo(page);
    await page.mouse.move(1300, 400);
    const rec = await startRecording(page, "arabic");
    await sleep(1100);
    await glide(page, page.locator(".language-switch"), { click: true });
    rec.mark("switch");
    await sleep(1900);
    await smoothScroll(page, "#categories", 1800);
    await sleep(1400);
    await rec.stop();
    await context.close();
  },

  // Catalogue (category, add to cart, favourite, search) and a product page. Saves the cart for checkout.
  async browse(browser) {
    const { customer } = accounts();
    const context = await desktop(browser);
    await login(context, customer.email, customer.password);
    await context.addInitScript(() => { if (!sessionStorage.getItem("rec-cart-reset")) { localStorage.removeItem("marcheo-cart"); localStorage.removeItem("marcheo-favorites"); sessionStorage.setItem("rec-cart-reset", "1"); } });
    const page = await context.newPage();
    const firstCardHas = (text) => page.waitForFunction((value) => document.querySelector(".product-card")?.textContent?.includes(value), text, { timeout: 20000 });
    const orange = page.locator(".product-card", { hasText: "Orange" }).first();
    // Dry run, not recorded: the same category and search once, so requests and images are not cold.
    await page.goto(`${BASE}/marche`); await page.waitForLoadState("networkidle").catch(() => {}); await closePromo(page);
    await page.locator(".sidebar-category", { hasText: "Fruits" }).first().click();
    await orange.waitFor({ timeout: 20000 }); await waitImages(page);
    await page.locator("#catalog-search").fill("Carotte"); await firstCardHas("Carotte"); await waitImages(page);
    await page.goto(`${BASE}/marche`); await page.waitForLoadState("networkidle").catch(() => {}); await waitImages(page); await sleep(1200); await closePromo(page);
    await page.mouse.move(1200, 500);
    const rec = await startRecording(page, "catalog2");
    await sleep(1000);
    await glide(page, page.locator(".sidebar-category", { hasText: "Fruits" }).first(), { click: true });
    rec.mark("category");
    await orange.waitFor({ timeout: 20000 }); await waitImages(page);
    rec.mark("loaded");
    await sleep(900);
    await scrollToElement(page, orange, 1500);
    await sleep(250);
    await glide(page, orange.locator(".product-image-button"));
    await sleep(500);
    await glide(page, orange.locator(".product-add-button"), { click: true });
    rec.mark("add");
    await sleep(1000);
    await smoothScroll(page, 0, 1100);
    await sleep(300);
    const fav = page.locator(".product-card").nth(1).locator(".favorite-button");
    if (await fav.isVisible().catch(() => false)) { await glide(page, fav, { click: true }); rec.mark("favourite"); }
    await sleep(900);
    await typeSlow(page.locator("#catalog-search"), "Carotte", 110);
    rec.mark("typed");
    await firstCardHas("Carotte");
    rec.mark("results");
    await waitImages(page);
    await sleep(700);
    const carrot = page.locator(".product-card").first();
    await glide(page, carrot.locator(".product-add-button"), { click: true });
    rec.mark("add");
    await sleep(1100);
    await rec.stop();

    // Product page of the searched carrot: gallery, quantity, add to cart.
    await page.locator(".product-card").first().locator(".product-image-button").click();
    await page.locator(".product-page").waitFor(); await waitImages(page); await page.mouse.move(1300, 500); await sleep(800);
    const rec2 = await startRecording(page, "product2");
    await sleep(1200);
    const thumbs = page.locator(".product-gallery-thumbs button");
    if ((await thumbs.count()) > 1) { await glide(page, thumbs.nth(1), { click: true }); await sleep(900); }
    const plus = page.locator(".quantity-selector button").last();
    if (await plus.isVisible().catch(() => false)) { await glide(page, plus, { click: true }); await sleep(500); }
    const add = page.locator(".product-detail-actions button.button-dark").first();
    if (await add.isEnabled().catch(() => false)) { await glide(page, add, { click: true }); rec2.mark("add"); }
    await sleep(1200);
    await smoothScroll(page, ".related-products", 1600);
    await sleep(1000);
    await rec2.stop();
    fs.writeFileSync(clipFile("cart.json"), await page.evaluate(() => localStorage.getItem("marcheo-cart") || "[]"));
    await context.close();
  },

  // Admin dashboard as the temporary Demo Admin, personal data blurred.
  async admin(browser) {
    const { admin } = accounts();
    const context = await desktop(browser, protectAdmin);
    await login(context, admin.email, admin.password);
    const page = await context.newPage();
    const nav = (label) => page.locator(".admin-nav-item", { hasText: label }).first();
    await page.goto(`${BASE}/admin`); await page.locator(".admin-nav-item").first().waitFor(); await waitImages(page); await sleep(1500);
    await page.mouse.move(1400, 500);

    let rec = await startRecording(page, "admin-dash");
    await sleep(2200);
    await smoothScroll(page, 520, 1800);
    await sleep(1300);
    await rec.stop();
    await smoothScroll(page, 0, 10);

    // Orders list only: nothing is clicked (Client and Employé columns are blurred).
    await nav("Commandes").click(); await page.locator(".admin-table").first().waitFor(); await page.waitForLoadState("networkidle").catch(() => {}); await sleep(1200);
    rec = await startRecording(page, "admin-orderlist");
    await sleep(1800);
    await smoothScroll(page, 240, 1600);
    await sleep(1400);
    await rec.stop();
    await smoothScroll(page, 0, 10);

    await nav("Produits").click(); await page.locator(".admin-table").first().waitFor(); await waitImages(page); await sleep(900);
    rec = await startRecording(page, "admin-products");
    await sleep(1200);
    const qr = page.locator(".admin-table tbody tr").first().locator("button", { hasText: /^QR$/ });
    await glide(page, qr);
    await sleep(500);
    const popupPromise = page.waitForEvent("popup");
    await qr.click();
    rec.mark("labels");
    const popup = await popupPromise;
    await sleep(900);
    await rec.stop();
    await popup.setViewportSize({ width: 1920, height: 1080 }).catch(() => {});
    await popup.waitForLoadState().catch(() => {}); await sleep(800);
    const recLabels = await startRecording(popup, "admin-labels");
    await sleep(3000);
    await recLabels.stop();
    await popup.close();

    for (const [label, name, scroll] of [["Finances", "admin-finance", 640], ["Crédit", "admin-codes", 420], ["Employés", "admin-staff", 0]]) {
      await nav(label).click(); await page.waitForLoadState("networkidle").catch(() => {}); await sleep(1400);
      rec = await startRecording(page, name);
      await sleep(1600);
      if (scroll) await smoothScroll(page, scroll, 1800);
      await sleep(1400);
      await rec.stop();
      await smoothScroll(page, 0, 10);
    }
    await context.close();
  },

  // Cart → delivery panel, stopping on "Confirmer la commande" without clicking it: no order is created.
  async cart(browser) {
    const { customer } = accounts();
    const context = await desktop(browser, seedCart);
    await login(context, customer.email, customer.password);
    await ensureAddress(context);
    const page = await context.newPage();
    await page.goto(`${BASE}/panier`); await page.locator(".cart-items-panel").waitFor(); await waitImages(page);
    await page.locator("#checkout-address").waitFor({ timeout: 15000 }); await sleep(1500);
    await page.mouse.move(1300, 500);
    const rec = await startRecording(page, "cart");
    await sleep(1500);
    const qtyPlus = page.locator(".cart-items-panel button[aria-label*='Augmenter'], .cart-items-panel .quantity-selector button").last();
    if (await qtyPlus.isVisible().catch(() => false)) { await glide(page, qtyPlus, { click: true }); rec.mark("qty"); await sleep(900); }
    await smoothScroll(page, ".checkout-panel", 1500);
    await sleep(900);
    const submit = page.locator(".checkout-submit");
    await glide(page, submit);
    rec.mark("hover");
    await sleep(1800);
    await rec.stop();
    await context.close();
  },

  // Cart → checkout → confirm the order → payment choice. Creates one demo order.
  async checkout(browser) {
    const { customer } = accounts();
    const context = await desktop(browser, seedCart);
    await login(context, customer.email, customer.password);
    await ensureAddress(context);
    const page = await context.newPage();
    page.on("response", async (response) => {
      if (response.request().method() === "POST" && /\/api\/customer\/orders$/.test(response.url()) && response.ok()) {
        const body = await response.json().catch(() => ({}));
        const order = body.order ?? body;
        fs.writeFileSync(clipFile("demo-order.json"), JSON.stringify({ id: order.id, orderNumber: order.orderNumber }, null, 2));
      }
    });
    await page.goto(`${BASE}/panier`); await page.locator(".cart-items-panel").waitFor(); await waitImages(page); await sleep(1500);
    await page.mouse.move(1300, 500);
    const rec = await startRecording(page, "checkout");
    await sleep(1400);
    const qtyPlus = page.locator(".cart-items-panel button[aria-label*='Augmenter'], .cart-items-panel .quantity-selector button").last();
    if (await qtyPlus.isVisible().catch(() => false)) { await glide(page, qtyPlus, { click: true }); await sleep(700); }
    await smoothScroll(page, ".checkout-panel", 1500);
    await sleep(900);
    const submit = page.locator(".checkout-submit");
    await submit.waitFor({ timeout: 10000 });
    await glide(page, submit);
    await sleep(500);
    if (!(await submit.isEnabled())) throw new Error("Confirm button disabled: is the optional-zone migration applied?");
    await submit.click();
    rec.mark("confirm");
    await page.locator(".pay-choice").waitFor({ timeout: 15000 });
    rec.mark("choice");
    await smoothScroll(page, 0, 600);
    await sleep(900);
    const options = page.locator(".pay-choice button");
    const count = Math.min(await options.count(), 4);
    for (let i = 0; i < count; i++) { await glide(page, options.nth(i), { steps: 16 }); await sleep(650); }
    await sleep(900);
    await rec.stop();
    await context.close();
  },

  // Customer account: the new order in "Commandes".
  async orders(browser) {
    const { customer } = accounts();
    const context = await desktop(browser);
    await login(context, customer.email, customer.password);
    const page = await context.newPage();
    await page.goto(`${BASE}/compte#orders`); await page.locator(".cd-hero").waitFor(); await waitImages(page); await sleep(1500);
    await page.mouse.move(1300, 500);
    const rec = await startRecording(page, "orders");
    await sleep(1800);
    const details = page.locator(".cd-content button", { hasText: /Détails|Voir/ }).first();
    if (await details.isVisible().catch(() => false)) { await glide(page, details, { click: true }); await sleep(1400); }
    await smoothScroll(page, 360, 1500);
    await sleep(1400);
    await rec.stop();
    await context.close();
  },

  // Admin cancels the demo order (releases its reserved stock).
  async adminOrders(browser) {
    const { admin } = accounts();
    const order = JSON.parse(fs.readFileSync(clipFile("demo-order.json"), "utf8"));
    const context = await desktop(browser, protectAdmin);
    await login(context, admin.email, admin.password);
    const page = await context.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(`${BASE}/admin`); await page.locator(".admin-nav-item").first().waitFor(); await sleep(1200);
    await page.locator(".admin-nav-item", { hasText: "Commandes" }).first().click();
    const row = page.locator(".admin-table tbody tr", { hasText: order.orderNumber });
    await row.waitFor({ timeout: 15000 }); await sleep(900);
    await page.mouse.move(1300, 500);
    const rec = await startRecording(page, "admin-orders");
    await sleep(1500);
    const cancel = row.locator("button", { hasText: "cancelled" });
    await glide(page, cancel);
    await sleep(500);
    await cancel.click();
    rec.mark("cancel");
    await sleep(2200);
    await rec.stop();
    await context.close();
  },
};

(async () => {
  const list = process.argv.slice(2);
  if (!list.length) throw new Error("Name the scenes to record.");
  const browser = await chromium.launch({ args: ["--hide-scrollbars", "--disable-gpu", "--disable-dev-shm-usage"] });
  try {
    for (const name of list) { console.log(`▶ ${name}`); await scenes[name](browser); }
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exit(1); });
