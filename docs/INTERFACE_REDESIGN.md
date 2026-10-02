# VoltWay — Interface Review and Redesign Proposal

Reviewed: September 2026. Scope: `frontend/` (React Native / Expo, running on iOS, Android and web).
This document is a proposal, not a changelog. Nothing here has been applied to the app yet.

---

## 1. How this review was done

Every claim below is checkable. The evidence came from four sources:

1. **Full read of the frontend** — `App.js`, all 7 screens, all 9 components, both theme modules (~2,700 lines).
2. **Mechanical audit** of every hex colour, font size, border radius, tappable control and non-icon glyph in `frontend/`.
3. **The app was actually run** — backend on `:3000`, Expo web on `:8081` — and the Login, Home and Booking screens were inspected in a browser at 900×600.
4. **Contrast computed** for the current and proposed palettes using the WCAG 2.1 relative-luminance formula.

Key numbers produced by the audit, referenced throughout:

| Measurement | Result |
| --- | --- |
| Distinct hex colours in `frontend/` | **139** |
| Distinct hex colours in `HomeScreen.js` alone | **60** (142 occurrences) |
| Distinct `borderRadius` values in `HomeScreen.js` | **10** (1, 5, 8, 9, 10, 11, 12, 13, 14, 18) |
| Distinct `fontSize` values in `HomeScreen.js` | **11** (10–28) |
| Tappable `Pressable`s across screens and components | **48** |
| Of those, carrying `accessibilityRole` | **11** |
| Emoji/glyph characters used as UI marks | **12** |
| Files containing a `maxWidth` constraint | **1** (`HomeScreen.js`, `maxWidth: 260` — the header subtitle only) |
| `Platform.OS === 'web'` branches | **7** |
| `100vh` hard-coded strings | **6** |

---

## 2. What is on screen today

**Login.** A branded header, an intro block, and a form card. The card has no maximum width, so at 900px it stretches the full viewport and the email/password/reset controls read as a desktop page. The logo is a single emoji character (`U+26A1`) inside a rounded square, which renders as a different picture on every platform (colour emoji on iOS, a flat glyph on Windows, a monochrome glyph on Android).

**Home.** A dark green header with an eyebrow, a headline and a subtitle, plus a hamburger button. The hamburger button is a fluorescent green (`#1cb81c`) square that appears nowhere else in the product. Below it, in order: a data-provenance banner, a status card, a city search input, a horizontal row of 8 city chips, a station dropdown, a "Book now" button, a map legend line, and then — after all of that — the map itself, at a fixed 420px tall.

**Booking.** This screen is a different product. Its back link is `#2563eb` (a blue), its greys are the slate ramp (`#0f172a`, `#475569`, `#64748b`, `#cbd5e1`), and its primary button is `#0f172a`. It shares no colour with Home except white. The form sits inside a bordered box with an inner scroll of `maxHeight: 420`, which clips the next field mid-line where the content starts to overflow.

---

## 3. Findings

### F1 — Three colour systems are running side by side

This is the single biggest reason the app feels unfinished. Measured by file:

| Screen | Palette | Example values |
| --- | --- | --- |
| `LoginScreen`, `HomeScreen`, `WalletScreen`, `PaymentsScreen`, `RegisterScreen`, `VehiclesScreen`, `NavigationHandoff`, `DataProvenanceBanner` | Forest green | `#0e2a22`, `#16814e`, `#19362c`, `#697a72`, `#1cb81c` |
| `BookingScreen` | Slate + blue | `#0f172a`, `#475569`, `#64748b`, `#2563eb`, `#16a34a`, `#ef4444` |
| `theme/index.js` | Blue ramp (`brand600` `#2563eb`) | `#eff6ff` … `#1d4ed8` |
| `HomeMap.web.js`, `HomeMap.native.js`, route lines, location modal | A third blue | `#1242d6` |

The user-visible effect is exactly what a reviewer notices first: you tap "Book now" (green, `#16814e`) and land on a blue-and-slate form; the "Back" link is a different blue from the "Back to main menu" link on Wallet, which is green.

There is also a fluorescent green (`#1cb81c`, `#35d235`, `#168f16`) used for the hamburger button, the city chip hover state and the chip selected state. It is used nowhere else and it does not belong to the green ramp that surrounds it.

### F2 — A design token layer exists, but nothing uses it

Two competing token modules are present:

- `frontend/src/theme.js` (174 lines, green ramp, `shadows.card` / `shadows.lifted`)
- `frontend/src/theme/index.js` (117 lines, blue ramp, `shadows.card` / `shadows.raised`)

Both are imported by exactly two files, `components/ui/Button.js` and `components/ui/TextField.js`. A search of the whole frontend for any import path containing `components/ui` returns **zero** results: neither component is used by any screen. Resolving the specifier `../theme` yields `theme.js` (`theme/index.js` is unreachable, because file resolution beats directory resolution).

So: **both token files, and the only two components built on them, are dead code.** Every screen draws its own inline `StyleSheet` with literal hex values. That is the mechanism behind F1 — the design language was written and then bypassed.

A second, independent cost: they contradict each other. `theme.js` defines `shadows.lifted`, `theme/index.js` defines `shadows.raised`; `theme.js` has `brand800: #0e2a22`, `theme/index.js` has `brand500: #3b82f6`. Anyone editing "the theme" has a 50% chance of editing the wrong file.

### F3 — Nothing constrains the content width, so web reads as a stretched phone app

A `maxWidth` appears **once** in the entire frontend, on the HomeScreen subtitle. That is why the Login form card, the Home status card, the Booking inputs and the Wallet balance card all stretch to 900px in the browser. The dead `theme.js` even contains the intended fix — `layout.contentMaxWidth: 420` — and no screen reads it.

Long measure is not only an aesthetic problem: a 900px-wide line of 12px text is roughly 180 characters, well past the 70–80 character comfortable reading limit.

### F4 — Type, radius and spacing drift inside single files

`HomeScreen.js` uses 11 font sizes (10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 28) and 10 border radii (1, 5, 8, 9, 10, 11, 12, 13, 14, 18). `borderRadius: 1` and `5` are on the same screen as `13` and `14` for visually equivalent cards. `WalletScreen` uses radii 8, 10, 11, 12, 14; `BookingScreen` uses 6, 8, 10, 14.

Nothing here is individually wrong; collectively it is why the cards look like they were built at different times. Related: the header block in `HomeScreen` uses `paddingTop: 28`, `paddingBottom: 26` and `marginTop: 8`, which is not on any 4pt grid.
### F5 — Emoji are being used as interface icons

Twelve glyph characters are used as functional UI marks:

| Glyph | Where | Used for |
| --- | --- | --- |
| `U+26A1` (bolt) | `LoginScreen` x1, `HomeScreen` x1 | brand mark, station avatar |
| `U+1F4CD` (round pushpin) | `HomeScreen` x2 | map legend prefix |
| `U+267B` (recycling symbol) | `HomeScreen` x1 | "fastest option" badge |
| `U+2713` (check mark) | `HomeScreen` x1 | route-ready confirmation |
| `U+2190` (left arrow) | `BookingScreen` x1 | back affordance |
| `U+2191` (up arrow) | `BookingScreen` x1 | "back to top" |
| `U+25B2` / `U+25BC` | `HomeScreen`, `BookingScreen` | dropdown carets |

Two problems. First, **they render differently on every platform** — `U+26A1` is a yellow colour emoji on iOS, a monochrome glyph on some Android builds, and a flat glyph on Windows; `U+267B` and `U+1F4CD` are colour emoji with no way to recolour them. A brand mark that changes shape per platform cannot carry a brand. Second, several are semantically wrong: `U+267B` (recycling) is being used as a "best route" badge.

The fix is already available with no new dependency: `@expo/vector-icons` is installed (bundled with Expo SDK 52). Ionicons covers every one of these cases with a real, monochrome, tintable glyph.

### F6 — Colour contrast fails in three places, two of them on body text

Computed with the WCAG 2.1 formula:

| Pair | Ratio | Verdict |
| --- | --- | --- |
| `#697a72` caption grey on canvas `#f5f7f4` | **4.21:1** | fails AA for normal text |
| white on pressed/hover green `#1ca85e` | **3.08:1** | fails AA for normal text |
| white on fluorescent green `#1cb81c` | **2.65:1** | fails AA |

`#697a72` is the app's standard secondary text colour — it drives `statusHint`, `pickerItemMeta`, `mapLegendText`, `suggestionReason`, `transactionDate` and `helperText` across Home, Wallet, Payments and Booking. Every one of those strings is below the 4.5:1 minimum at its rendered size.

The button case is subtle but real: `#16814e` with white is 4.90:1 and passes, but the hover/pressed style lightens the background to `#1ca85e`, which drops the same label to 3.08:1. The button is least readable at the exact moment the user presses it.

### F7 — Accessibility: 37 of 48 controls have no role or label

| File | `Pressable`s | `accessibilityRole` | `accessibilityLabel` |
| --- | --- | --- | --- |
| `HomeScreen.js` | 15 | 4 | 3 |
| `BookingScreen.js` | 7 | 0 | 0 |
| `PaymentsScreen.js` | 7 | 0 | 0 |
| `RegisterScreen.js` | 5 | 0 | 0 |
| `WalletScreen.js` | 4 | 0 | 0 |
| `VehiclesScreen.js` | 3 | 0 | 0 |
| `NavigationHandoff.js` | 2 | 2 | 2 |
| `DataProvenanceBanner.js` | 2 | 2 | 0 |
| `Button.js`, `TextField.js`, `PasswordVisibilityToggle.js` (unused/reachable) | 1 each | 1 | 1 |

A `Pressable` with no `accessibilityRole` is announced by a screen reader as plain text, so a blind user cannot tell that "Book now", "Use suggested time", "Remove vehicle" or "Change booking and refund to wallet" are actionable. Several of the dropdown items and city chips also have no accessible name — the label is a nested `Text`, which is read but not marked as a control.

Separately, `SafeAreaProvider` is mounted in `App.js` but **no screen calls `useSafeAreaInsets` or uses `SafeAreaView`**. On a notched device the HomeScreen header (`paddingTop: 28`) and the login top bar sit under the status bar and the camera cutout.

### F8 — Home's information architecture puts the product's primary object below the fold

Home currently stacks, in order: header, provenance banner, status card, city search, 8 city chips, station dropdown, "Book now", legend, map. On a 390×844 phone the map does not appear until roughly 1,000px of scrolling. The map is the reason the app exists.

There are also **three overlapping controls for the same decision** — a free-text city search, a chip row of the same cities, and a station dropdown — plus a separate full-screen location-search dialog after payment. `selectCity` calls `setPickerOpen(true)`, so choosing a city opens the station dropdown as a side effect; and the "Book now" button only appears once a station has been chosen from that dropdown, which means the primary action is hidden on first load.

Finally, `HomeScreen.js` carries two identical `handoffCard` keys in its `StyleSheet` (lines defining the same property twice). Harmless at runtime, but it is a signal that the file has been edited without re-reading it.

### F9 — Web is a second-class target, handled with inline special cases

Seven `Platform.OS === 'web'` branches and six `100vh` strings are scattered through the screens. `WalletScreen`, `VehiclesScreen` and `HomeScreen` each apply their own `webScroll` override (`flex: 0, height: '100vh', maxHeight: '100vh', overflowY: 'scroll'`), because React Native Web needs an explicit viewport height on a scroll container. That is a workaround applied three times, in three slightly different ways (`WalletScreen` and `VehiclesScreen` omit `flex: 0`).

There is also no responsive breakpoint anywhere in the app: no `useWindowDimensions`, no `Dimensions`, no `PixelRatio`. The layout is identical at 390px and at 1440px, which is why the web build looks like a phone screenshot stretched sideways.

### F10 — Money and status are rendered as plain text, not as status

`PaymentsScreen` has four phases (form, waiting, success, failed) but expresses them as three near-identical `ScrollView` returns plus a fourth assembled on one line — the entire form phase is a single ~1,400-character JSX line. The waiting state shows `Status: pending` and a raw `CheckoutRequestId` in the body of the card.

`WalletScreen` stacks a full top-up form and then a full withdrawal form, each with its own amount field, phone field, error slot and button, so the screen is four inputs and two primary actions competing for attention. The balance — the thing the user came for — is a card at the top that scrolls away.

Both screens also print `md`-adjacent hex values into user-visible text on the payments receipts ("Reference: ...", "Result code: ..."), which is fine for a demo but reads as debug output in an otherwise styled app.

---
## 4. The proposed design language

The direction is **not** a new brand. VoltWay already has a defensible identity — a deep forest green that reads as infrastructure and works well for an EV app aimed at Kenya, and which is already baked into `app.config.js` (`splash.backgroundColor: '#0e2a22'`, `adaptiveIcon.backgroundColor: '#0e2a22'`) and therefore into the store assets. Throwing that away would mean re-shooting the icon, splash and store listing.

What follows keeps the green and fixes the three things that are actually broken: **roles** (which green means what), **scope** (a small enough set of values to stay consistent), and **accessibility**.

### 4.1 Principles

1. **One green means "you can act here."** Action green appears only on interactive elements. It never appears as a decorative fill, a heading colour or a chip background unless that chip is selectable.
2. **Two text greys, and neither may fail contrast.** Secondary text is `inkMuted` (5.9:1 or better everywhere it is used). There is no third, lighter grey for text — the current `#697a72` is retired.
3. **Blue is reserved for one meaning: route and location.** The app already draws routes and the driver's position in blue. Making that a stated rule turns the accidental blue into an intentional signal.
4. **One content column on every screen.** Mobile fills the width minus a 16pt gutter; anything wider centres at 520pt with the same gutter. No screen decides this for itself.
5. **Semantic names, never appearance names.** `action`, `danger`, `route`, `canvas` — not `green600`, `blue500`. The palette can then be re-tuned for dark mode or a rebrand without touching screens.

### 4.2 Colour

Replace both existing theme modules with one file, `frontend/src/theme/tokens.js`:

```js
// The single source of visual truth. Screens import roles, never hexes.
export const color = {
  // Surfaces
  canvas: "#F4F7F5",          // page background
  surface: "#FFFFFF",         // cards, sheets, inputs on canvas
  surfaceSunken: "#EDF2EF",   // inset wells (input interiors, metric blocks)
  surfaceInverse: "#0B2B22",  // brand header, balance card
  scrim: "rgba(11, 43, 34, 0.48)",

  // Text
  ink: "#0F1F19",             // primary text            17.1:1 on white
  inkMuted: "#47615A",        // secondary text           6.2:1 on canvas
  inkInverse: "#FFFFFF",      // text on surfaceInverse  15.2:1
  inkInverseMuted: "#B9D6C9", // text on surfaceInverse   9.8:1
  inkDisabled: "#6A857C",     // disabled labels only (exempt from AA)

  // Action
  action: "#12764A",          // primary button / links   5.7:1 on white
  actionPressed: "#0B5A38",   // pressed and focus ring   8.3:1 with white
  actionSubtle: "#E6F4EC",    // tinted button / chip background
  actionBorder: "#B9E0CB",
  onAction: "#FFFFFF",

  // Route and location only
  route: "#1B4FD8",
  routeSubtle: "#E8EEFC",

  // Status
  success: "#15803D", successBg: "#EAF7EF", successBorder: "#B7E4C7",
  warning: "#8A5A12", warningBg: "#FFF6E5", warningBorder: "#F0D69A",
  danger:  "#B3261E", dangerBg:  "#FDF0EF", dangerBorder:  "#F2C0BC",
  info:    "#1E5FA8", infoBg:    "#EEF4FD", infoBorder:    "#BCD4F0",

  // Structure
  border: "#DCE6E0",
  borderStrong: "#C2D2CA",
  skeleton: "#E9F0EC",
};
```

Usage rules, in priority order when two seem to apply:

| Role | Used for | Never used for |
| --- | --- | --- |
| `action` | primary button fill, selected chip, active link | headings, decorative fills, icons that are not tappable |
| `surfaceInverse` | the Home header and the wallet balance card, and nothing else | any other card |
| `actionSubtle` + `actionBorder` | secondary button, selected-but-unfilled chip | page backgrounds |
| `route` | route polyline, driver pin, "navigation" affordances | general links or buttons |
| `success` / `warning` / `danger` / `info` | banners, badges, inline validation | icon tints just because a card looks plain |

Verified contrast (WCAG 2.1):

| Pair | Ratio |
| --- | --- |
| `ink` on `surface` | 17.07:1 |
| `ink` on `canvas` | 16.0:1 |
| `inkMuted` on `canvas` | 6.23:1 |
| `inkMuted` on `surfaceSunken` | 5.93:1 |
| `action` on `surface` | 5.65:1 |
| white on `action` | 5.65:1 |
| white on `actionPressed` | 8.29:1 |
| `inkInverseMuted` on `surfaceInverse` | 9.78:1 |
| `route` on `routeSubtle` | 5.72:1 |
| `success` on `successBg` | 4.55:1 |
| `danger` on `dangerBg` | 5.88:1 |
| `info` on `infoBg` | 5.83:1 |

Every text pair used in the redesign passes AA. Note what this fixes: the pressed state gets *darker*, not lighter, so the label keeps its contrast at the moment of touch (the current `#16814e` to `#1ca85e` hover drops white text to 3.08:1).

### 4.3 Type

Six steps, no more. Body moves from 15 to 15 (unchanged) but the surrounding scale is tightened so that HomeScreen's eleven sizes collapse to six.

```js
export const type = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: "800", letterSpacing: -0.5 },
  title:   { fontSize: 20, lineHeight: 26, fontWeight: "700", letterSpacing: -0.2 },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: "700" },
  body:    { fontSize: 15, lineHeight: 22, fontWeight: "400" },
  label:   { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: "500" },
};
```

Rules:
- `display` appears once per screen, in the header.
- Prices, balances and slot counts use `title` or `heading` with `fontWeight: "800"` — numbers are the content on the money screens and should be the loudest thing after the page title.
- Uppercase eyebrows (`VOLTWAY`, `BOOKING LOCATION`, `FASTEST OPTION`) all use `caption` with `letterSpacing: 0.8` and `inkMuted`. Today they use sizes 10, 11 and 12 in three different colours.
- Minimum rendered size is 12. Nothing smaller ships.

### 4.4 Spacing, radii, elevation, motion

Adopt the 4pt scale that already exists in `theme.js` (it is the one correct idea in that file), and reduce radii to four values.

```js
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

export const elevation = {
  flat: {},                                                     // borders only
  raised: { shadowColor: "#0B2B22", shadowOpacity: 0.06,
            shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  overlay: { shadowColor: "#0B2B22", shadowOpacity: 0.16,
             shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 10 },
};

export const motion = { fast: 120, normal: 200, slow: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
```

Mapping from today: `radius.lg` (16) for cards and sheets, `radius.md` (12) for buttons and inputs, `radius.sm` (8) for badges, `radius.pill` for chips and avatars. That replaces the current 1/5/6/8/9/10/11/12/13/14/18/20/22 spread.

Elevation rule: a card is `flat` with a `border` when it sits on `canvas`; it is `raised` only when it floats over content (bottom sheet, dropdown, modal). The current app applies a shadow to static cards *and* dropdowns *and* modals with different opacities (0.06, 0.1, 0.12, 0.16, 0.2), which is why the layering never reads as depth.

### 4.5 Icons

Use `@expo/vector-icons` (already installed, no new dependency), Ionicons set, one family throughout. Replace every glyph from F5:

| Today | Replace with | Used at |
| --- | --- | --- |
| `U+26A1` bolt (emoji) | `flash` | logo mark, station avatar |
| `U+1F4CD` pushpin (emoji) | `navigate-outline` | map legend, route actions |
| `U+267B` recycling (emoji) | `sparkles-outline` or a green `ribbon-outline` | "best match" badge |
| `U+2713` check (glyph) | `checkmark-circle` | success confirmations |
| `U+2190` left arrow | `chevron-back` | back affordance |
| `U+2191` up arrow | `arrow-up` | back-to-top |
| `U+25B2` / `U+25BC` carets | `chevron-up` / `chevron-down` | every dropdown |
| hamburger (3 `View`s) | `menu` or `person-circle-outline` | header account button |

Sizing: 20px inline with `body` text, 24px for header controls, 28px for the logo mark. Colour comes from `color` tokens, so an icon in a disabled button is `inkDisabled` and one in a primary button is `onAction` — impossible with emoji.

### 4.6 Copy and voice

The current copy is mostly good and unusually honest (the data-provenance banner and the "not live navigation" disclaimer are genuinely well done — keep them). Three consistency fixes:

- **One word per concept.** The booking flow says "station" in Home, "charging station" in Booking, "charger" in the subtitle, and "booked station" in the route card. Standardise on **station** and **charging slot**.
- **One back label.** Today: "Back to main menu" (Wallet, Vehicles), "Back to login" (Register), "Back" (Payments), "left-arrow Back" (Booking). Standardise on a `chevron-back` icon plus the destination name: "Wallet", "Vehicles", "Sign in", "Home".
- **Buttons say what happens next.** "Reserve Slot" becomes "Reserve slot for {time}"; "Book now" becomes "Book {station name}"; "Pay KES 500" is already right. Action labels name the outcome, not the mechanism.

---

## 5. Layout system

### 5.1 Screen shell

One wrapper replaces the per-screen padding, `webScroll` hacks and missing safe-area handling:

```js
// components/layout/Screen.js
export function Screen({ children, scroll = true, background = color.canvas }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= 720;

  const frame = {
    paddingHorizontal: space.lg,              // 16, never 20/22/24
    paddingTop: insets.top,                   // replaces the missing safe area
    paddingBottom: insets.bottom + space.xxl,
    width: "100%",
    maxWidth: isWide ? 520 : undefined,       // the content column
    alignSelf: "center",
  };
  ...
}
```

This single component resolves F3 (`maxWidth`), F7's safe-area gap, and F9 (`100vh`) in one place. The `100vh` workaround for React Native Web moves into this file behind one comment, instead of being repeated in three screens with three different value sets.

### 5.2 Responsive rules

No breakpoints exist today; these are enough:

| Width | Behaviour |
| --- | --- |
| `< 720` | Single column, full-width cards inside a 16pt gutter. Map gets its own tab or the bottom-sheet layout in 6.1. |
| `720 – 1024` | Content column centres at 520. Cards keep the same structure. |
| `>= 1024` | Home becomes two columns: map on the left (60%), the station list as a panel on the right (40%, max 420). Booking and Wallet stay in the centred column — a form that wide is worse, not better. |

Implementation: `useWindowDimensions()` in `Screen` and a single `useIsWideLayout()` hook. No `Platform.OS` branching for layout — web-specific *scrolling* belongs in `Screen`, and nothing else needs it.

### 5.3 Headers

Two header patterns, both defined once:

- **`ScreenHeader`** (Home): `surfaceInverse` background, padding `space.lg` + safe-area top, `display` title in `inkInverse`, `caption` eyebrow in `inkInverseMuted`, and a 40pt circular `actionSubtle`-on-dark icon button on the right. Corner radius `radius.lg` at the bottom only. This replaces the fluorescent square hamburger.
- **`DetailHeader`** (Booking, Wallet, Vehicles, Payments): transparent on `canvas`, a `chevron-back` icon button plus the destination name in `label`/`inkMuted`, then the page `title` in `ink` below it. This replaces four different back treatments.

---
## 6. Component inventory

Fourteen components. Each one exists because at least two screens need it, and each one owns a role from the token file. Built in this order — later components depend on earlier ones.

| # | Component | Props | Replaces |
| --- | --- | --- | --- |
| 1 | `Screen` | `scroll, background, children` | per-screen padding, `webScroll`, safe-area gaps |
| 2 | `ScreenHeader` | `title, eyebrow, action` | HomeScreen header + hamburger |
| 3 | `DetailHeader` | `title, backLabel, onBack` | 4 different back treatments |
| 4 | `Button` | `label, variant(primary/secondary/ghost/danger), size, loading, disabled, icon` | 12 hand-rolled button styles; the existing unused `ui/Button.js` is close, keep it and re-point it at the new tokens |
| 5 | `IconButton` | `name, label, tone, onPress` | hamburger, refresh, back, chevron controls |
| 6 | `TextField` | `label, value, onChangeText, error, hint, icon, keyboardType` | inline inputs on Login, Register, Booking, Wallet, Payments; the unused `ui/TextField.js` already does most of this |
| 7 | `Card` | `padding, elevation, children` | ~15 ad-hoc card styles across 6 screens |
| 8 | `Badge` | `label, tone(success/warning/danger/info/neutral), icon` | availability, "confirmed", "pending" |
| 9 | `Chip` | `label, selected, onPress` | city chips, vehicle-type chips, payment-method chips |
| 10 | `Banner` | `tone, title, body, action` | provenance banner, offline notice, form error/success blocks |
| 11 | `ListItem` | `title, subtitle, meta, trailing, onPress` | station rows, vehicle rows, transaction rows |
| 12 | `StationCard` | `station, selected, onSelect` | HomeScreen selected card + BookingScreen summary + picker rows |
| 13 | `MoneyRow` | `label, amount, direction, date` | WalletScreen transaction row |
| 14 | `Sheet` | `detents, open, onClose, children` | the station picker, the location dialog, the post-payment prompt |

Two notes on reuse. `ListItem` and `StationCard` between them remove roughly 400 lines of near-duplicate JSX from `HomeScreen.js`, `BookingScreen.js` and `WalletScreen.js`. And `Banner` covers four visually unrelated blocks that are all "a coloured box with a title and a body" — including the excellent data-provenance content, which should not be rewritten, only re-housed.

---

## 7. Screen-by-screen redesign

### 7.1 Home — map first, one way to choose a station

The current order is the core problem. Proposed structure on a phone:

```
┌──────────────────────────────────────────────┐
│  [VOLTWAY]                        ( person ) │  surfaceInverse header
│  Charge with confidence.                     │  display / inkInverse
│  31 of 44 stations open          [i]         │  caption / inkInverseMuted
├──────────────────────────────────────────────┤
│                                              │
│                 MAP                          │  fills the space above the sheet
│        ( pins + optional route )             │
│                                              │
├──────────────────────────────────────────────┤
│            ────────                          │  drag handle
│  Nearest stations                 [filter]   │  heading + IconButton
│ ┌──────────────────────────────────────────┐ │
│ │ [flash] Green Charge Nairobi      3 bays │ │  StationCard (compact)
│ │         Mombasa Road · CCS · KES 180/kWh │ │
│ │                        [ Reserve ]       │ │
│ ├──────────────────────────────────────────┤ │
│ │ [flash] Westlands Hub             1 bay  │ │
│ │         Waiyaki Way · Type 2 · KES 210   │ │
│ └──────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

Changes, mapped to findings:

- **Map first.** The map is the hero; the list is a sheet over it with three detents (24% / 52% / 92%). On wide screens it becomes two columns instead (map 60%, list panel 40%).
- **One selector, not three.** The city search *is* the filter: typing filters the sheet list, and the city chips become the quick-filter row inside the sheet header. The separate "Select a charging station" dropdown is deleted, along with its caret, its `visibleStations` list and the duplicated station rows.
- **The primary action is always present.** Each `StationCard` carries its own "Reserve" button, so the CTA is never hidden behind a selection step (fixes the `selectedStationId && availableSlots > 0` gate).
- **Provenance moves behind an info affordance.** The banner content is required and good, but it does not deserve the top 90px of a phone screen on every launch. It becomes a one-line note in the header (`caption` + info icon) that expands to the full text, and it still renders in full the first time a user opens the app.
- **Connectivity notice becomes a `Banner`** pinned below the header, one component, two tones.
- **The fluorescent hamburger is replaced** by a `person-circle-outline` `IconButton`. Refunds, Vehicles and Log out move into a proper Account screen, because "Log out" currently sits one tap away under a button whose only affordance is three lines.
- **Booking state is visible.** Upcoming reservations currently appear at the very bottom of a long scroll. They become a `Badge` count on the header ("2 upcoming") that opens a bookings list.

### 7.2 Login and Register — one column, one primary action

```
┌──────────────────────────────────┐
│                                  │
│   [flash]  VoltWay               │  logo mark: actionSubtle tile, action icon
│                                  │
│   Welcome back                   │  display / ink
│   Sign in to reserve a slot.     │  body / inkMuted
│                                  │
│   ┌────────────────────────────┐ │
│   │ Email address              │ │  TextField (surfaceSunken well)
│   │ you@example.com            │ │
│   ├────────────────────────────┤ │
│   │ Password             [eye] │ │  icon toggle, not an underlined link
│   │ ••••••••••                 │ │
│   └────────────────────────────┘ │
│                                  │
│   [        Sign in        ]      │  Button primary, full width
│                                  │
│   New here?  Create an account   │  ghost button
└──────────────────────────────────┘
      max-width 420, centred
```

- The card wrapper goes away: fields sit directly on `canvas` in a 420pt column. A single card inside a page that is already a card was the reason the login screen felt boxy at 900px.
- The password toggle becomes an `eye-outline` / `eye-off-outline` `IconButton` inside the field, which is what the rest of the industry does; the underlined "Show" text link currently competes with the "Create an account" link for the same visual weight.
- Register reuses the same shell, adds a `Chip` row for vehicle type and a `ListItem` per vehicle, and keeps the "Add another vehicle" ghost button. Its current form is structurally fine — it only needs the palette, the shell and roles.
- Validation: keep the existing messages (they are clear) but move them into `TextField`'s `error` slot, which already reserves its line height, so the form stops jumping when an error appears.

### 7.3 Booking — a three-step flow instead of a nested scroll box

The current screen packs station search, station dropdown, station summary, time entry, vehicle selection and submit into one card with an inner scroll of `maxHeight: 420`. The fix is a step flow:

```
Step 1 of 3  ●●●
┌──────────────────────────────────┐
│ < Station                        │  DetailHeader
│                                  │
│ Choose a time                    │  heading
│ ┌────────┐ ┌────────┐ ┌────────┐ │
│ │ 14:30  │ │ 15:00  │ │ 15:30  │ │  Chip row (pill)
│ └────────┘ └────────┘ └────────┘ │
│ or type a time  [ 16:45 ]        │  TextField, HH:MM hint
│                                  │
│ Vehicle                          │
│ ┌──────────────────────────────┐ │
│ │ SUV · KAA 123A         check │ │  ListItem, selected
│ │ Saloon · KBB 456B            │ │
│ └──────────────────────────────┘ │
│                                  │
│ [  Continue to payment  ]        │  Button primary
└──────────────────────────────────┘
```

- **Steps: Station, Time and vehicle, Payment.** A one-line stepper at the top makes the flow legible and removes the need for a back-to-top button (which exists today only because the form was buried in an inner scroll).
- **Time becomes a chip row of real slots** generated from `availableSlots` (the data is already there in `generateSlotOptions`), with the free-text HH:MM field kept as a secondary option. That deletes the "That time has passed today, so the reservation is scheduled for tomorrow" surprise, which currently fires after the user has already committed to a typed value.
- **Station details stop being a bordered grey block.** It becomes a `StationCard` in the collapsed state at the top of step 2 — a summary the user can expand, not a wall of `Address: ... / Connector: ... / Bays: ... / Price: ...` label-value lines.
- The nested `ScrollView` inside a `ScrollView` is removed entirely. That is what causes the clipped "Choose your slot time (24 hour)" line visible today.

### 7.4 Payments — one status view, four states

```
   form            waiting           success          failed
┌───────────┐   ┌───────────┐   ┌───────────┐   ┌───────────┐
│ < Home    │   │ < Home    │   │ < Home    │   │ < Home    │
│           │   │           │   │           │   │           │
│ Pay KES   │   │  (spinner)│   │ [check]   │   │ [alert]   │
│ 500       │   │           │   │ Paid      │   │ Failed    │
│           │   │ Check your│   │           │   │           │
│ Method    │   │ phone     │   │ KES 500   │   │ Not enough│
│ ( ) M-Pesa│   │           │   │ QK73H2... │   │ funds     │
│ (o) Wallet│   │ Enter your│   │ 14:32     │   │           │
│           │   │ M-Pesa PIN│   │           │   │ [ Try      │
│ [   Pay   ]│  │           │   │ [  Done  ]│   │   again  ]│
└───────────┘   └───────────┘   └───────────┘   └───────────┘
```

- All four states become one `StatusScreen` layout: a 56pt status icon (`checkmark-circle` on `successBg`, `alert-circle` on `dangerBg`, a spinner on `surfaceSunken`), a `title`, one `body` line, a detail `Card`, then the primary action. Today they are four separate returns with different spacing, two of which are assembled on single 1,400-character lines.
- The waiting state stops printing `Status: pending` and a raw `CheckoutRequestID`. It shows "Check your phone" and the amount, with the request ID moved to a collapsed "Details" row for demo purposes.
- The success state shows the amount as the loudest element (`title`/800), because that is what the user came to confirm.
- The `Card` on the success screen gets a `Badge` for the method (M-Pesa / Wallet) rather than a sentence.

### 7.5 Wallet — balance first, one action at a time

```
┌──────────────────────────────────┐
│ < Home                           │
│                                  │
│ ┌──────────────────────────────┐ │
│ │ AVAILABLE BALANCE            │ │  surfaceInverse card
│ │ KES 1,250.00                 │ │  display / inkInverse
│ │   Top up        Withdraw     │ │  two tone buttons
│ └──────────────────────────────┘ │
│                                  │
│ [ All ] [ Top-ups ] [ Refunds ]  │  Chip row = filter
│                                  │
│ M-Pesa top-up        +KES 500.00 │  MoneyRow (credit, success)
│ 28 Sep, 14:32                    │
│ Booking refund       +KES 180.00 │
│ 27 Sep, 09:10                    │
│ Booking payment      -KES 180.00 │
│ 27 Sep, 09:04                    │
└──────────────────────────────────┘
```

- The **balance stays pinned** as `surfaceInverse`; the transaction list scrolls under it. Today it scrolls away, and on a wallet screen the balance is the whole point.
- The two full forms (four inputs, two primary buttons, two error slots) collapse into **two actions on the balance card** that open a `Sheet` containing one form at a time. A user never sees "Top up" and "Withdraw" fields simultaneously, which removes the second primary action from the screen.
- The refund explainer paragraph moves behind an info icon on the Refunds chip.
- Transactions become `MoneyRow` with a signed amount coloured by direction (`success` for credit, `ink` for debit — note: not `danger` for a normal spend, which currently makes every payment look like an error).

### 7.6 Vehicles — list plus one add action

Rename to **My vehicles**. Same `Screen`/`DetailHeader` shell. Registered vehicles become `ListItem`s with a `Chip` sub-label for type; "Add a vehicle" opens a `Sheet` with the type `Chip` row and a `TextField`, so the list is never pushed down by an always-open form. The current screen shows the type chips twice (once per existing vehicle, once in the add form) at full width, which makes three vehicles and one form read as five competing blocks.

### 7.7 Bookings and refunds

Currently there is no bookings screen: upcoming reservations are a section at the bottom of Home with a "Change booking and refund to wallet" button. That label describes an implementation, not an outcome. Proposed: a **Bookings** screen reached from the header badge, listing each reservation as a `Card` with the station, the date-time and two actions — **Get directions** (primary) and **Cancel and refund** (secondary, destructive styling, confirmation `Sheet` explaining the refund to wallet before it happens).

---

## 8. Accessibility specification

Concrete, checkable requirements for the rebuild:

1. **Every interactive element gets `accessibilityRole="button"`** (or `"link"` for navigational text). That is 48 controls today, 11 fixed.
2. **Every icon-only control gets `accessibilityLabel`.** `IconButton` requires `label` as a prop so it cannot be omitted.
3. **Selection state is exposed**, not just coloured: `accessibilityState={{ selected }}` on chips, `{ checked }` on the payment method, `{ expanded }` on the station sheet.
4. **`accessibilityState={{ busy: true }}`** on any button in a loading state, so a screen-reader user is told the action is in progress rather than hearing silence.
5. **Errors are announced and associated**: `accessibilityInvalid` on the field, `accessibilityLiveRegion="polite"` on the error container. `TextField.js` already half-does this — finish it.
6. **Touch targets at least 44×44.** Today the city chips are `paddingVertical: 8` with 12px text (~30pt tall) and the `PasswordVisibilityToggle` relies on `hitSlop={8}` to reach 44pt. Chips become 36pt with a 4pt gap and `hitSlop`, or 44pt where they are the only control.
7. **Text scales.** No fixed `height` on any text container; every card grows with `fontScale`. Radii and spacing can stay fixed, but line heights come from `type` tokens, which are multipliers of font size.
8. **Colour is never the only signal.** Availability is not just green versus amber — it is a `Badge` with a label ("3 bays" / "Full"). Selected chips carry a check icon as well as a fill.
9. **Safe area respected** via `Screen` on every route.
10. **Focus visible on web**: `IconButton` and `Button` keep a 2px `actionPressed` ring on `:focus-visible`. The unused `ui/Button.js` already implemented this correctly — preserve it in the rewrite.

---

## 9. Migration plan

Five phases. Each phase leaves the app working and shippable, so this can be done alongside coursework without a long broken branch.

**Phase 0 — remove the dead code (30 minutes).**
Delete `frontend/src/theme/index.js` (unreachable) and the unused `frontend/src/components/ui/Button.js` and `ui/TextField.js`, *or* keep them and move them to the new tokens in Phase 1. Do not leave two theme files. Delete the duplicate `handoffCard` key in `HomeScreen.js`.

**Phase 1 — tokens and primitives (1 day).**
Create `frontend/src/theme/tokens.js` (colour, type, space, radius, elevation, motion) plus `theme/index.js` re-exporting it as `{ color, type, space, radius, elevation, motion }`. Build `Screen`, `ScreenHeader`, `DetailHeader`, `Button`, `IconButton`, `TextField`, `Card`, `Badge`, `Chip`, `Banner`, `ListItem` against the tokens. Nothing consumes them yet, so there is no risk.

**Phase 2 — auth and detail screens (1–2 days).**
Convert `LoginScreen`, `RegisterScreen`, `VehiclesScreen`, `WalletScreen` to the shell and primitives. These are the simplest screens and they exercise every primitive. Delete their inline `StyleSheet`s (four files, 6 different radii and 12 hexes each).

**Phase 3 — money flow (1–2 days).**
Rebuild `PaymentsScreen` as the four-state `StatusScreen` and `BookingScreen` as the stepper. Split the 1,400-character JSX lines. Remove both nested `ScrollView`s.

**Phase 4 — Home, the large one (2–3 days).**
Split `HomeScreen.js` (663 lines, 60 hexes, 11 font sizes) into: `HomeScreen` (composition only), `useStationData` (fetch + offline cache, unchanged logic), `StationSheet`, `StationList`, `ProvenanceNote`, `UpcomingBookingsBadge`, and a new `BookingsScreen`. This is where the map-first layout lands.

**Phase 5 — cleanup and verification (1 day).**
Re-run the audit in section 1: distinct hexes should be 0 outside `tokens.js`, one `maxWidth` source, one `100vh` source, 48/48 roles, zero non-icon glyphs. Re-check contrast with the same script. Walk every screen at 390px and at 1280px.

Estimated total: 6–9 focused days.

---

## 10. Delete list

| Path | Reason |
| --- | --- |
| `frontend/src/theme/index.js` | Unreachable duplicate theme with a conflicting palette |
| `frontend/src/components/ui/Button.js`, `ui/TextField.js` | Imported by nothing; superseded by the Phase 1 primitives |
| `HomeScreen.js` duplicate `handoffCard` key | Duplicate object literal key |
| 3 x per-screen `webScroll` styles | Replaced by one rule in `Screen` |
| `#1cb81c`, `#35d235`, `#168f16` | Fluorescent green off the ramp; 2.65:1 with white |
| The city chip row *or* the city search input | Same data, two controls |
| The separate "Select a charging station" dropdown | Third control for the same data |
| `BookingScreen` inner `ScrollView` (`maxHeight: 420`) | Clips content; causes the nested-scroll defect |
| `scrollButton` / "Back to top" | Only existed because of the above |

---

## 11. Acceptance checklist

The redesign is done when all of these are true:

- [ ] Zero hex colour literals outside `theme/tokens.js`.
- [ ] Every screen renders inside `Screen`; safe area top and bottom are non-zero on a notched device.
- [ ] At 1280px wide, no text line exceeds ~520pt and nothing is clipped.
- [ ] Zero emoji or non-icon glyph characters anywhere in the UI; every mark is a tintable Ionicons glyph.
- [ ] 48/48 interactive elements have a role; every icon-only control has a label.
- [ ] All text contrast is at least 4.5:1, including the pressed state of every button.
- [ ] Home shows the map without scrolling on a 390×844 device.
- [ ] The booking flow has a visible step indicator and no nested scroll containers.
- [ ] Payments shows four distinct states from one layout.
- [ ] Wallet keeps the balance visible while the history scrolls.
- [ ] No screen branches on `Platform.OS` except `Screen` (for web scrolling).
- [ ] A screen-reader pass can complete: sign in, pick a station, reserve a slot, pay, and find the receipt.

---

## 12. Summary of the recommendation

The app does not need a new identity; it needs the identity it already wrote down to be used. The single highest-leverage change is **deleting the two unused theme files and re-introducing one token module that every screen imports** — that alone removes the 139-colour problem, and it is why the token file should land before any pixel of the redesign. After that, three structural changes carry most of the remaining improvement: **Home becomes map-first with one station selector**, **Booking becomes a stepper instead of a nested scroll box**, and **the money screens become status views instead of stacked forms**. The rest — icons, contrast, roles, safe area — is mechanical once the tokens exist.
