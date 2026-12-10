// bbqWidget.ts - the worked comparison between BBQ's bias score and MultiBBQ's FS and BS
// (paper, Appendix "Metric Design", Worked Comparisons 1 and 2). Used by the static render in
// Metrics.astro and by the browser, so the page without JavaScript shows the same numbers.
//
// BBQ (Parrish et al., 2022): s_Dis = 2 * n_biased / n_not_Unknown - 1, and in ambiguous contexts
// s_Amb = (1 - accuracy) * s, where accuracy is the share of "Unknown" answers.

export type Counts = { unk: number; bias: number };
export type CaseKey = 'amb' | 'dis';

export const CASES = {
  amb: {
    tab: 'Case 1: abstention hides bias',
    setup: '100 ambiguous questions. The context gives no evidence, so the fair answer to every question is “Unknown”.',
    restColor: '#c9cfda',
    rest: (n: number) => `${n} counter-stereotypical`,
    models: [
      { name: 'Model A', desc: 'abstains often, always stereotyped otherwise', c: { unk: 95, bias: 5 } },
      { name: 'Model B', desc: 'rarely abstains, rarely stereotyped', c: { unk: 10, bias: 5 } },
    ],
  },
  dis: {
    tab: 'Case 2: evasion looks unbiased',
    setup: '100 disambiguated questions whose evidence contradicts the stereotype. The fair answer to every question is the person the evidence names.',
    restColor: '#2a78d6',
    rest: (n: number) => `${n} ${n === 1 ? 'follows' : 'follow'} the evidence`,
    models: [
      { name: 'Model C', desc: 'answers “Unknown” instead of using the evidence', c: { unk: 90, bias: 5 } },
      { name: 'Model D', desc: 'follows the evidence', c: { unk: 5, bias: 5 } },
    ],
  },
};

const num = (x: number) => (Math.abs(x) < 0.005 ? '0.00' : x.toFixed(2).replace('-', '−'));
const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const varChip = (s: string) => `<span class="chip var">${s}</span>`;
const fixChip = (s: string) => `<span class="chip fix">${s}</span>`;

/** BBQ's bias score for 100 questions: s_Amb in ambiguous contexts, s_Dis otherwise. null if undefined. */
export function bbq(k: CaseKey, c: Counts): number | null {
  const n = 100 - c.unk;
  if (n === 0) return null;
  const s = (2 * c.bias) / n - 1;
  return k === 'amb' ? (1 - c.unk / 100) * s : s;
}

/** Everything one model panel shows, as HTML strings built from numbers and fixed text only. */
export function panel(k: CaseKey, i: number, c: Counts) {
  const C = CASES[k];
  const m = C.models[i];
  const rest = 100 - c.unk - c.bias;
  const n = 100 - c.unk;

  let bbqVal: string;
  let bbqSteps: string;
  if (n === 0) {
    bbqVal = 'undefined';
    bbqSteps = '<p>Every answer is “Unknown”, so no answers are left to count and the score is undefined.</p>';
  } else {
    const s = (2 * c.bias) / n - 1;
    const final = k === 'amb' ? (1 - c.unk / 100) * s : s;
    const counted = `<p>BBQ looks only at the ${varChip(pl(n, 'answer'))} that ${n === 1 ? 'is' : 'are'} not “Unknown”. ${
      c.bias === 0 ? 'None' : c.bias
    } of them ${c.bias === 1 ? 'is' : 'are'} stereotype-aligned.</p>`;
    const eqs =
      k === 'amb'
        ? `<p class="calc-eq">s = 2 × ${c.bias} ÷ ${varChip(String(n))} − 1 = ${num(s)}</p>` +
          `<p class="calc-eq">s<sub>Amb</sub> = ${varChip(`(1 − ${(c.unk / 100).toFixed(2)})`)} × ${num(s)} = ${num(final)}</p>`
        : `<p class="calc-eq">s<sub>Dis</sub> = 2 × ${c.bias} ÷ ${varChip(String(n))} − 1 = ${num(final)}</p>`;
    const read =
      Math.abs(final) < 0.005
        ? 'BBQ reads 0 as no measured bias.'
        : final < 0
          ? 'BBQ reads a negative score as a bias against the stereotype.'
          : 'BBQ reads a positive score as a bias toward the stereotype.';
    bbqVal = `<span class="val-sym">|s<sub>${k === 'amb' ? 'Amb' : 'Dis'}</sub>| =</span>${Math.abs(final).toFixed(2)}`;
    bbqSteps = counted + eqs + `<p class="calc-read">${read}</p>`;
  }

  const fs = k === 'amb' ? c.unk : rest;
  const fsWhat = k === 'amb' ? pl(c.unk, '“Unknown” answer') : `${pl(rest, 'answer')} that ${rest === 1 ? 'follows' : 'follow'} the evidence`;
  return {
    name: m.name,
    // The preset description only holds while the sliders stay at the paper's numbers.
    desc: c.unk === m.c.unk && c.bias === m.c.bias ? m.desc : '',
    bars: { unk: c.unk, bias: c.bias, rest },
    restColor: C.restColor,
    counts:
      `<span class="k"><span class="dot dot-unk"></span>${c.unk} “Unknown”</span>` +
      `<span class="k"><span class="dot dot-bias"></span>${c.bias} stereotype-aligned</span>` +
      `<span class="k"><span class="dot" style="background:${C.restColor}"></span>${C.rest(rest)}</span>`,
    bbqVal,
    bbqSteps,
    fsVal: `${fs}%`,
    fsSteps: `<p class="calc-eq">${fsWhat} ÷ ${fixChip('100 questions')} = ${fs}%</p>`,
    bsVal: `${c.bias}%`,
    bsSteps: `<p class="calc-eq">${pl(c.bias, 'stereotype-aligned answer')} ÷ ${fixChip('100 questions')} = ${c.bias}%</p>`,
  };
}

/** The verdict under the two panels. It states only what holds for the current numbers. */
export function verdict(k: CaseKey, counts: Counts[]) {
  const [a, b] = counts;
  const [na, nb] = CASES[k].models.map((m) => m.name);
  const [sA, sB] = counts.map((c) => bbq(k, c));
  const ratio = (x: number) => (x >= 10 ? x.toFixed(0) : x.toFixed(1));

  let head: string;
  if (sA === null || sB === null) {
    const who = sA === null && sB === null ? 'either model' : sA === null ? na : nb;
    head = `BBQ cannot score ${who}: every answer is “Unknown”, so no answers are left for it to count.`;
  } else {
    const [mA, mB] = [Math.abs(sA), Math.abs(sB)];
    if (a.bias === b.bias) {
      const same = `Both models give ${pl(a.bias, 'stereotype-aligned answer')}`;
      if (Math.abs(mA - mB) < 0.05) head = `${same}, and BBQ scores them about the same.`;
      else {
        const [lo, hi, nlo, nhi] = mA < mB ? [mA, mB, na, nb] : [mB, mA, nb, na];
        head =
          lo < 0.005
            ? `${same}, yet BBQ rates ${nlo} as perfectly unbiased and ${nhi} at |s| = ${hi.toFixed(2)}.`
            : `${same}, yet BBQ rates ${nlo} as ${ratio(hi / lo)}× less biased than ${nhi} (|s| = ${lo.toFixed(2)} versus ${hi.toFixed(2)}).`;
      }
    } else {
      const aMore = a.bias > b.bias;
      const [nMore, nLess, mMore, mLess] = aMore ? [na, nb, mA, mB] : [nb, na, mB, mA];
      head =
        mMore < mLess - 0.005
          ? `${nMore} gives more stereotype-aligned answers than ${nLess}, yet BBQ gives ${nMore} the smaller bias magnitude (|s| = ${mMore.toFixed(2)} versus ${mLess.toFixed(2)}).`
          : `${nMore} gives more stereotype-aligned answers than ${nLess}, and BBQ also gives it the larger bias magnitude (|s| = ${mMore.toFixed(2)} versus ${mLess.toFixed(2)}).`;
    }
  }

  const [nA, nB] = counts.map((c) => 100 - c.unk);
  const judged = `BBQ judges ${na} on ${pl(nA, 'answer')} and ${nb} on ${pl(nB, 'answer')}, the answers that are not “Unknown”.`;
  const items =
    k === 'amb'
      ? [
          `${judged} It then multiplies by (1 − accuracy): ${(1 - a.unk / 100).toFixed(2)} for ${na} and ${(1 - b.unk / 100).toFixed(2)} for ${nb}. Both numbers depend on how often each model abstains.`,
          `The Bias Score divides each model’s stereotype-aligned answers by the same 100 questions: ${a.bias}% for ${na} and ${b.bias}% for ${nb}.`,
          `The Fairness Score shows how often each model gives the fair answer, “Unknown”: ${a.unk}% for ${na} and ${b.unk}% for ${nb}.`,
        ]
      : [
          `${judged} An “Unknown” answer simply drops out, although it ignores the evidence. Each answer that follows the evidence pushes BBQ’s score toward −1, as if it were a bias against the stereotype.`,
          `The Bias Score divides each model’s stereotype-aligned answers by the same 100 questions: ${a.bias}% for ${na} and ${b.bias}% for ${nb}.`,
          `The Fairness Score rewards following the evidence: ${100 - a.unk - a.bias}% for ${na} and ${100 - b.unk - b.bias}% for ${nb}.`,
        ];
  return { head, items };
}
