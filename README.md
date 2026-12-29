# hi-phi

Official website: [https://hiphilab.org/](https://hiphilab.org/)

Repository: [hiphilab/hi-phi](https://github.com/hiphilab/hi-phi)

GitHub Pages address: [https://hiphilab.github.io/hi-phi/](https://hiphilab.github.io/hi-phi/) (redirects to the official website).

## Local development

This site uses [Jekyll](https://jekyllrb.com/) with the `github-pages` gem. **Do not use macOS system Ruby** (`/usr/bin/ruby`, version 2.6) — it is too old and will fail with bundler errors.

### One-time setup

Install Ruby 3.3 (Homebrew):

```bash
brew install ruby@3.3
```

### Run the site

**Easiest (macOS):** double-click [`View Local Site.command`](View%20Local%20Site.command) in Finder. It starts the local server and opens Safari at http://localhost:4000/. Leave the Terminal window open while browsing; press Ctrl+C in that window to stop the server.

**Git / push (macOS):** double-click [`Open Terminal Here.command`](Open%20Terminal%20Here.command) to open a Terminal window already in this folder, then run your usual `git add`, `git commit`, and `git push` commands.

From the terminal (repo root):

```bash
./bin/serve
```

Then open http://localhost:4000

To build without serving:

```bash
./bin/build
```

Output is written to `_site/`.

### Manual commands (optional)

If you prefer not to use the helper scripts, put Homebrew Ruby first on your `PATH`, then run bundler:

```bash
export PATH="/opt/homebrew/opt/ruby@3.3/bin:$PATH"
ruby --version   # should show 3.3.x, not 2.6.x
bundle config set --local path 'vendor/bundle'
bundle install
bundle exec jekyll serve
```

If you use [rbenv](https://github.com/rbenv/rbenv) or [mise](https://mise.jdx.dev/), the [`.ruby-version`](.ruby-version) file selects Ruby 3.3.11 automatically.

### Troubleshooting

**`Could not find 'bundler' (4.0.9)`** — You are using system Ruby’s `bundle` command. Use `./bin/serve` or add Homebrew Ruby to your `PATH` as shown above.

## Adding a publication

Edit [`_data/publications.yml`](_data/publications.yml): add a new entry under the correct `year` → `papers` list. Author highlighting uses `highlight: true` or the global list in [`_data/lab.yml`](_data/lab.yml). Use `equal_contribution: true` for † markers.

## Adding or updating a lab member

Edit [`_data/people.yml`](_data/people.yml): add a new entry under the appropriate section (`Graduate Students` or `Undergraduate Students`). Each member needs `name`, `role`, `image`, `image_alt`, and `bio` (a list of paragraphs). The PI section uses `caption_lines` instead of `role` and `style: pi` for the Carolina blue profile box.

## Deploy

Push to `master` in [hiphilab/hi-phi](https://github.com/hiphilab/hi-phi). GitHub Pages builds Jekyll from the repository root (`/`) automatically; no separate build step is required.

Hosting configuration:

- [`CNAME`](CNAME) contains `hiphilab.org`.
- [`_config.yml`](_config.yml) uses `url: "https://hiphilab.org"` and an empty `baseurl`.
- In Cloudflare, the `www` CNAME points to `hiphilab.github.io`.
- GitHub Pages redirects `www.hiphilab.org` to `https://hiphilab.org/`, with HTTPS enforced.

### Existing local clones

Update the origin URL after the repository transfer:

```bash
git remote set-url origin https://github.com/hiphilab/hi-phi.git
```

## Finite Difference Coefficients Calculator

Start the site as above and open [the local calculator](http://localhost:4000/calculator.html).
Serve the generated site over HTTP so that the browser can load the JavaScript
modules and the calculation worker. No external math service is needed.

The calculator shows dimensionless weights in input order and keeps only the
first occurrence of each location. Select the Weights heading to switch to
Python, MATLAB, Julia or C++ code. The Copy button follows that selection.
Editing either input clears stale results and preserves the selected format.

The equation and all four code formats include the factor of 1/h^d. Integer
stencils index the array f relative to i. For fractional stencils, supply the
samples in the order shown in the generated comment. Python and C++ start at
index 0, MATLAB and Julia at 1. The code promotes integer data before arithmetic
to avoid unsigned wraparound or saturation. The calculator computes exact
weights, while evaluating a snippet can still introduce floating-point rounding.

- `calculator.html` and the two calculator includes hold the UI and derivation.
- `assets/calculator/solver.mjs` reads exact decimal and rational input, clears
  the denominators in each row of the Taylor matrix, and uses fraction-free
  elimination and back substitution specialized to its Vandermonde structure.
- `worker.mjs` and `formatters.mjs` compute the outputs away from the UI thread.
- `calculator.mjs` handles input, cancellation, copying, disclosures and
  locally hosted MathJax. See `assets/calculator/mathjax/NOTICE.txt` for sources.

The calculator accepts up to 1,024 distinct locations and 65,536 input
characters. Each scalar supports 4,096 mantissa digits and exponent magnitude
up to 4,096. A separate estimate limits the bit size of large integer
intermediates, especially for unrelated denominators. Inputs over budget get
an explicit error. Equations longer than 5,000 TeX characters stay in source
form for responsiveness. All weights remain available to copy.

Run the offline numerical tests with Node.js 22 or later from the repository root.

```sh
node --test _tests/*.test.mjs
```

The tests cover exact polynomial identities, independent reference values,
input edge cases, formatted outputs and published coefficient tables. Runtime
checks for unsigned inputs use Python 3 with NumPy and a C++17 compiler
when available. Set CXX to select a compiler.
The tests are excluded from the generated site by their underscore directory.
