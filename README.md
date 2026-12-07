# 100MS Scientific Calculator

[![Download Android app](android/download.svg)](https://github.com/Chitra9xh/Calc-test/releases/latest/download/100MS.apk) [![Open website](android/website.svg)](https://chitra9xh.github.io/Calc-test/)

Android 8.0+ with an updated Android System WebView. Download the APK, open it, and follow Android's installation prompt. The calculator works offline from its first launch. New APK releases must use the same signing key and a higher version code so they can update the installed app.

The Android app fits the 100MS display and keys together in portrait when touch targets remain usable; short or landscape windows retain scrolling. Workspace keeps its normal layout.

Calculator state is saved locally and restored when the app reopens. Android WebView writes storage asynchronously, so a crash or immediate force-stop can lose the most recent changes.

[Deployment status](https://github.com/Chitra9xh/Calc-test/actions)

An independent scientific calculator inspired by the fx-100MS, with a physical-style 100MS view, an editable workspace, keyboard support, responsive light/dark layouts, and calculations performed entirely in your browser. This is not an official Casio product. Battery, case, dimensions, and warranty specifications do not apply to the website.

## Software checklist

| Area | Implemented capabilities |
| --- | --- |
| Scientific | Arithmetic, reciprocals, powers/roots, factorials, absolute value, trig/inverse trig, hyperbolic/inverse hyperbolic functions, logs to any valid base, exponentials, π/e, nPr/nCr, random values, bounded summation, contextual percentages, fractions, Rnd, DMS, and coordinate conversion. |
| Complex | Rectangular and polar input/output; arithmetic, principal powers/roots/logs, conjugate, magnitude, argument, and component display. |
| CALC / SOLVE | Repeated variable substitution, assignments and colon statements; a numerical equation solver with a selectable unknown and initial guess. |
| Statistics | Frequency records and editing; complete SD summaries; six regression models, paired summaries, forward/inverse predictions, and normal-distribution t/P/Q/R. |
| Equations | Quadratic/cubic roots, including complex roots; two/three-variable simultaneous systems; real/imaginary root display. |
| BASE-N | Signed DEC/BIN/OCT/HEX conversion, mixed-base arithmetic, and/or/xor/xnor/Not/Neg, fractional truncation, and replay. |
| Calculus | Numerical derivatives and definite integrals, automatic or explicit step/partition parameters, in the panel or inside expressions. |
| Display | DEG/RAD/GRAD and inline units; Auto/FIX/SCI/Norm 1/Norm 2; engineering shifts and nine SI prefixes; mixed/improper fractions, regional decimals, grouping, and contrast. |
| Memory / workflow | A–F/M/X/Y registers, Ans, M+/M−/MR/MC, CALC, history/replay copy, insert/overwrite editing, CLR choices, OFF/ON, and optional Classic limits. |

Matrices, vectors/dot products, scientific-constant and metric-conversion catalogs, graphing, and programmable control flow are outside this project's scope.

## 100MS view

The header's **100MS view / Workspace view** button switches interfaces. Phones open in 100MS view on first load (screen widths up to 640px); an explicit choice is remembered on this browser. The read-only, two-line LCD accepts input through the physical-layout keys and supported keyboard shortcuts. Replay arrows move the cursor or browse history; DEL edits, SHIFT → DEL switches insert/overwrite, and AC clears the entry. SHIFT and ALPHA apply to the next key.

| Keys / mode | Workflow |
| --- | --- |
| MODE | Press repeatedly for COMP/CMPLX; SD/REG/BASE; EQN; Deg/Rad/Gra; Fix/Sci/Norm; display/contrast. Select the displayed number; Replay Left/Right changes menu pages. |
| SHIFT → MODE (CLR) | Select Mcl (Scl in statistics), Mode, or All; press `=` to confirm or AC to cancel. |
| ALPHA → key | `(−)`→A, `°′″`→B, `hyp`→C, `sin`→D, `cos`→E, `tan`→F, `)`→X, `,`→Y, `M+`→M. ALPHA → CALC inserts an equation's `=`. |
| SHIFT → `=` in COMP | Evaluate a physical percentage immediately: `1500 × 12 SHIFT =` gives `180`; `660 ÷ 880 SHIFT =` gives `75`. After `2500 × 15 SHIFT =`, press `+` for `2875` or `−` for `2125`. |
| nCr / nPr | Enter `n`, then SHIFT → `÷` for nCr or SHIFT → `×` for nPr, then `r`, then `=`. For example, `5 SHIFT ÷ 2 =` gives `10`; `5 SHIFT × 2 =` gives `20`. After a result, these keys use Ans as `n`. |
| CALC | Enter a formula, press CALC, and enter each prompted value followed by `=`. Press CALC again to substitute another set of values. |
| SHIFT → CALC (SOLVE) | Enter an equation or expression equal to zero. The first SHIFT → CALC opens variable prompts; enter known values and use `=` or Replay to advance. At the desired unknown's prompt, enter an initial guess and press SHIFT → CALC **again** to solve for that selected variable. |
| SD / REG | MODE twice, then `1` for SD or `2` for REG. Enter an observation (or `x,y` pair), then M+ (DT) to save it; SHIFT → comma enters a frequency separator. SHIFT → `1` opens S-SUM, SHIFT → `2` opens S-VAR and regression results, and SHIFT → `3` opens DISTR in SD. Select a statistic, then `=` to evaluate it. |
| EQN | MODE three times, then `1`. Choose `2`/`3` unknowns, or Replay Right to Degree and choose `2`/`3` for a polynomial. Enter each coefficient followed by `=`; further `=` presses cycle the solutions. |
| CMPLX | MODE, then `2`. ENG enters `i`; SHIFT → `=` alternates real/imaginary components, or radius/angle when polar display is selected. |

This is a functional browser recreation of the face and key menus using the existing calculation engine, not a ROM emulator or a digital twin of the hardware. Firmware-level numerical bit patterns and undocumented register overwrites are not reproduced; the numerical limits below still apply. The workspace retains the full forms, data editor, and history controls described in the following sections.

## Enter calculations in Workspace view

The expressions below use Workspace view. Type an expression, then press **Enter** or **=**. Functions use parentheses and comma-separated arguments in Dot mode. In Comma mode, use a decimal comma and semicolons between arguments: `1,5+2,25` and `log(8;2)`. Statistical datasets always use dot decimals and semicolon frequencies, regardless of display locale.

For the **nCr/nPr keypad keys**, enter `n`, press SHIFT then `x!` (nCr) or `1/x` (nPr), enter `r`, and press `=`. They also continue from the previous result. Typed expressions accept either `5 nCr 2` / `5 nPr 2` or `nCr(5,2)` / `nPr(5,2)`. Both operands must be nonnegative integers with `r ≤ n`.

| Expression or action | Result / behavior |
| --- | --- |
| `sin(30)` in DEG; `sin(pi/6)` in RAD | `0.5` |
| `log(8,2)`; `root(-32,5)`; `nCr(5,2)` | `3`; `-2`; `10` |
| `2 1/3+1/6`, then S⇔D | `5/2`, or `2 1/2` with Mixed fraction display |
| `200*10%`; `200+10%`; `200-10%` | `20`; `220`; `180` |
| `percent(20,80)` | `25` — ratio expressed as a percentage |
| `rnd(1/3)*3` with FIX 2 | `0.99`; Rnd rounds the value using the selected precision |
| `sum(x^2,1,3)` | `14`; X is local to the summand |
| `dms(30,15,0)` in DEG; `30°15′0″` | `30.25`; use **DMS ⇔ decimal** to change the result display |
| `sin(30°)`; `sin((pi/6)r)` | `0.5` in any selected angle unit |
| `sin(100g)` | `1` in any selected angle unit |
| `Pol(3,4)` in DEG | Returns `5`; stores radius in E and angle ≈ `53.1301023542` in F |
| `Rec(5,0)` in DEG | Returns `5`; stores rectangular coordinates E = `5`, F = `0` |
| `(2+6i)/(2i)` in Complex | `3 − i` |
| `sqrt(2)∠45` or `polar(sqrt(2),45)` in Complex/DEG | `1 + i` |
| `A=2:A*3` | Press equals twice to see `2`, then `6` |

Use **More functions** for scientific, coordinate, DMS, summation, calculus, angle-suffix, and statement controls. The **Equation =** insertion button enters a literal equals sign for SOLVE; the keyboard's `=` remains a calculation shortcut. `pi`/`π` is pi and lowercase `e` is Euler's constant. Uppercase `E` is a register: write `2*E` explicitly, because `2E3` means scientific notation, `2000`.

Powers associate right to left (`2^3^2 = 512`) and precede unary minus (`-2^2 = -4`). Implied multiplication binds more tightly than explicit multiplication/division (`6/2(1+2) = 1`). Use parentheses for other grouping. Functions that need real arguments reject complex values; complex square roots, logarithms, and noninteger powers use principal values.

### Display and keyboard

Open **Display, memory & reset settings** for FIX 0–9 places, SCI 1–10 significant digits, fraction/complex formats, regional formatting, digit grouping, contrast, and engineering symbols. Auto normally displays up to 12 significant digits. Norm 1 and Norm 2 use 10 significant digits, switch to exponent notation at magnitude ≥ 10¹⁰, and use lower thresholds of 10⁻² and 10⁻⁹ respectively.

**ENG / ← ENG** shift the exponent in steps of three. SI mode supports `f`, `p`, `n`, `μ`, `m`, `k`, `M`, `G`, and `T`, using numeric exponents outside that range. With SI mode enabled, `2M` means two million; write `2*M` to multiply memory M. **Re ⇔ Im** switches the displayed components without changing the selected rectangular/polar format; in polar display the components are magnitude and angle. Equation roots have their own component toggle.

| Control | Behavior |
| --- | --- |
| Enter / `=` | Calculate, or advance to the next colon statement. BASE advances with its submit button. |
| Escape / AC | Clear the current expression/result, retaining memories and history. |
| Backspace / DEL; Left / Right | Edit at the cursor. **INS / OVR** selects insertion or overwrite. |
| Up / Down in the expression | Recall previous/later history entries. |
| SHIFT | Activate the alternate function printed above a key. |
| Tab / Shift+Tab; arrows on mode tabs | Navigate controls; Home/End select the first/last mode tab. |

After a result, a number starts a new expression and an operator continues from Ans. Move the cursor to edit the previous expression instead.

## CALC, SOLVE, and memories

**Variable memories** exposes all nine registers: A, B, C, D, E, F, M, X, Y. Save an entered value, **STO answer**, or **RCL into expression**. The X register and the `x` field refer to the same value. M+/M− add/subtract the current result; MR recalls M and MC clears it. Ans keeps the full numeric answer rather than its rounded display.

For **CALC**, enter a formula such as `A*X+B`, click CALC, fill the prompted variables, and submit. Keep the dialog open to change values and repeat. Assignments such as `A=2` update registers; colon-separated formulas execute in order. A new operation, mode change, or OFF clears the temporary CALC workflow.

For **SOLVE**, enter `X^2=2` using the Equation = button (or paste it), click SOLVE, choose X and an initial guess of `1`, then submit. The result is approximately `1.41421356237`, with a residual and iteration count. An expression without `=` is treated as equal to zero. SOLVE finds one real root near the guess, not every root; a different guess may find another root or fail. It excludes calculus, Pol/Rec, and colon statements. Classic Complex mode restricts user inputs to A/B/C/M; coordinate conversions explicitly overwrite E/F. Entering regression or changing its model clears A–F/X/Y.

**CLR Scl** clears statistical data; **CLR Mode** resets setup; **CLR All** clears the workspace and memories. **OFF/ON** retains numeric memories, Ans, and settings. Automatic OFF follows six minutes without a key press or pointer click.

## Statistics, equations, BASE-N, and calculus

### SD / REG

Separate records with commas, spaces, or newlines. `5;3,9` means three observations of 5 and one of 9: n = 4, mean = 6. Frequencies must be positive whole numbers; the expanded dataset is capped at **5,000 observations**. For regression, enter matching X/Y records with the same frequency for each pair. The record editor supports viewing, previous/next, update, add, and delete; invalid edits leave data intact.

SD reports n, Σx, Σx², mean, population/sample deviation, median, minimum, and maximum. REG reports paired sums, both means/deviations, coefficients, predictions, and correlation/R² for non-quadratic models; quadratic adds C, Σx³, Σx²y, and Σx⁴. Summaries describe original observations; correlations for transformed models describe their linearized fit.

| Model | Formula | Input requirements |
| --- | --- | --- |
| Linear | y = A + Bx | Two or more pairs with differing X |
| Logarithmic | y = A + B ln(x) | X > 0 |
| Exponential | y = A exp(Bx) | Y > 0 |
| Power | y = A xᴮ | X > 0 and Y > 0 |
| Inverse | y = A + B/x | X ≠ 0 |
| Quadratic | y = A + Bx + Cx² | At least three distinct X values |

Choose **Predict ŷ from x** or **Predict x̂ from y**; quadratic inverse prediction can return two real roots. Sample deviation is undefined for one observation, correlation for constant Y is undefined, and degenerate fits show an error.

**Normal distribution** accepts t directly or standardizes an observation using the SD data: t = (x − mean)/population deviation. P is the left-tail probability, Q the signed area from zero to t, and R the right tail; P + R = 1. Q is negative for negative t. Zero population deviation prevents standardization. For example, P(−0.28) ≈ `0.389738752444`.

### EQN and BASE

EQN accepts real coefficients (including expressions such as `sqrt(2)`) for quadratic/cubic equations and two/three-unknown linear systems. Polynomial roots may be complex. Zero leading coefficients reduce the degree; singular or unresolved systems show an explanation.

BASE supports arithmetic and `and`, `or`, `xor`, `xnor`, `Not`, `Neg`. Prefix a number with `d`, `h`, `b`, or `o` to mix bases: in DEC, `hF and b1010` gives `10`. Use lowercase `d`/`b` for prefixes; uppercase D/B remain hexadecimal digits. Fractional input and division truncate toward zero. Invalid digits, division by zero, and arithmetic overflow are errors.

| Base | Signed width | Decimal range |
| --- | --- | --- |
| BIN | 10 bits | −512 to 511 |
| OCT | 30 bits | −536,870,912 to 536,870,911 |
| DEC / HEX | 32 bits | −2,147,483,648 to 2,147,483,647 |

Negative BIN/OCT/HEX outputs use two's complement: DEC `-1` produces BIN `1111111111` and HEX `FFFFFFFF`. A valid result can show **Overflow** in a narrower output. The selected input/output base must contain the final value. Angle/display settings are locked while BASE is active.

### Numerical calculus

Use the Calculus panel or `diff(x^2,3)` / `integral(x^2,0,3)`, giving approximately `6` / `9`. An optional positive derivative step gives a central difference: `diff(x^3,2,0.5) = 12.25`. Integration's optional integer n from 1–9 uses composite Simpson integration with 2ⁿ partitions: `integral(x^2,0,3,5) = 9`. Omitting parameters selects automatic refinement. `d/dx(...)` and `∫(...)` are accepted aliases.

Functions must be finite, real, and sufficiently smooth near the point or across finite bounds. The current angle unit applies; choose RAD for ordinary radian-based trig derivatives. Singularities, discontinuities, rapid oscillations, cancellation, and poor conditioning can reduce accuracy or prevent convergence. Results are numerical approximations, not symbolic solutions or proofs.

## Precision, limits, and saved data

- Ordinary calculations and numeric memories use IEEE-754 double precision. S⇔D can display exact rational results for supported literal arithmetic, bounded to 4,096 numerator/denominator digits. Expressions involving numeric memories or unsupported exact operations fall back to a rational approximation with denominator ≤ 1,000,000 when one is available; this is not a symbolic algebra system.
- The expression field allows 1,000 characters; the shared parser additionally bounds input to 4,096 characters, 768 tokens, and 96 nesting levels. Factorials accept integers 0–170; combinatoric work is bounded. DMS display supports magnitudes below ten million degrees.
- Nested summations share **10,000 iterations**. Formula/calculus evaluation shares a **50,000-work-unit budget** and allows eight nested calculus levels; automatic integration also limits sampling/subdivision. SOLVE allows 80 Newton iterations with bounded damping trials.
- **Classic limits** enables a 79-step website key model, a warning at 73, a compact formula viewport, and a 10-significant-digit normal display. Its replay buffer budgets approximately 150 modeled steps, including per-entry overhead. These counts model website tokens, not undocumented firmware bytes; FIX/SCI retain their explicit settings.
- History keeps up to **50 COMP, CMPLX, and BASE entries** outside Classic limits. Recall restores saved inputs/settings; SOLVE entries reopen SOLVE. Replay Copy joins the selected and newer same-mode entries with colons, using the recalled context. Other tool panels do not add history.

`localStorage` retains the chosen view, history, memories, Ans, settings, and the current expression/result on this browser. Data is not synchronized between devices. No calculation backend, account requirement, or analytics is added by this project. When storage is blocked, calculations remain available for the session. Use history's bin/Export controls or CLR All to manage saved data.

## Install the web app

Open [100MS](https://chitra9xh.github.io/Calc-test/) online and choose **Install app** in the header. The help panel shows **Offline ready** once the app files have finished saving. You can then reopen the calculator and use both views without a connection; calculation history, memories, and preferences keep using the existing local storage.

- **Android / desktop Chrome or Edge:** use **Install 100MS** when offered, or the browser's Install app menu.
- **iPhone / iPad:** in Safari choose **Share → Add to Home Screen**, enable **Open as Web App** if shown, then **Add**.
- **Mac Safari:** choose **File → Add to Dock**. Other browsers may offer a shortcut instead of a standalone app; the website remains available.

Installation is controlled by the browser. The site does not claim installation succeeded until the browser reports it. The built app caches only its own files under its project scope. Once verified, a complete update activates even while older calculator tabs are open. An **↻ Update** control appears in the header so you can reload when convenient, without interrupting an unfinished calculation; your saved draft and memories remain available. An incomplete download or asset integrity mismatch leaves the previous offline release usable. Clearing browser/site data removes offline files and saved calculator data; storage is local to that browser or installed app, not synchronized across devices.

The source development server stays network-only so edits remain visible. Offline behavior is tested against the built site and published HTTPS release. Installation guidance follows [MDN's PWA guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) and [Apple's web-app instructions](https://support.apple.com/guide/iphone/iphea86e5236/ios).

## Run, test, and build

Use **Node.js 22+** and npm. The application, local server, numerical tests, and build have no third-party runtime dependencies.

```sh
git clone https://github.com/Chitra9xh/Calc-test.git
cd Calc-test
npm start
```

Open **http://localhost:4173**. `npm run dev` is equivalent; `PORT` selects another port. The server binds to loopback. Use HTTP rather than `file:` so browser modules load correctly.

```sh
npm test
npm run build
```

The current suite has **43 numerical/parser groups, one offline-build regression, and 19 browser check groups**, plus built/live hosting checks covering app installability metadata, offline launch/reload, saved memory, and safe service-worker updates. Browser checks use the pinned Playwright test dependency:

```sh
npm ci
npx playwright install chromium
npm run test:browser
npm run build
npm run test:hosting
TEST_SITE_URL=https://chitra9xh.github.io/Calc-test/ npm run test:live
```

On Linux, use `npx playwright install --with-deps chromium` if system libraries are missing. To use an existing compatible browser, run `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/absolute/path/to/chromium npm run test:browser`. The browser runner manages its server on port 4175 and writes screenshots to `test-results/`. Hosting checks serve `dist/` under `/Calc-test/`, or verify the specified published HTTPS URL.

The build copies the interface, manifest, icons, and `src/` into **`dist/`**, suitable for any static host without Node or production npm packages. Relative asset URLs support subdirectory hosting. The build generates `sw.js` from the same content hashes recorded in `deployment.json`; the worker uses them to verify its offline files, and live checks verify the deployed commit and asset hashes.

## GitHub Pages deployment

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) validates pushes to `main`/`feat/**` and PRs targeting `main`: `npm ci`, numerical tests, build, Chromium interactions, and production-path checks. Only validated `main` builds publish to the `github-pages` environment, followed by live HTTPS/browser verification. Branch/PR runs do not publish. Validation and live screenshots are retained for seven days.

Validation has read-only repository access. Deployment additionally uses `pages: write` and `id-token: write` with the built-in GitHub token; it needs no separate password or personal token. Deployments are serialized and are not canceled by newer pushes. The workflow does not merge PRs. To redeploy, run **Actions → Calculator checks and deployment → Run workflow** on `main`; roll back through a revert PR and the same deployment process.

For a fork or new repository, an administrator first selects **Settings → Pages → Build and deployment → Source → GitHub Actions**, then runs the workflow on `main`. The workflow configures an existing Pages site and does not enable a new site automatically. If configuration fails, check that setting, Pages access, and environment protection rules. See GitHub's [publishing-source setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [custom workflow requirements](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Android APK build

The Android app bundles the same production website and calculation engine. It works offline from its first launch, uses the physical calculator by default on phones, and retains memories/history in the app's local storage. It requires Android 8.0 or later. The app requests no Android permissions and loads only its bundled files; browser-only downloads such as history export remain available on the website.

The wrapper is one Java Activity using the platform WebView, with no JavaScript-to-native bridge or Android runtime dependencies. A fixed local HTTPS origin supports JavaScript modules while file/content access, remote resources, and mixed content are blocked. The SDK build script checks the release's permissions/debug flag and every bundled asset against `deployment.json`.

Install JDK 17, Android command-line tools, platform `android-36`, and build-tools `36.0.0`; point `ANDROID_HOME` at that SDK. Then run:

```sh
npm ci
npm run build
node scripts/build-android.mjs
```

The aligned **unsigned** APK and `apksigner.jar` are written to `test-results/android/release/`. A release must be signed with the retained private release key before installation or publication:

```sh
java -jar test-results/android/release/apksigner.jar sign --ks /private/100ms-release.jks --ks-pass file:/private/keystore-password --out 100MS.apk test-results/android/release/100MS-unsigned.apk
java -jar test-results/android/release/apksigner.jar verify --verbose --print-certs 100MS.apk
```

Keep the release keystore and its password outside this repository and backed up privately. Future updates must retain the signing identity. The build does not generate or publish a release key. `node scripts/build-android.mjs --debug` produces a separate test APK with a disposable test-only key; it is never the downloadable release.

To publish, sign the unsigned artifact from a successful **main** Android check, then stage only `release/100MS.apk` and `release/release.json` on a `release/android-VERSION` branch. The JSON records `version`, the 40-character `source_commit`, integer `build_run_id`, and the signed APK's `sha256`. The publishing workflow verifies the retained public certificate, compares the signed payload with that CI artifact, requires successful website checks for the same source, and publishes `100MS.apk` plus its checksum to a GitHub Release. Staging binaries stay off `main`; the signing key never goes into GitHub. A repeat publication must match the existing download.

[`Android APK checks`](.github/workflows/android.yml) builds both variants on a pinned Ubuntu/SDK toolchain, then runs `node tests/android.mjs` against a real Android emulator through the existing Playwright dependency. The check covers bundled offline startup, physical nCr/nPr, memory after a process restart, both views, and blocked external/unbundled resources. CI retains the unsigned release and signing tool for 14 days and screenshots for seven days. The SDK-only build deliberately covers one Activity and bundled assets; move to the Android Gradle plugin if native modules or dependencies grow.

## Code and reference

| Path | Responsibility |
| --- | --- |
| `index.html`, `styles.css`, `favicon.svg` | Interface, responsive styling, and original project mark |
| `src/app.js` | Controls, state, forms, memory, history, and persistence |
| `src/hardware.js` | Physical-layout key actions, LCD rendering, and numbered menus using the shared engine |
| `src/install.js`, `manifest.webmanifest`, `sw.js`, `icons/` | Native browser installation, scoped offline caching, and app identity |
| `src/engine.js` | Bounded scientific/complex/rational parser and formatting; no `eval` |
| `src/advanced.js` | Statistics, BASE, equations, calculus, statements, and SOLVE |
| `tests/`, `scripts/` | Numerical/browser/hosting checks, local server, and static build |

The [official Casio calculator manual](https://support.casio.com/global/en/calc/manual/fx-100MS_570MS_991MS_en/) supplies reference formulas and worked examples. This README describes this website's behavior; consult the manual for the physical calculator.
