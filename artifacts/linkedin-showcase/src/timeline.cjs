// Edit decision list for "MARCHA — LinkedIn showcase", full-site tour (90 s, 30 fps, 1920x1080).
// Every website shot comes from a real recording in ../clips (record.cjs and record2.cjs).
// map: pieces [globalStart, sourceStart, speed]; still: one source time held; rect: source crop [x, y, w, h]
// animated from rect0 to rect1 (16:9). Fast-forward (speed > 1) is only used for typing, scrolling and idle
// waiting. Server work (code check, payment) plays in real time, so the video never makes the system look
// faster than it is.
// Scenes with soft: true continue the chapter with a cross-dissolve; the others start with a wipe.

const FPS = 30;
const DURATION = 90;

const scenes = [
  { id: "open", start: 0, end: 5.5 },
  { id: "store", start: 5.5, end: 16.0, kicker: "01 — Shopping", title: "Discover a smarter shopping experience.", sub: "Search · categories · featured products" },
  { id: "arabic", start: 16.0, end: 21.0, soft: true, kicker: "01 — Shopping", title: "Français · العربية", sub: "One click switches the storefront to Arabic, right to left" },
  { id: "catalogue", start: 21.0, end: 31.5, soft: true, kicker: "01 — Shopping", title: "Find it. Filter it. Add it.", sub: "Browse by category · one-click add to cart · favourites" },
  { id: "product", start: 31.5, end: 36.5, soft: true, kicker: "01 — Shopping", title: "Every product, in detail.", sub: "Gallery · unit price · stock · quantity" },
  { id: "cart", start: 36.5, end: 43.0, soft: true, kicker: "01 — Shopping", title: "Checkout without surprises.", sub: "Saved addresses · prices re-validated by the server · payment chosen next" },
  { id: "account", start: 43.0, end: 52.0, kicker: "02 — Customer account", title: "Your shopping. Your account. Your credit.", sub: "Wallet with a 1,000 DT welcome credit · recharge codes · full history" },
  { id: "till", start: 52.0, end: 57.0, kicker: "03 — Shop till", title: "Seamless payments. Connected experiences.", sub: "Scan the product labels — the server prices the cart" },
  { id: "pay", start: 57.0, end: 68.9, layout: "split", kicker: "03 — QR & NFC payment", title: "Seamless payments. Connected experiences.", sub: "The customer scans the till's QR code or taps its NFC tag — the wallet pays by itself" },
  { id: "admin", start: 68.9, end: 82.5, kicker: "04 — Operations", title: "One platform. Complete control.", sub: "Orders · products & QR labels · finances · recharge codes · staff" },
  { id: "close", start: 82.5, end: 90.0 },
];

// The demo recharge code (single-use, already redeemed) is blurred while it is typed and checked.
const CODE_FIELD = { rect: [1112, 467, 305, 50], from: 8.0, to: 16.2 };
const ADMIN_FULL = [252, 0, 1668, 938]; // admin main area, sidebar mostly out of frame

const shots = [
  // Home page: search, categories, featured products.
  { scene: "store", start: 5.5, end: 9.4, clip: "tour", map: [[5.5, 1.6, 1]], rect0: [0, 0, 1920, 1080], rect1: [200, 90, 1440, 810] },
  { scene: "store", start: 9.4, end: 12.6, clip: "tour", map: [[9.4, 7.2, 1]], rect0: [60, 40, 1760, 990], rect1: [140, 90, 1600, 900] },
  { scene: "store", start: 12.6, end: 16.0, clip: "tour", map: [[12.6, 10.9, 1.6]], rect0: [80, 60, 1760, 990], rect1: [160, 120, 1600, 900] },
  // Language switch: French to Arabic (right to left).
  { scene: "arabic", start: 16.0, end: 21.0, clip: "arabic", map: [[16.0, 1.4, 1]], rect0: [0, 0, 1920, 1080], rect1: [240, 80, 1440, 810] },
  // Catalogue, from the moment the category is loaded: scroll, add to cart, scroll back, favourite.
  // (The category request and the search are left out rather than sped up: both are server work.)
  { scene: "catalogue", start: 21.0, end: 31.5, clip: "catalog2", map: [[21.0, 8.6, 1.4], [23.0, 11.4, 1], [24.5, 12.9, 1.5], [27.213, 16.97, 1], [28.243, 18.0, 1.25], [30.563, 20.9, 1]],
    rect0: [0, 40, 1840, 1035], rect1: [140, 60, 1500, 843.75] },
  // Product page: gallery, quantity, add to cart.
  { scene: "product", start: 31.5, end: 36.5, clip: "product2", map: [[31.5, 1.0, 1.18]], rect0: [0, 60, 1760, 990], rect1: [100, 150, 1440, 810] },
  // Cart and delivery panel; the recording stops on "Confirmer la commande" (no order is placed).
  { scene: "cart", start: 36.5, end: 43.0, clip: "cart", map: [[36.5, 0.8, 1]], rect0: [40, 80, 1840, 1035], rect1: [110, 90, 1700, 956.25] },
  // Wallet: recharge code (blurred) checked by the server in real time.
  { scene: "account", start: 43.0, end: 45.0, clip: "account", map: [[43.0, 0.6, 1]], rect0: [240, 40, 1440, 810], rect1: [300, 90, 1320, 742.5] },
  { scene: "account", start: 45.0, end: 52.0, clip: "account", map: [[45.0, 9.2, 1.8], [47.333, 13.4, 1]],
    rect0: [300, 90, 1320, 742.5], rect1: [470, 240, 1180, 664], ease: 1.6, masks: [CODE_FIELD] },
  // Shop till: three product labels scanned.
  { scene: "till", start: 52.0, end: 57.0, clip: "till-scan", map: [[52.0, 4.2, 2.2], [53.182, 6.8, 6], [53.932, 11.3, 1.5], [54.665, 12.4, 6], [55.432, 17.0, 1.1]],
    rect0: [0, 0, 1920, 1080], rect1: [540, 30, 840, 473] },
  // Source 15.3–15.7 s is left out: the customer page shows its idle state for a few frames before the success animation.
  { scene: "pay", start: 57.0, end: 68.9, clip: "pay-till", phone: "pay-phone", map: [[57.0, 4.6, 1], [59.4, 7.0, 3], [60.733, 11.0, 1], [65.033, 15.7, 1]],
    rect0: [200, 130, 1300, 731], rect1: [260, 160, 1200, 675] },
  // Admin, as a temporary demo admin; personal data blurred in the recording.
  { scene: "admin", start: 68.9, end: 71.4, clip: "admin-dash", map: [[68.9, 1.3, 1]], rect0: [0, 0, 1920, 1080], rect1: [252, 40, 1600, 900] },
  { scene: "admin", start: 71.4, end: 73.2, clip: "admin-orderlist", still: 1.0, rect0: [280, 100, 960, 540], rect1: [940, 100, 960, 540] }, // pan across the table
  { scene: "admin", start: 73.2, end: 75.1, clip: "admin-products", map: [[73.2, 1.0, 1]], rect0: ADMIN_FULL, rect1: [600, 337.5, 1320, 742.5] },
  { scene: "admin", start: 75.1, end: 76.7, clip: "admin-labels", still: 1.5, rect0: [-120, -200, 960, 540], rect1: [-40, -150, 720, 405] },
  { scene: "admin", start: 76.7, end: 79.2, clip: "admin-finance", map: [[76.7, 1.3, 1.16]], rect0: ADMIN_FULL, rect1: [252, 100, 1600, 900] },
  { scene: "admin", start: 79.2, end: 81.0, clip: "admin-codes", map: [[79.2, 1.5, 1.25]], rect0: ADMIN_FULL, rect1: [300, 150, 1500, 843.75] },
  { scene: "admin", start: 81.0, end: 82.5, clip: "admin-staff", still: 1.5, rect0: ADMIN_FULL, rect1: [320, 100, 1400, 787.5] },
];

// Global time at which a source moment of a clip appears in the edit.
function at(clip, src) {
  for (const shot of shots) {
    if (shot.clip !== clip || !shot.map) continue;
    for (let i = 0; i < shot.map.length; i++) {
      const [g, s, speed] = shot.map[i];
      const end = shot.map[i + 1] ? shot.map[i + 1][0] : shot.end;
      const t = g + (src - s) / speed;
      if (src >= s && t <= end + 1e-6) return Number(t.toFixed(3));
    }
  }
  throw new Error(`${clip} at ${src} s is not in the edit`);
}

const PAY_SUCCESS = at("pay-till", 16.7);  // check mark on the customer's phone
const TILL_SUCCESS = at("pay-till", 18.35); // "Paiement accepté" on the till
const PHONE_DONE = at("pay-till", 16.4);    // success animation starts on the phone

// Sound effects on measured moments of the recordings (marks written by record2.cjs).
const sfx = [
  { type: "tick", t: at("arabic", 2.496) },        // language switch
  { type: "pop", t: at("catalog2", 16.973) },      // add to cart
  { type: "tick", t: at("catalog2", 20.912) },     // favourite
  { type: "pop", t: at("product2", 6.11) },        // add to cart
  { type: "tick", t: at("cart", 2.311) },          // quantity +
  { type: "coin", t: at("account", 16.0) },        // "Recharge réussie"
  ...[6.15, 11.75, 17.55].map((s) => ({ type: "scan", t: at("till-scan", s) })), // a product lands in the till cart
  { type: "chime", t: PAY_SUCCESS },
  { type: "chime2", t: TILL_SUCCESS },
  { type: "tick", t: at("admin-products", 2.632) }, // QR label
];

// Labels under the window, naming what is on screen.
const labels = [
  [7.2, 9.4, "Search the live catalogue"],
  [9.6, 12.6, "Shop by category"],
  [12.8, 15.9, "Featured products · how it works"],
  [17.2, 20.9, "Français → العربية · right-to-left layout"],
  [21.4, 24.3, "Browse by category"],
  [24.5, 28.2, "Add to cart in one click"],
  [28.4, 31.4, "Save favourites"],
  [31.9, 36.4, "Product page · gallery, quantity, add to cart"],
  [37.0, 39.9, "Final prices re-validated by the server"],
  [40.0, 42.9, "Next: pay with MARCHA credit, QR / NFC, card or cash"],
  [45.2, 49.8, "Single-use recharge code (hidden in this video)"],
  [49.95, 51.9, "Code checked by the server · credit added"],
  [52.5, 54.6, "Scan a product's QR label"],
  [54.7, 56.9, "The server prices the cart"],
  [57.3, 59.4, "Cashier charges <b>12 DT</b>"],
  [59.4, 60.733, "QR code shown to the customer"],
  [60.733, PHONE_DONE, "Wallet credit found · auto-pay in <b>2 s</b>"],
  [PHONE_DONE, 69.0, "Paid · <b>the phone confirms, then the till</b>"],
  [69.1, 71.4, "Dashboard · sales, orders and stock"],
  [71.5, 73.2, "Orders · assign staff, update the status"],
  [73.3, 76.7, "Products · one printable QR label each"],
  [76.8, 79.2, "Real money and wallet credit, kept apart"],
  [79.3, 81.0, "Recharge codes · encrypted and masked"],
  [81.1, 82.6, "Staff accounts · every action logged"],
];

// Wipes (chapter changes) and soft cross-dissolves (same chapter).
const cuts = scenes.slice(1).filter((s) => !s.soft).map((s) => s.start);
const softCuts = scenes.filter((s) => s.soft).map((s) => s.start);

const closingChips = ["React + TypeScript", "Express API", "Supabase · PostgreSQL", "French & Arabic (RTL)", "QR & NFC payments"];

// Subtitles (English), aligned with the on-screen text.
const subtitles = [
  [0.8, 5.2, "MARCHA — Le marché, à portée de main."],
  [5.8, 9.9, "Discover a smarter shopping experience."],
  [10.0, 15.8, "Search, categories and featured products from the live catalogue."],
  [16.3, 20.8, "French or Arabic: one click switches the storefront, right to left."],
  [21.3, 27.3, "Browse by category and add to cart in one click."],
  [27.4, 31.3, "Keep your favourites for later."],
  [31.8, 36.3, "Every product page: gallery, unit price, stock and quantity."],
  [36.8, 42.8, "At checkout the server re-validates the prices; the payment method comes next."],
  [43.3, 47.0, "Your shopping. Your account. Your credit."],
  [47.1, 51.8, "A 1,000 DT welcome credit, single-use recharge codes and a full history."],
  [52.3, 56.8, "Seamless payments. Scan the product labels: the server prices the cart."],
  [57.3, 61.0, "The customer scans the till's QR code or taps its NFC tag."],
  [61.1, 68.7, "With enough credit, the wallet pays by itself — and both screens confirm."],
  [69.2, 73.0, "One platform. Complete control."],
  [73.1, 82.3, "Orders, products and QR labels, finances, recharge codes and staff."],
  [82.9, 86.4, "MARCHA — Redefining the shopping experience."],
  [86.5, 89.7, "Built with vision. Designed for people."],
];

module.exports = { FPS, DURATION, scenes, shots, at, PAY_SUCCESS, TILL_SUCCESS, PHONE_DONE, sfx, labels, cuts, softCuts, closingChips, subtitles };
