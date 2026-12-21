# MARCHA — LinkedIn showcase video (full-site tour)

| File | What it is |
|---|---|
| `LinkedIn_Post/` | Everything to post, in one folder, with the steps in `HOW_TO_POST.txt`. The export scripts write the video, captions and cover here. |
| `LinkedIn_Post/MARCHA_LinkedIn_Showcase.mp4` | 90 s, 1920x1080, H.264 30 fps, AAC 48 kHz, −15 LUFS, with the original soundtrack. Video and sound only, with no subtitle track inside. VS Code's built-in player plays it without sound (no AAC support), so use another player to hear the music. |
| `LinkedIn_Post/MARCHA_LinkedIn_Cover.jpg` | 1920x1080 video thumbnail, design C: "Shop. Pay. Manage." in English over the storefront, the phone payment and the back office, about 240 KB. |
| `LinkedIn_Post/MARCHA_LinkedIn_Showcase.srt` | English captions. Upload this on LinkedIn with the video: it is the only way LinkedIn takes captions. |
| `LinkedIn_Post/MARCHA_LinkedIn_Description.txt` | The post, ready to paste. The stack it lists was checked against `package.json`. |
| `MARCHA_LinkedIn_Preview.mp4` | 15 s cut: brand, French → Arabic switch, QR payment with both screens confirming, admin finances, closing. Kept out of `LinkedIn_Post/`: it is only for a later, separate post. Cover C fits it too, since C names no length. |
| `LinkedIn_Post/Carousel/` | The second post: `MARCHA_Carrousel.pdf`, a 9-slide carousel in French about the project and the technical work, and `MARCHA_Carrousel_Texte.txt`, its post text. |
| `cover-options/` | Every cover design: A dark bento, B light 3D, C keynote (the main one), D avatar. Every app screen on them is a real frame from `clips/`. |
| `Email_WhatsApp/MARCHA_Presentation_avec_video.pdf` | The carousel to send directly, not to post: the 90 s MP4 is stored inside as an attachment (`MARCHA_Demo_90s.mp4`), and the cover and last slide say so. About 47 MB. |
| `build/carousel/` | The carousel slides as 2160x2160 JPEGs, the same images as the PDF pages; `email/` holds the email copy's slides. |
| `v1-payments/` | The first, payment-only version (75 s), kept for reference. |
| `clips/` | Raw screen recordings of the real app, cleaned (see Privacy). |
| `build/audio/soundtrack.wav` | The original soundtrack before the loudness step. |
| `src/` | Everything needed to record, edit and export again. |

## What the video shows
1. **Storefront** (home page, French → Arabic switch, catalogue, product page, cart).
2. **Customer account**: wallet top-up with a recharge code.
3. **Payments**: products scanned at the shop till, then a QR payment where the wallet pays by itself and both screens confirm.
4. **Back office**: dashboard, orders, products and their QR labels, finances, recharge codes, staff.

## How it was made
- Every website shot is a real recording of the app on the local dev server, captured with Chrome's screencast at 1920x1080 with no browser interface. `src/record.cjs` has the account, till and payment scenes. The phone is a 390x844 mobile browser recorded at the same time as the till. `src/record2.cjs` has the storefront, catalogue, cart and admin scenes, and writes the moment of each click to `clips/<clip>.marks.json`.
- `src/compose.html` and `src/render.cjs` render every frame in headless Chromium: titles, zooms, the split screen, labels and transitions. The edit decisions are in `src/timeline.cjs`, and sound effects are placed on the recorded click times.
- `src/music.cjs` generates the music and sound effects in code: no samples and no third-party music, so the project owns them.
- `src/finish.cjs` does the export with FFmpeg: measured gain to −15 LUFS, a −1.5 dBFS limiter, and +faststart.

## What the edit changes
- Typing, scrolling, mouse movement and idle waiting are sped up (1.2–6x). Server work, meaning the recharge-code check and the payment itself, plays in real time.
- The catalogue's category request and search are left out, not sped up. On the dev server they took 4–7 s to the first byte while the page was loading. The catalogue scene starts once the category is on screen.
- 0.4 s is cut from the payment shot. After paying, the customer page flashes its idle screen for a few frames before the success animation. This is a small app glitch worth fixing.
- The cart scene stops on "Confirmer la commande" without placing an order. Placing orders needs the migration `supabase/migrations/20261220220000_optional_zone_delivery_confirmation.sql`, which is not applied yet. No delivery zone is active either, so orders cannot be placed at the moment. For that reason, the payment-choice page shown after an order is not in the video.
- The labels describe what is on screen, and every feature shown exists in the app.

## Cover
- The main cover is design C, `src/cover-keynote.html`, chosen by the user on 2026-12-21. `MAIN` in `src/cover.cjs` names it. With the play button LinkedIn may show at the centre of a video, the button sits on the "QR & NFC" label above the phone; the headline stays clear.
- Design D (`src/cover-avatar.html`, headline "J'ai codé MARCHA.") is kept in `cover-options/`. Its avatar comes from `public/khairi.png`, which is not modified and never leaves the machine. That file is already a cutout, and its hoodie print reads "MARCHAO", with a stray O after the leaf A. `src/avatar.cjs` makes a copy in `build/cover/`, paints the O over with the fabric just below it so the print reads "MARCHA", removes the grey fringe on the edges and scales the knees-up crop with Lanczos.
- The laptop shows the catalogue (`store.png`) and the phone shows the payment success (`phone.png`), both frames from the recordings.

## Carousel
- `src/carousel.html` holds the 9 slides (1080x1080, French, the look of cover C): cover "Acheter. Payer. Gérer.", the project, the storefront, the wallet, paying at the till, the back office, the architecture, the technical choices, and a closing slide. `node src/carousel.cjs` renders each slide at 2x and puts the JPEGs, unchanged, into the PDF.
- Every claim was checked against the code: row locks (`FOR UPDATE`) and execute rights kept for the server in `supabase/migrations/`, Helmet, Zod and rate limiting in `server/src/`, AES-256-GCM in `server/src/wallet.ts`, the payer taken from `request.userId`, no Supabase client in the browser code, and automatic payment (on by default) for amounts up to 200 DT after a 2 s countdown the customer can stop (`src/EmployeePayments.tsx`).
- The till's QR code on slides 2 and 5 encodes a `http://localhost:5173/payer/e/…` address from the dev server, so scanning it opens nothing.
- The closing slide says the 90 s video is on the user's profile: post the video first.
- `node src/carousel.cjs` also builds the email copy from the same HTML, with `body.email`: a band on the cover and a closing line saying the video is attached. `pdf-lib` stores the MP4 inside the PDF as an embedded file and sets the PDF to open on its attachments list. PDF.js, Firefox's PDF engine, lists the attachment and reads it back byte-identical to the MP4. Adobe Acrobat Reader and Firefox show attachments. Phone PDF viewers, and often Chrome and Edge, don't, so send the MP4 as well over WhatsApp. LinkedIn would ignore the attachment, so this copy stays out of `LinkedIn_Post/`.

## Privacy
- The recording browser hid three things with injected CSS: the demo customer's email, the admin's email in the top bar, and the site's Christmas snow and music player. No site code was changed.
- In the admin recordings, table columns holding personal data are blurred in the recording browser: name, e-mail, phone, client, employee and "used by". Free-text delivery notes are blurred too.
- The demo recharge code is blurred in the video and in `clips/account.mp4`. It is single-use and already redeemed.
- The staff page's order list, which contains a customer's name, is blanked in `clips/staff.mp4` (v1).
- None of these files contain logins. They are passed through `DEMO_ACCOUNTS`, a JSON file kept outside the repo.

## What recording wrote to the database
These writes were approved for the video, using demo accounts only:
- The demo accounts "Demo Client" (customer, with the 1,000 DT signup credit) and "Caisse Démo" (employee).
- One 20 DT recharge code, redeemed by Demo Client.
- One 12 DT wallet payment from Demo Client to Caisse Démo, labelled "Démo vidéo". It appears in that day's sales as wallet credit.
- A temporary "Demo Admin" account with the admin role, used only to film the admin pages. Right after recording, its admin role was removed and the account was deactivated. Its login is now refused.
- One made-up delivery address for Demo Client ("Maison — 12 Rue du Marché, Tunis").
- No order was placed. Carts and favourites are only stored in the browser. The product-scan cart at the till was cleared without selling anything, so stock is unchanged.

## Export again
Tools live outside the repo: `npm i playwright@1.66.1 ffmpeg-static@5.3.0 pdf-lib@1.17.1`, then `npx playwright install chromium`. The avatar step uses the app's own `sharp`, so run `npm install` in the repo first.

```sh
export NODE_PATH=<tools>/node_modules
export FFMPEG=<tools>/node_modules/ffmpeg-static/ffmpeg.exe
node src/render.cjs      # extract the clips, render 2,700 frames (about 6 min)
node src/music.cjs       # soundtrack
node src/finish.cjs      # showcase, preview, SRT, covers (what gets posted goes to LinkedIn_Post/)
node src/carousel.cjs              # carousel PDF (LinkedIn_Post/Carousel/) and its copy with the video (Email_WhatsApp/)
node src/cover.cjs keynote         # covers only: render design C after editing src/cover-keynote.html
node src/cover.cjs --main avatar   # make another design the main cover (bento, light, keynote, avatar); set MAIN in src/cover.cjs to keep it
node src/avatar.cjs --force        # remake the avatar after changing its crop or scale
```

To record clips again, run the dev server, set `DEMO_ACCOUNTS`, then run `node src/record2.cjs tour arabic browse cart`. These scenes only add the demo address if it is missing. `node src/record2.cjs admin` needs an admin entry in `DEMO_ACCOUNTS`. `checkout`, `orders` and `adminOrders` would place a demo order, then cancel it. Run them only once the migration above is applied. `node src/record.cjs` redeems a recharge code, which must be a new one, and makes a 12 DT payment.

## Seen while recording (app, not video)
- After paying, the customer payment page briefly shows its idle state (about 0.4 s).
- Product search with a category filter answered in 4–7 s inside the browser, against 1–2.5 s for a single request with curl. This is worth profiling.
- Some site images show the name "MARCHÉO" (hero, "Le marché de demain") while the site is called MARCHA.
- In Arabic, the home category cards stay partly French: "produits publiés" has no entry in `src/i18n.ts`, and the database names "Fruits & Legumes", "Viandes & Poissons" and "Produits Laitiers & Fromages" don't match its keys ("Fruits & légumes", "Fromages & crémerie", …). The video says "right-to-left layout" rather than "fully translated" for this reason.
