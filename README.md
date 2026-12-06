# 100MS Scientific Calculator

A scientific calculator website with an original interface inspired by the familiar fx-100MS workflow. It combines an editable scientific keypad, complex arithmetic, statistics, equations, number-base conversion, and numerical calculus in a responsive light or dark workspace.

This is an independent project, not an official Casio product or an exact emulator of its hardware, firmware, key sequences, or numerical behavior.

## Website

Configured GitHub Pages endpoint: **[https://chitra9xh.github.io/Calc-test/](https://chitra9xh.github.io/Calc-test/)**.

The deployment workflow publishes the validated website after changes reach `main`. Its **Deploy GitHub Pages** step reports the published URL, and **Verify the public website** checks that URL and the calculator in a real browser. Check the latest [workflow run](https://github.com/Chitra9xh/Calc-test/actions) for publication status. Visitors need only a browser; no installation or local server is required.

## Run locally

Use **Node.js 22 or newer** and npm.

```sh
git clone https://github.com/Chitra9xh/Calc-test.git
cd Calc-test
npm start
```

Open **http://localhost:4173**. The development server binds to the loopback interface. `npm run dev` starts the same server; set `PORT` to use another port.

The application, local server, numerical tests, and static build have no third-party runtime dependencies. Install npm dependencies only for the optional Playwright browser checks below. Serve the project over HTTP: a `file:` URL does not reliably load JavaScript modules.

## What is included

| Workspace | Features |
| --- | --- |
| **Scientific** | Arithmetic, parentheses, powers, square/cube/nth roots, logarithms, exponentials, trigonometric and inverse functions, hyperbolic functions, factorials, combinations, permutations, percentages, and constants. |
| **Complex** | Rectangular arithmetic with `i`; powers, square roots, logarithms, exponentials, magnitude, argument, conjugation, real/imaginary components, and polar input. |
| **Statistics** | Count, sum, sum of squares, mean, median, minimum/maximum, population and sample standard deviations, and linear regression with intercept, slope, correlation, and R². |
| **Equations** | Quadratic and cubic roots, including complex roots, and simultaneous linear systems with two or three unknowns. Zero leading coefficients reduce polynomial degree. |
| **Base-N** | Exact signed integer conversion between binary, octal, decimal, and hexadecimal using `BigInt`. |
| **Calculus** | Approximate real derivatives at a point and definite integrals over finite intervals. |

The workspace provides DEG/RAD/GRAD angle modes, automatic/scientific/engineering display, decimal-to-fraction display, answer recall, independent memory, a configurable `x`, alternate functions with SHIFT, copy-result support, a quick guide, and keyboard controls.

### Scientific examples

Enter an expression and press **Enter** or **=**. Functions need parentheses; two-argument functions use a comma.

| Expression | Setting | Result |
| --- | --- | --- |
| `2 + 3 * 4` | Any angle mode | `14` |
| `sin(30)` | DEG | `0.5` |
| `sin(pi/6)` | RAD | `0.5` |
| `sin(100)` | GRAD | `1` |
| `asin(0.5)` | DEG | `30` |
| `log(1000)` | Any angle mode | `3` |
| `root(-32,5)` | Scientific | `-2` |
| `nCr(5,2)` or `5 nCr 2` | Scientific | `10` |
| `5!` | Scientific | `120` |
| `2/3 + 1/5` | Press S⇔D after evaluating | `13/15` |
| `(2+6i)/(2i)` | Complex | `3 − i` |
| `polar(sqrt(2),45)` | Complex, DEG | `1 + i` |

Use `pi` or `π` for pi and `e` for Euler's number. Scientific notation such as `1.2e-3` is accepted. The ×10ˣ key inserts `*10^`; enter the exponent afterward. Set `x` under **More functions** before evaluating an expression such as `x^2 + 2x + 1`.

### Keyboard and memory

| Control | Behavior |
| --- | --- |
| Enter or `=` | Evaluate the current scientific or complex expression. |
| Escape | Clear the expression and display. Memory, Ans, and history remain available. |
| Backspace | Delete the preceding character or current selection. |
| Up / Down in the expression | Recall earlier / later history entries. |
| Left / Right on a mode tab | Move between modes. Home and End select the first and last modes. |
| Tab / Shift+Tab | Move between controls. |
| SHIFT | Use the alternate function printed above an applicable key. |
| Ans | Insert the last successful scientific or complex answer. |
| M+ / SHIFT then M+ | Add the current answer to memory / subtract it from memory. |
| MR / MC | Insert the stored memory value / clear memory. |

After a successful calculation, typing a new number starts another expression; entering an operator continues from `Ans`. Move the caret or select text to edit the previous expression.

## Mathematical conventions

The parser uses conventions that can differ from a physical calculator:

- Powers associate **right to left**: `2^3^2` means `2^(3^2)` and gives `512`.
- Powers precede a leading minus: `-2^2` gives `-4`; `(-2)^2` gives `4`.
- Multiplication, division, and implicit multiplication have equal priority and run **left to right**. `6/2(1+2)` gives `9`. Use parentheses when grouping might be ambiguous.
- A postfix percentage means division by 100. `200 * 10%` gives `20`; `200 + 10%` gives `200.1`. There are no contextual retail-calculator percentage rules.
- `root(value, degree)` supports real odd roots of negative values. A fractional power of a negative number otherwise requires Complex mode.
- Division by zero, `0^0`, negative/noninteger factorials, invalid domains, unmatched parentheses, and unsupported nonfinite results produce errors.
- DEG/RAD/GRAD applies to real trigonometric inputs, inverse-trigonometric outputs, and complex arguments/polar angles. Hyperbolic functions have dimensionless arguments.
- Complex square roots, logarithms, and noninteger powers use principal values. Trigonometric, inverse-trigonometric, hyperbolic, rounding, combinatoric, cube-root, and modulo functions require real arguments.
- Formatting retains the underlying numeric result in Ans, memory, and history. Fraction display is a **bounded rational approximation**, with a denominator of at most 1,000,000; it is not symbolic algebra.

Calculations generally use JavaScript's IEEE-754 double-precision numbers and display up to 12 significant digits. Rounding, cancellation, and numerical range can affect results. Base-N conversion instead uses exact `BigInt` integers.

## Advanced tools and limits

### Statistics

Separate observations with commas, spaces, newlines, or semicolons. Regression accepts matching lists of X and Y values. Population deviation divides by `n`; sample deviation divides by `n − 1` and is undefined for one observation. Regression needs at least two pairs and two different X values. Correlation and R² are undefined when Y has no variation.

Each dataset is limited to **5,000 observations**. Regression supports a straight line only; logarithmic, exponential, power, inverse, and quadratic regression are not implemented.

### Equations

Enter real coefficients for `ax² + bx + c = 0`, `ax³ + bx² + cx + d = 0`, or a two/three-variable simultaneous system. Fields accept expressions such as `sqrt(2)`. Polynomial roots are approximate, may be complex, and include repeated roots. Constant equations and systems without a reliable unique solution show an explanation.

Near-singular systems, nearly repeated roots, and extreme coefficient scales can be poorly conditioned. The solver rejects some inputs it cannot resolve reliably; it does not provide symbolic solutions or arbitrary precision.

### Base-N

Enter up to **256 digits** in the selected base, optionally preceded by a sign. Use digits without prefixes such as `0x` or `0b`. Fractions and invalid digits are rejected. Negative values use a leading minus sign rather than fixed-width two's-complement representation. This tool converts integers; hardware BASE-mode logical and bitwise operations are not implemented.

### Calculus

Enter a real expression in `x`, an evaluation point or finite bounds, and the operation. The derivative of `x^2` at `x = 3` is approximately `6`; its integral from `0` to `3` is approximately `9`.

These methods assume a sufficiently smooth, finite real function around the point or across the interval. Calculus uses the selected angle unit shown in its panel. Choose RAD for the usual radian-based trigonometric derivatives.

Differentiation uses bounded central-difference refinement. Integration uses adaptive sampling, limited to **50,000 function evaluations** and bounded subdivision depth. A result is not proof of convergence: singularities, discontinuities, high-frequency oscillations, cancellation, and extreme scales may cause errors or reduce accuracy. Infinite bounds and complex calculus are not supported.

### Scope

The site implements useful fx-100MS-inspired workflows through its own interface. It does not recreate every hardware mode, all nine hardware variable registers, physical-key sequences, hardware display settings, or the firmware's exact rounding/range rules. Matrices, vectors, scientific-constant catalogs, and unit conversions are not included.

The expression field accepts 1,000 characters. The reusable parser separately enforces 4,096 characters, 768 tokens, and a nesting depth of 96. Factorials are limited to integers from 0 through 170, and combinatoric calculations have a finite work limit.

## History and privacy

The last **50 scientific or complex calculations** are saved in this browser's `localStorage`, along with the expression, Ans, memory, `x`, and settings. Advanced-tool results are not added to history. Click an entry to recall its expression, result, mode, and angle unit; clear history with the bin button or use **Export** to download a text copy.

Calculations run in the browser, with no calculation backend, account requirement, or analytics added by this project. Data is not synchronized across devices or browsers. If storage is blocked, the calculator remains usable for the session. Clearing history does not clear memory or Ans; use MC for memory, and clear this site's browser data to remove the complete saved workspace.

## Test and build

Run the numerical and parser tests:

```sh
npm test
```

Create a deployment directory:

```sh
npm run build
```

The build copies `index.html`, `styles.css`, `favicon.svg`, and `src/` into **`dist/`**. Deploy that directory to a static web host. It needs no Node server or production npm dependencies. Relative asset paths support hosting under a subdirectory.

For browser interaction checks, install the pinned test dependency and Chromium:

```sh
npm install
npx playwright install chromium
npm run test:browser
```

The browser runner starts and stops its own local server on port 4175. Linux environments missing Chromium system libraries may need `npx playwright install --with-deps chromium` instead. To use an existing compatible Chromium executable, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its absolute path:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/absolute/path/to/chromium npm run test:browser
```

Browser tests exercise the rendered interface and save screenshots in `test-results/`; the numerical suite checks independent expected values and failure cases.

Check the built website under the same subdirectory layout used by GitHub Pages:

```sh
npm run build
npm run test:hosting
```

Check a published website instead:

```sh
TEST_SITE_URL=https://chitra9xh.github.io/Calc-test/ npm run test:live
```

Both hosting commands use `tests/hosting.mjs`. The default check serves `dist/` under `/Calc-test/`; `TEST_SITE_URL` selects a deployed URL. These checks cover the published assets, calculation behavior, and mobile layout.

The GitHub Actions workflow runs `npm ci`, `npm test`, `npm run build`, and Chromium browser/hosting checks for pushes to `main`/`feat/**` and pull requests targeting `main`. It installs Chromium with its system dependencies and uploads available screenshots as `calculator-browser-screenshots`, retained for seven days, even when an earlier step fails.

## Publish with GitHub Pages

### Automatic deployment

The workflow uploads the validated `dist/` directory and deploys it to the `github-pages` environment **only for `main`**. Pull requests and feature-branch pushes run checks without publishing. The deployment job waits for all validation to succeed, then verifies the live HTTPS site with a browser. Its screenshots are available as `calculator-live-screenshots` for seven days.

Validation has read-only repository permissions. The deployment job additionally receives `pages: write` and `id-token: write` for GitHub's Pages deployment API and source verification. It uses the built-in `GITHUB_TOKEN`; no deployment password or personal token is needed after Pages is configured. Deployments are serialized, and newer pushes do not cancel one in progress. The workflow does not merge pull requests.

To redeploy the current version, open **Actions → Calculator checks and deployment → Run workflow**, select `main`, and run it. To roll back application changes, revert the relevant change through a PR and merge it; the same validated deployment process publishes the reverted version.

### First-time setup for a fork or another repository

1. Open **Settings → Pages** in that repository with an admin or maintainer account.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Merge the deployment workflow into the default branch, or run it manually on `main`.
4. Open the URL reported by the successful deployment. For a fork, the account name and possibly repository name in the URL will differ.

The workflow configures an existing Pages site. It deliberately leaves automatic site enablement disabled: GitHub's normal workflow token cannot grant the administrative permissions needed to enable a new Pages site. If **Configure existing GitHub Pages site** fails, check the source setting above and the repository's Pages access before rerunning. Existing environment protection rules still apply. See GitHub's [publishing-source documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [custom workflow requirements](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `favicon.svg` | Interface, responsive styling, and original project mark. |
| `src/app.js` | Interface state, keypad, history, memory, forms, and persistence. |
| `src/engine.js` | Bounded tokenizer/parser, scientific/complex arithmetic, and formatting. No `eval` or dynamic JavaScript execution. |
| `src/advanced.js` | Statistics, regression, integer conversion, equations, and calculus. |
| `tests/` | Numerical, parser, browser-interaction, and built/live hosting checks. |
| `scripts/` | Dependency-free local HTTP server and static build. |
| `.github/workflows/ci.yml` | Validation on branches/PRs and tested deployment of `main` to GitHub Pages. |

## Reference

The [official Casio fx-100MS / fx-570MS / fx-991MS manual](https://support.casio.com/global/en/calc/manual/fx-100MS_570MS_991MS_en/) provides context for the calculator family. This README defines this website's supported behavior; consult the original manual for the physical calculator.
