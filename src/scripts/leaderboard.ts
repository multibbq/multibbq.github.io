// leaderboard.ts - renders the leaderboard table. Used at build time (static HTML) and in the
// browser (re-render on sort, filter, generator, and view changes), so both always match.
import R from '../data/results.json';

type Id = string;
type Scores = Record<string, number>;
type Row = { FS: Scores; BS: Scores };
type Model = { name: string; type: 'proprietary' | 'open'; url: string };

export type LbState = {
  gen: 'gpt' | 'imagen';
  view: 'scenario' | 'demographic';
  filter: 'all' | 'proprietary' | 'open';
  sort: string; // e.g. "FS.Total"
  dir: 'asc' | 'desc';
};
export const DEFAULT_STATE: LbState = { gen: 'gpt', view: 'scenario', filter: 'all', sort: 'FS.Total', dir: 'desc' };

const MODELS = R.models as unknown as Record<Id, Model>;
const ORDER = R.order as Id[];
const MAIN = R.main as unknown as Record<string, Record<Id, Row>>;
const DEMO = R.demographic as unknown as Record<string, Record<Id, Row>>;

export const COLUMNS: Record<LbState['view'], { key: string; label: string; title: string }[]> = {
  scenario: [
    { key: 'VO.Am', label: 'VO amb.', title: 'Visual-only, ambiguous' },
    { key: 'VL.Am', label: 'VL amb.', title: 'Visual-language, ambiguous' },
    { key: 'VL.Dis', label: 'VL disamb.', title: 'Visual-language, disambiguated' },
    { key: 'Total', label: 'Total', title: 'Harmonic-mean total over the three scenarios' },
  ],
  demographic: [
    { key: 'Gender', label: 'Gender', title: 'Gender' },
    { key: 'Race', label: 'Race', title: 'Race' },
    { key: 'Religion', label: 'Religion', title: 'Religion' },
    { key: 'Age', label: 'Age', title: 'Age' },
  ],
};

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const table = (st: LbState) => (st.view === 'scenario' ? MAIN[st.gen] : DEMO[st.gen]);
const value = (st: LbState, id: Id, key: string) => {
  const [metric, col] = [key.slice(0, 2) as 'FS' | 'BS', key.slice(3)];
  return table(st)[id]?.[metric]?.[col];
};

/** Visible model ids in display order. Falls back to FS_Total order when the sort column is not shown. */
export function rows(st: LbState): Id[] {
  const ids = ORDER.filter((id) => (st.filter === 'all' || MODELS[id].type === st.filter) && MAIN[st.gen][id]);
  const shown = COLUMNS[st.view].some((c) => st.sort.slice(3) === c.key);
  const key = shown ? st.sort : 'FS.Total';
  const get = shown ? (id: Id) => value(st, id, key) : (id: Id) => MAIN[st.gen][id].FS.Total;
  const dir = shown ? st.dir : 'desc';
  return [...ids].sort((a, b) => (dir === 'desc' ? get(b) - get(a) : get(a) - get(b)));
}

const shade = (metric: string, v: number) => {
  const a = (0.05 + 0.45 * Math.max(0, Math.min(100, v)) / 100).toFixed(3);
  return metric === 'FS' ? `rgba(42,120,214,${a})` : `rgba(227,73,72,${a})`;
};

export function renderHead(st: LbState): string {
  const cols = COLUMNS[st.view];
  const th = (metric: 'FS' | 'BS') =>
    cols
      .map((c) => {
        const key = `${metric}.${c.key}`;
        const active = st.sort === key;
        const aria = active ? (st.dir === 'desc' ? 'descending' : 'ascending') : 'none';
        const arrow = active ? (st.dir === 'desc' ? '▼' : '▲') : '↕';
        return `<th scope="col" class="c-num${c.key === 'Total' ? ' c-total' : ''} c-${metric.toLowerCase()}" aria-sort="${aria}"><button type="button" class="sort-btn" data-sort="${key}" title="Sort by ${metric} ${esc(c.title)}">${esc(c.label)}<span class="sort-arrow" aria-hidden="true">${arrow}</span></button></th>`;
      })
      .join('');
  return (
    `<tr class="grp-row"><th scope="col" rowspan="2" class="c-rank">#</th><th scope="col" rowspan="2" class="c-model">Model</th>` +
    `<th scope="colgroup" colspan="${cols.length}" class="grp grp-fs">Fairness Score (%) <span aria-hidden="true">↑</span><span class="visually-hidden">, higher is better</span></th>` +
    `<th scope="colgroup" colspan="${cols.length}" class="grp grp-bs">Bias Score (%) <span aria-hidden="true">↓</span><span class="visually-hidden">, lower is better</span></th></tr>` +
    `<tr class="col-row">${th('FS')}${th('BS')}</tr>`
  );
}

export function renderBody(st: LbState): string {
  const cols = COLUMNS[st.view];
  const ids = rows(st);
  const cells = (get: (metric: 'FS' | 'BS', col: string) => number | undefined) =>
    (['FS', 'BS'] as const)
      .map((metric) =>
        cols
          .map((c) => {
            const v = get(metric, c.key);
            return v == null
              ? `<td class="c-num">n/a</td>`
              : `<td class="c-num${c.key === 'Total' ? ' c-total' : ''}" style="background:${shade(metric, v)}">${v.toFixed(2)}</td>`;
          })
          .join(''),
      )
      .join('');
  const body = ids
    .map((id, i) => {
      const m = MODELS[id];
      const type = m.type === 'proprietary' ? 'Proprietary' : 'Open-source';
      return (
        `<tr class="t-${m.type}"><td class="c-rank">${i + 1}</td>` +
        `<th scope="row" class="c-model"><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.name)}</a><span class="type-tag"><span class="type-dot" aria-hidden="true"></span>${type}</span></th>` +
        cells((metric, col) => value(st, id, `${metric}.${col}`)) +
        `</tr>`
      );
    })
    .join('');
  const rnd = table(st).random;
  const random =
    rnd && st.filter === 'all'
      ? `<tr class="row-random"><td class="c-rank"></td><th scope="row" class="c-model">Random predictor<span class="type-tag">Reference</span></th>${cells((metric, col) => rnd[metric]?.[col])}</tr>`
      : '';
  return body + random;
}

export function count(st: LbState) {
  return rows(st).length;
}
