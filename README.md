# MultiBBQ project website

Source of <https://multibbq.github.io>, the project page for *Fairness Failure Modes of Multimodal LLMs*.
It is an [Astro](https://astro.build) static site adapted from the FedAgent site template, with interactive
charts drawn by [Chart.js](https://www.chartjs.org).

## Commands

Run from this directory (Node 18.20 or newer).

| Command | Action |
| :-- | :-- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the dev server at `localhost:4321` |
| `npm run build` | Build the static site into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run preview:device` | Serve `dist/` with a Full / Tablet / Phone frame (see `tools/preview/`) |
| `npm run data` | Regenerate data and images from the paper source (needs Python 3 with Pillow, ImageMagick 7, Ghostscript) |

## Where things come from

Every number on the page is parsed from the paper's LaTeX, never typed by hand.

- `tools/extract_paper_data.py` reads the camera-ready source, `../multibbq_overleaf/camera/table_1/*.tex`, and the appendix examples
  (`appendix_examples/design_E.tex`) and writes:
  - `src/data/results.json`: all result tables (leaderboard, factor studies, backbone, mitigation, real images);
  - `src/data/examples.json` and `public/data/examples.json`: the four worked examples, the latter with the
    656 model responses used by the response explorer
    (11 models; claude-opus-5.5 has No Reasoning responses only).

  It also re-derives statistics quoted in the paper text (Pearson r across generators and for real images, over the 28 models with every image source;
  harmonic-mean totals, spot values) and stops if a parsed table disagrees. Pass `--paper <dir>` to point it
  at another copy of the paper source.
- `tools/build_assets.py` renders the logos, favicons, social card (`public/social-preview.png`), Figure 1
  (`public/figures/teaser.png`, from the camera-ready `fig/fig1_redesign/v16_black.pdf`), and the example photos
  (`public/examples/*.jpg`). The MultiBBQ logos are read from `../multibbq_overleaf/arxiv/logo/`, because the
  camera-ready source keeps only the Hugging Face mark.
- `tools/export_fm3_answers.py` (`npm run data:fm3`, needs numpy and matplotlib) writes `src/data/fm3_answers.json`, the
  answer distributions of the paper's Figure 3 (c), (d). They are not in the LaTeX tables: the script calls the
  paper's own `fm3_figures.py` on the per-item predictions in `../MultiBBQ-results` and checks every value that
  Section 5 quotes.
- `public/pdf/MultiBBQ.pdf` is the camera-ready `main.pdf` compressed with Ghostscript
  (`gs -sDEVICE=pdfwrite -dPDFSETTINGS=/printer -dCompatibilityLevel=1.4`). Replace it when the paper changes.

After editing the paper, run `npm run data` (and `npm run data:fm3` if the results changed), then rebuild.

## Editing the page

- Copy, links, authors, award, BibTeX, and navigation: `src/data/content.ts`.
  Set `links.arxiv` once the arXiv page exists and an arXiv button appears in the hero.
- Sections: `src/components/` (`Hero`, `Benchmark`, `Metrics`, `Leaderboard`, `FailureModes`,
  `ResponseExplorer`, `AuthorsCitation`).
- Charts: `src/scripts/charts.ts`. Each `<ChartCard id="chart-…">` maps to one builder that returns the
  Chart.js config, caption, and the data-table view for the current control state.
- Leaderboard table: `src/scripts/leaderboard.ts` (the same renderer runs at build time and in the browser).

Chart colors follow a colorblind-checked categorical palette (blue, orange, aqua); Fairness Score is shown in
blue and Bias Score in red throughout, as in the paper's tables.

## Deploying

`.github/workflows/deploy.yml` builds the site and publishes `dist/` to GitHub Pages on every push to `main`.
Push this directory as the root of the `multibbq.github.io` repository and set **Settings → Pages → Source**
to **GitHub Actions**. The site URL is configured in `astro.config.mjs` and `src/data/content.ts`.

The FedAgent template's Statcounter snippet was removed. Add your own analytics snippet to
`src/layouts/Layout.astro` if needed.
