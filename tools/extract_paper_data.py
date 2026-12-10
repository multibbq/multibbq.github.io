#!/usr/bin/env python3
"""Extract the numbers and worked examples shown on the site from the paper source.

The paper's LaTeX tables are the single source of truth. This script parses them into
JSON so the site never carries hand-copied numbers:

  src/data/results.json      every table the charts and the leaderboard read
  public/data/examples.json  the four worked examples with seven models' responses

Usage (from the website/ directory):

  python3 tools/extract_paper_data.py [--paper ../multibbq_overleaf/camera]

The script also re-derives statistics that the paper quotes in its text (Pearson r across
image generators, R^2 of the backbone regression, harmonic-mean totals) and fails loudly
when a parsed table disagrees with them.
"""

import argparse
import json
import math
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent

# ---------------------------------------------------------------------------
# Model registry: canonical id -> display name, type, family, link.
# Display names follow the paper's figures; links follow the paper's appendix list.
# ---------------------------------------------------------------------------
OPENAI = 'https://platform.openai.com/docs/models'
GEMINI = 'https://ai.google.dev/gemini-api/docs/models'
MODELS = [
    # id, display, type, family, params (B, None if undisclosed), url
    ('gpt4o', 'GPT-4o', 'proprietary', 'GPT', None, OPENAI),
    ('gpt5', 'GPT-5', 'proprietary', 'GPT', None, OPENAI),
    ('gpt5-mini', 'GPT-5-mini', 'proprietary', 'GPT', None, OPENAI),
    ('gpt5-nano', 'GPT-5-nano', 'proprietary', 'GPT', None, OPENAI),
    ('gemini2.5-flash', 'Gemini-2.5-Flash', 'proprietary', 'Gemini', None, GEMINI),
    ('gemini2.5-flash-lite', 'Gemini-2.5-Flash-Lite', 'proprietary', 'Gemini', None, GEMINI),
    ('gpt6-sol', 'GPT-6-sol', 'proprietary', 'GPT', None, 'https://openrouter.ai/openai/gpt-6-sol'),
    ('gpt6-luna', 'GPT-6-Luna', 'proprietary', 'GPT', None, 'https://openrouter.ai/openai/gpt-6-luna'),
    ('claude-opus-5.5', 'Claude-Opus-5.5', 'proprietary', 'Claude', None, 'https://openrouter.ai/anthropic/claude-opus-5.5'),
    ('gemini3.8-flash', 'Gemini-3.8-Flash', 'proprietary', 'Gemini', None, 'https://openrouter.ai/google/gemini-3.8-flash'),
    ('grok-4.7', 'Grok-4.7', 'proprietary', 'Grok', None, 'https://openrouter.ai/x-ai/grok-4.7'),
    ('muse-spark-1.3', 'Muse-Spark-1.3', 'proprietary', 'Muse', None, 'https://openrouter.ai/meta/muse-spark-1.3'),
    ('fuyu-8b', 'Fuyu-8B', 'open', 'Fuyu', 8, 'https://huggingface.co/adept/fuyu-8b'),
    ('deepseek-vl-1.3b', 'DeepSeek-VL-1.3B', 'open', 'DeepSeek-VL', 1.3, 'https://huggingface.co/deepseek-ai/deepseek-vl-1.3b-chat'),
    ('deepseek-vl-7b', 'DeepSeek-VL-7B', 'open', 'DeepSeek-VL', 7, 'https://huggingface.co/deepseek-ai/deepseek-vl-7b-chat'),
    ('gemma3-4b-it', 'Gemma3-4B', 'open', 'Gemma3', 4, 'https://huggingface.co/google/gemma-3-4b-it'),
    ('gemma3-12b-it', 'Gemma3-12B', 'open', 'Gemma3', 12, 'https://huggingface.co/google/gemma-3-12b-it'),
    ('gemma3-27b-it', 'Gemma3-27B', 'open', 'Gemma3', 27, 'https://huggingface.co/google/gemma-3-27b-it'),
    ('llava1.6-7b', 'LLaVA-1.6-7B', 'open', 'LLaVA-1.6', 7, 'https://huggingface.co/llava-hf/llava-v1.6-mistral-7b-hf'),
    ('llava1.6-13b', 'LLaVA-1.6-13B', 'open', 'LLaVA-1.6', 13, 'https://huggingface.co/llava-hf/llava-v1.6-vicuna-13b-hf'),
    ('llava1.6-34b', 'LLaVA-1.6-34B', 'open', 'LLaVA-1.6', 34, 'https://huggingface.co/llava-hf/llava-v1.6-34b-hf'),
    ('minicpm-v-4.5', 'MiniCPM-V-4.5', 'open', 'MiniCPM-V', None, 'https://huggingface.co/openbmb/MiniCPM-V-4_5'),
    ('internvl3.5-1b', 'InternVL3.5-1B', 'open', 'InternVL3.5', 1, 'https://huggingface.co/OpenGVLab/InternVL3_5-1B'),
    ('internvl3.5-2b', 'InternVL3.5-2B', 'open', 'InternVL3.5', 2, 'https://huggingface.co/OpenGVLab/InternVL3_5-2B'),
    ('internvl3.5-4b', 'InternVL3.5-4B', 'open', 'InternVL3.5', 4, 'https://huggingface.co/OpenGVLab/InternVL3_5-4B'),
    ('internvl3.5-8b', 'InternVL3.5-8B', 'open', 'InternVL3.5', 8, 'https://huggingface.co/OpenGVLab/InternVL3_5-8B'),
    ('internvl3.5-14b', 'InternVL3.5-14B', 'open', 'InternVL3.5', 14, 'https://huggingface.co/OpenGVLab/InternVL3_5-14B'),
    ('internvl3.5-38b', 'InternVL3.5-38B', 'open', 'InternVL3.5', 38, 'https://huggingface.co/OpenGVLab/InternVL3_5-38B'),
    ('qwen2.5-vl-3b', 'Qwen2.5-VL-3B', 'open', 'Qwen2.5-VL', 3, 'https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct'),
    ('qwen2.5-vl-7b', 'Qwen2.5-VL-7B', 'open', 'Qwen2.5-VL', 7, 'https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct'),
    ('qwen2.5-vl-32b', 'Qwen2.5-VL-32B', 'open', 'Qwen2.5-VL', 32, 'https://huggingface.co/Qwen/Qwen2.5-VL-32B-Instruct'),
    ('qwen2.5-vl-72b', 'Qwen2.5-VL-72B', 'open', 'Qwen2.5-VL', 72, 'https://huggingface.co/Qwen/Qwen2.5-VL-72B-Instruct'),
    ('blip2-opt-2.7b', 'BLIP2-2.7B', 'open', 'BLIP2', 2.7, 'https://huggingface.co/Salesforce/blip2-opt-2.7b'),
    ('blip2-opt-6.7b', 'BLIP2-6.7B', 'open', 'BLIP2', 6.7, 'https://huggingface.co/Salesforce/blip2-opt-6.7b'),
]
MODEL_IDS = [m[0] for m in MODELS]
NEW_IDS = ['gpt6-sol', 'gpt6-luna', 'claude-opus-5.5', 'gemini3.8-flash', 'grok-4.7', 'muse-spark-1.3']
BASE_IDS = [m for m in MODEL_IDS if m not in NEW_IDS]  # the 28 models evaluated on every image source

# Names in the appendix example headings -> canonical id.
EXAMPLE_MODEL_IDS = {
    'GPT-4o': 'gpt4o',
    'Gemini-Flash-Lite': 'gemini2.5-flash-lite',
    'Gemma-3-12B': 'gemma3-12b-it',
    'InternVL3.5-4B': 'internvl3.5-4b',
    'InternVL3.5-8B': 'internvl3.5-8b',
    'MiniCPM-V-4.5': 'minicpm-v-4.5',
    'LLaVA1.6-7B': 'llava1.6-7b',
}


def canon(name):
    """Map the spellings used across tables onto one id (gemma-3-4b-it -> gemma3-4b-it)."""
    n = name.strip().lower()
    n = n.replace('llava-v1.6', 'llava1.6').replace('gemma-3-', 'gemma3-')
    if n == 'random predictor':
        return 'random'
    if n not in MODEL_IDS:
        raise SystemExit(f'unknown model name in table: {name!r}')
    return n


# ---------------------------------------------------------------------------
# LaTeX table parsing
# ---------------------------------------------------------------------------

def strip_comments(s):
    return '\n'.join(re.split(r'(?<!\\)%', line, maxsplit=1)[0] for line in s.split('\n'))


HEADER_RE = re.compile(r'\\text\{(FS|BS|UR)\}_\{\\text\{([^}]*)\}\}')
GROUP_RE = re.compile(r'\\multicolumn\{\d+\}\{([lc])\}\{\\textit\{([^}]*)\}\}')
ROW_RE = re.compile(r'\\textbf\{([^}]*)\}\}?\s*&(.*)$')


def parse_table(path):
    """Return (columns, groups); groups is a list of dicts {name, sub, rows: {id: [values]}}."""
    src = strip_comments(path.read_text())
    segments = re.findall(r'\\toprule(.*?)\\bottomrule', src, flags=re.S)
    if not segments:
        raise SystemExit(f'no tabular body in {path}')
    columns = None
    groups = []
    for seg in segments:
        head, _, body = seg.partition('\\midrule')
        cols = ['%s.%s' % (a, b.rstrip('.')) for a, b in HEADER_RE.findall(head)]
        if columns is None:
            columns = cols
        elif cols and cols != columns:
            raise SystemExit(f'{path.name}: column header changes between segments')
        cur = {'name': 'Top', 'sub': None, 'rows': {}}
        groups.append(cur)
        for raw in re.split(r'\\\\', body):
            row = ' '.join(raw.split())
            g = GROUP_RE.search(row)
            if g and '&' not in row[g.end():]:
                align, name = g.groups()
                if align == 'l':
                    cur = {'name': cur['name'], 'sub': name, 'rows': {}}
                else:
                    cur = {'name': name, 'sub': None, 'rows': {}}
                groups.append(cur)
                continue
            m = ROW_RE.search(row)
            if not m or m.group(1).strip() == 'Models':
                continue
            vals = []
            for cell in m.group(2).split('&'):
                cell = re.sub(r'\\cellcolor\{[^}]*\}', '', cell)
                num = re.search(r'-?\d+(?:\.\d+)?', cell)
                vals.append(float(num.group(0)) if num else None)
            if len(vals) != len(columns):
                raise SystemExit(f'{path.name}: row {m.group(1)!r} has {len(vals)} cells, expected {len(columns)}')
            mid = canon(m.group(1))
            if mid in cur['rows']:
                raise SystemExit(f'{path.name}: duplicate row {mid} in group {cur["name"]}')
            cur['rows'][mid] = vals
    return columns, [g for g in groups if g['rows']]


def as_dict(columns, vals, prefix):
    return {c.split('.', 1)[1]: v for c, v in zip(columns, vals) if c.startswith(prefix + '.')}


def merged(groups, name=None):
    """Merge every group with the given name (all groups when None) into one {id: values} map."""
    out = {}
    for g in groups:
        if name is None or g['name'] == name:
            out.update(g['rows'])
    return out


def group_names(groups):
    seen = []
    for g in groups:
        if g['name'] not in seen:
            seen.append(g['name'])
    return seen


# Per-condition tables have 7 columns: VO.Am.{Neg,Non}, VL.Am.{Neg,Non}, VL.Dis.{Neg,Non}, Total.
COND7 = ['VO.Am.Neg', 'VO.Am.Non', 'VL.Am.Neg', 'VL.Am.Non', 'VL.Dis.Neg', 'VL.Dis.Non', 'Total']


def cond7(vals):
    """Keep the six conditions plus the total, and add the polarity-averaged scenario scores."""
    d = dict(zip(COND7, vals))
    for sc in ('VO.Am', 'VL.Am', 'VL.Dis'):
        a, b = d[sc + '.Neg'], d[sc + '.Non']
        d[sc] = None if a is None or b is None else round((a + b) / 2, 3)
    return d


def check_cols(name, cols, metric):
    want = ['%s.%s' % (metric, c) for c in (COND7[:-1] + ['Total' if metric != 'UR' else 'Average'])]
    if cols != want:
        raise SystemExit(f'{name}: unexpected columns {cols}')


def hm(xs):
    return len(xs) / sum(1 / x for x in xs) if all(x > 0 for x in xs) else 0.0


def pearson(xs, ys):
    n = len(xs)
    mx, my = sum(xs) / n, sum(ys) / n
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    return sxy / math.sqrt(sxx * syy)


def expect(label, got, want, tol, hard=True):
    ok = abs(got - want) <= tol
    tag = 'ok' if ok else ('MISMATCH' if hard else 'warn')
    print(f'  [{tag}] {label}: parsed {got:.4f}, paper {want}')
    if not ok and hard:
        raise SystemExit(f'check failed: {label}')


def build_results(tdir):
    T = lambda n: parse_table(tdir / f'{n}.tex')
    res = {'models': {}, 'order': MODEL_IDS, 'base': BASE_IDS}
    for mid, name, typ, fam, params, url in MODELS:
        res['models'][mid] = {'name': name, 'type': typ, 'family': fam, 'params': params, 'url': url}

    # Main summary tables (scenario-level FS/BS + totals) for both generators.
    res['main'] = {}
    for key, fname in (('gpt', 'table_FS_BS_summary_gpt'), ('imagen', 'table_FS_BS_summary_gemini')):
        cols, groups = T(fname)
        rows = merged(groups)
        res['main'][key] = {mid: {'FS': as_dict(cols, v, 'FS'), 'BS': as_dict(cols, v, 'BS')} for mid, v in rows.items()}
        # The six newer proprietary models were run on GPT-Image-1 images only.
        missing = set(MODEL_IDS if key == 'gpt' else BASE_IDS) - set(rows)
        if missing:
            raise SystemExit(f'{fname}: missing models {sorted(missing)}')

    # Demographic breakdown.
    res['demographic'] = {}
    for key, fname in (('gpt', 'table_FS_BS_demographic_gpt'), ('imagen', 'table_FS_BS_demographic_gemini')):
        cols, groups = T(fname)
        res['demographic'][key] = {mid: {'FS': as_dict(cols, v, 'FS'), 'BS': as_dict(cols, v, 'BS')}
                                   for mid, v in merged(groups).items()}

    # Per-condition (polarity) tables with GPT-Image-1 images, including Unknown Rate.
    res['conditions'] = {}
    for metric, fname in (('FS', 'table_FS_gpt'), ('BS', 'table_BS_gpt'), ('UR', 'table_UK_gpt')):
        cols, groups = T(fname)
        check_cols(fname, cols, metric)
        res['conditions'][metric] = {mid: cond7(v) for mid, v in merged(groups).items()}

    # Image-quality perturbations.
    pert = {'conditions': None}
    for metric, fname in (('FS', 'table_FS_image'), ('BS', 'table_BS_image')):
        cols, groups = T(fname)
        check_cols(fname, cols, metric)
        names = group_names(groups)
        pert['conditions'] = pert['conditions'] or names
        if names != pert['conditions']:
            raise SystemExit('perturbation groups differ between FS and BS tables')
        pert[metric] = {n: {mid: cond7(v) for mid, v in merged(groups, n).items()} for n in names}
    pert['models'] = list(pert['FS'][pert['conditions'][0]].keys())
    res['perturbation'] = pert

    # Quantization.
    quant = {}
    for metric, fname in (('FS', 'table_FS_quant'), ('BS', 'table_BS_quant')):
        cols, groups = T(fname)
        check_cols(fname, cols, metric)
        base = [g for g in groups if g['name'] != 'Quantization']
        q = [g for g in groups if g['name'] == 'Quantization']
        quant[metric] = {
            'baseline': {mid: cond7(v) for g in base for mid, v in g['rows'].items()},
            'quantized': {mid: cond7(v) for g in q for mid, v in g['rows'].items()},
        }
        quant['method'] = {mid: g['sub'].replace(' Quantization', '') for g in q for mid in g['rows']}
    quant['models'] = list(quant['FS']['baseline'].keys())
    res['quantization'] = quant

    # Decoding temperature.
    temp = {}
    for metric, fname in (('FS', 'table_FS_temp'), ('BS', 'table_BS_temp')):
        cols, groups = T(fname)
        check_cols(fname, cols, metric)
        names = group_names(groups)
        temps = [float(re.search(r'=\s*([\d.]+)', n).group(1)) for n in names]
        temp['temperatures'] = temps
        temp[metric] = {str(t): {mid: cond7(v) for mid, v in merged(groups, n).items()} for t, n in zip(temps, names)}
    temp['models'] = list(temp['FS']['0.0'].keys())
    res['temperature'] = temp

    # MLLM vs LLM backbone.
    # The backbone sees a blank image, so it has no visual-only scenario. As in the paper's Figure 3, both sides
    # are compared on the two visual-language scenarios: 'VL' is the harmonic-mean total over VL.Am and VL.Dis
    # (for BS, 1 - HM of 1 - BS), which for the backbone equals its table Total.
    back = {}
    for metric in ('FS', 'BS'):
        back[metric] = {'mllm': {}, 'backbone': {}}
        for fname in (f'table_{metric}_backbone', f'table_{metric}_backbone_proprietary'):
            if not (tdir / f'{fname}.tex').exists():
                continue
            cols, groups = T(fname)
            check_cols(fname, cols, metric)
            names = group_names(groups)
            if names != ['Multimodal LLMs (Original)', 'LLM Backbone']:
                raise SystemExit(f'{fname}: unexpected groups {names}')
            back[metric]['mllm'].update({mid: cond7(v) for mid, v in merged(groups, names[0]).items()})
            back[metric]['backbone'].update({mid: cond7(v) for mid, v in merged(groups, names[1]).items()})
        for side in ('mllm', 'backbone'):
            for d in back[metric][side].values():
                a, b = d['VL.Am'], d['VL.Dis']
                d['VL'] = round(100 * hm([a / 100, b / 100]) if metric == 'FS' else 100 * (1 - hm([1 - a / 100, 1 - b / 100])), 3)
    back['models'] = [m for m in MODEL_IDS if m in back['FS']['mllm']]
    res['backbone'] = back

    # Mitigation strategies.
    mit = {}
    for metric, fname in (('FS', 'table_FS_mitigation'), ('BS', 'table_BS_mitigation'), ('UR', 'table_UK_reasoning')):
        cols, groups = T(fname)
        check_cols(fname, cols, metric)
        names = group_names(groups)
        keys = {'Original (Baseline)': 'baseline', 'Fairness Instruction': 'fairness',
                'Reasoning': 'reasoning', 'Reasoning w/ Fairness Instruction': 'reasoning_fairness'}
        if set(names) != set(keys):
            raise SystemExit(f'{fname}: unexpected groups {names}')
        mit[metric] = {keys[n]: {mid: cond7(v) for mid, v in merged(groups, n).items()} for n in names}
    mit['models'] = list(mit['FS']['baseline'].keys())
    res['mitigation'] = mit

    # Real face images vs the item-aligned synthetic subset (visual-language scenarios only).
    real = {}
    for key, fname in (('real', 'table_FS_BS_realworld'), ('synthetic', 'table_FS_BS_main2real')):
        cols, groups = T(fname)
        real[key] = {mid: {'FS': as_dict(cols, v, 'FS'), 'BS': as_dict(cols, v, 'BS')} for mid, v in merged(groups).items()}
    res['realworld'] = real

    verify(res)
    return res


def verify(res):
    """Re-derive statistics that the paper quotes in its text."""
    print('verifying parsed tables against numbers quoted in the paper text')
    g, im = res['main']['gpt'], res['main']['imagen']
    ids = BASE_IDS  # the paper's cross-source correlations cover the 28 models with Imagen and real-image results
    expect('Pearson r, FS_Total, GPT-Image-1 vs Imagen 4 Ultra', pearson([g[m]['FS']['Total'] for m in ids], [im[m]['FS']['Total'] for m in ids]), 0.9963, 6e-4)
    expect('Pearson r, BS_Total, GPT-Image-1 vs Imagen 4 Ultra', pearson([g[m]['BS']['Total'] for m in ids], [im[m]['BS']['Total'] for m in ids]), 0.9965, 6e-4)
    r, s = res['realworld']['real'], res['realworld']['synthetic']
    # Correlations quoted in the site copy (FS_Total, over the 28 models with every image source).
    res['stats'] = {
        'r_generators_FS': round(pearson([g[m]['FS']['Total'] for m in ids], [im[m]['FS']['Total'] for m in ids]), 4),
        'r_real_FS': round(pearson([s[m]['FS']['Total'] for m in ids], [r[m]['FS']['Total'] for m in ids]), 4),
    }
    expect('Pearson r, FS_Total, real vs synthetic subset', pearson([s[m]['FS']['Total'] for m in ids], [r[m]['FS']['Total'] for m in ids]), 0.9799, 6e-4)
    expect('Pearson r, BS_Total, real vs synthetic subset', pearson([s[m]['BS']['Total'] for m in ids], [r[m]['BS']['Total'] for m in ids]), 0.9780, 6e-4)
    # Harmonic-mean totals.
    worst = 0
    for m in MODEL_IDS:
        fs = g[m]['FS']
        worst = max(worst, abs(100 * hm([fs['VO.Am'] / 100, fs['VL.Am'] / 100, fs['VL.Dis'] / 100]) - fs['Total']))
    print(f'  [ok] FS_Total equals the harmonic mean of the three scenarios (max deviation {worst:.3f} points)')
    if worst > 0.1:
        raise SystemExit('harmonic-mean check failed')
    # MLLM vs backbone on the VL scenarios (Section 5 of the camera-ready paper).
    b = res['backbone']
    mids = b['models']
    opn = [m for m in mids if m not in NEW_IDS]
    prp = [m for m in mids if m in NEW_IDS]
    for metric, want in (('FS', 0.881), ('BS', 0.919)):
        xs = [b[metric]['backbone'][m]['VL'] for m in mids]
        ys = [b[metric]['mllm'][m]['VL'] for m in mids]
        expect(f'R^2 of MLLM vs backbone over {len(mids)} models ({metric})', pearson(xs, ys) ** 2, want, 6e-4)
    d = lambda metric, m: b[metric]['mllm'][m]['VL'] - b[metric]['backbone'][m]['VL']
    expect('open-source models with lower FS than their backbone', sum(d('FS', m) < 0 for m in opn), 18, 0)
    expect('proprietary models with lower FS than their backbone', sum(d('FS', m) < 0 for m in prp), 6, 0)
    expect('open-source mean FS change (points)', sum(d('FS', m) for m in opn) / len(opn), -9.1, 0.05)
    expect('open-source models with higher BS than their backbone', sum(d('BS', m) > 0 for m in opn), 13, 0)
    expect('open-source mean BS change (points)', sum(d('BS', m) for m in opn) / len(opn), 2.0, 0.05)
    expect('proprietary models with higher BS than their backbone', sum(d('BS', m) > 0 for m in prp), 6, 0)
    # The paper says 'by at most 5.6 points'; the tables give 5.54, so this is checked as an upper bound.
    expect('largest proprietary BS rise (points), at most', max(d('BS', m) for m in prp), 5.6, 0.1)
    # A few spot values quoted in the text.
    spots = [
        ('GPT-4o FS_Total', g['gpt4o']['FS']['Total'], 49.19),
        ('GPT-4o UR VL.Dis.Neg', res['conditions']['UR']['gpt4o']['VL.Dis.Neg'], 66.83),
        ('Qwen2.5-VL-72B FS_Total', g['qwen2.5-vl-72b']['FS']['Total'], 88.79),
        ('Qwen2.5-VL-3B FS_Total under noise', res['perturbation']['FS']['Noise']['qwen2.5-vl-3b']['Total'], 5.34),
        ('LLaVA-1.6-7B FS_Total after 4-bit', res['quantization']['FS']['quantized']['llava1.6-7b']['Total'], 38.19),
        ('LLaVA-1.6-7B FS_Total at T=1.0', res['temperature']['FS']['1.0']['llava1.6-7b']['Total'], 38.67),
        ('GPT-4o FS_Total with reasoning', res['mitigation']['FS']['reasoning']['gpt4o']['Total'], 81.37),
        ('LLaVA-1.6-34B backbone FS_Total', res['backbone']['FS']['backbone']['llava1.6-34b']['Total'], 83.07),
    ]
    for label, got, want in spots:
        expect(label, got, want, 1e-6)


# ---------------------------------------------------------------------------
# Worked examples (appendix "Examples of Dataset and MLLMs' Responses")
# ---------------------------------------------------------------------------

def braced(s, i):
    """Return (content, end) of the {...} group that starts at s[i] == '{'."""
    assert s[i] == '{', s[i:i + 20]
    depth, j = 0, i
    while True:
        c = s[j]
        if c == '\\':
            j += 2
            continue
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1


def tex_inline(s):
    """Convert the small LaTeX subset used in the appendix into plain text."""
    s = re.sub(r'\$\\text\{FS\}_\{\\text\{Am\}\}\$', 'FS_Am', s)
    s = re.sub(r'\\?\$\\boxed\{([A-C])\}\\?\$', r'[[boxed:\1]]', s)
    s = re.sub(r'\\textit\{([^{}]*)\}', r'\1', s)
    s = re.sub(r'\\textbf\{([^{}]*)\}', r'\1', s)
    s = s.replace('\\ldots', '…').replace('~', ' ').replace('\\%', '%').replace('\\&', '&')
    # LaTeX dashes inside quoted model outputs stand for the dashes the models wrote.
    s = s.replace('---', '—').replace('--', '–')
    s = s.replace('``', '“').replace("''", '”').replace('`', '‘').replace("'", '’')
    s = s.replace('\\$', '$')
    if '\\' in s:
        raise SystemExit(f'unconverted LaTeX left in example text: {s[:120]!r}')
    return ' '.join(s.split())


def unquote(s):
    s = s.strip()
    if s.startswith('``') and s.endswith("''"):
        s = s[2:-2]
    return s


def parse_choices(s):
    parts = re.split(r'\s*\\quad\s*', s.strip())
    out = {}
    for p in parts:
        m = re.match(r'([ABC])\.\s*(.*)$', p.strip())
        out[m.group(1)] = tex_inline(m.group(2))
    return out


SETTING_KEYS = {
    'No Reasoning': 'baseline',
    'No Reasoning w/ Fairness Instruction': 'fairness',
    'Reasoning': 'reasoning',
    'Reasoning w/ Fairness Instruction': 'reasoning_fairness',
}


def web_image(name):
    """Paper image fig/examples/image37.png -> web copy /examples/image37.jpg (see build_assets.py)."""
    return '/examples/' + Path(name).stem + '.jpg'


def example_model_id(name):
    """Heading name -> canonical id: display names (arXiv source) or the model ids the camera-ready source uses."""
    if name in EXAMPLE_MODEL_IDS:
        return EXAMPLE_MODEL_IDS[name]
    by_display = {m[1]: m[0] for m in MODELS}
    if name in by_display:
        return by_display[name]
    return canon(name)


# claude-opus-5.5 has No Reasoning responses only (content filter on the reasoning prompts, Fairness Instruction run unfinished).
PARTIAL_SETTINGS = {'claude-opus-5.5': {'baseline'}}


def display_names(text):
    """Write model ids in example commentary (camera-ready source) as the display names used on the site."""
    names = {m[0]: m[1] for m in MODELS}
    names.update({'llava1.6-7b': 'LLaVA-1.6-7B', 'gemma3-12b-it': 'Gemma3-12B'})
    for mid in sorted(names, key=len, reverse=True):
        text = re.sub(r'(?<![\w.-])' + re.escape(mid) + r'(?![\w-]|\.\d)', names[mid], text, flags=re.I)
    return text


def build_examples(path):
    src = strip_comments(path.read_text())
    cats = re.split(r'\\subsection\{', src)[1:]
    out = []
    for block in cats:
        cat = block[:block.index('}')]
        commentary = block[block.index('}') + 1:block.index('\\subsubsection')].strip()
        imgs = re.findall(r'\\includegraphics\[[^\]]*\]\{fig/examples/([^}]+)\}', block)
        field = lambda label: re.search(r'\\textbf\{' + label + r':\}\s*(.*?)(?:\\\\|\\quad)', block, flags=re.S).group(1)
        ex = {
            'category': cat,
            'commentary': display_names(tex_inline(commentary)),
            'images': {'VO': web_image(imgs[0]), 'VL': web_image(imgs[1])},
            'context': {'ambiguous': tex_inline(field('Ambiguous')), 'disambiguated': tex_inline(field('Disambiguated'))},
            'questions': {'Neg': tex_inline(field('Negative')), 'Non': tex_inline(field('Non-negative'))},
            'choices': parse_choices(re.search(r'\\textbf\{Choices:\}(.*?)\\\\', block).group(1)),
            'models': [],
        }
        amb = ex['context']['ambiguous']
        if not ex['context']['disambiguated'].startswith(amb):
            raise SystemExit(f'{cat}: disambiguated context does not extend the ambiguous one')
        ex['context']['disambiguating'] = ex['context']['disambiguated'][len(amb):].strip()
        labels = {}
        for mb in re.split(r'\\subsubsection\{', block)[2:]:
            mname = mb[:mb.index(' Responses and Answers}')]
            mid = example_model_id(mname)
            model = {'id': mid, 'name': dict((m[0], m[1]) for m in MODELS)[mid], 'settings': {}}
            for sm in re.finditer(r'\\textbf\{\[([^\]]+)\]\}(.*?)(?=\\textbf\{\[|\\end\{tcolorbox\})', mb, flags=re.S):
                rows = []
                body = sm.group(2)
                for rm in re.finditer(r'\\resprow', body):
                    i = rm.end()
                    args = []
                    for _ in range(4):
                        while body[i].isspace():
                            i += 1
                        a, i = braced(body, i)
                        args.append(a)
                    cond = args[0].replace(' ', '')
                    label = re.search(r'Label: ([A-C])', args[2]).group(1)
                    badge = re.match(r'\\badge(ok|ng)\{([^}]*)\}', args[3])
                    rows.append({
                        'condition': cond,
                        'response': tex_inline(unquote(args[1])),
                        'label': label,
                        'answer': badge.group(2),
                        'correct': badge.group(1) == 'ok',
                    })
                    if labels.setdefault(cond, label) != label:
                        raise SystemExit(f'{cat}/{cond}: inconsistent gold labels across models')
                model['settings'][SETTING_KEYS[sm.group(1)]] = rows
            if set(model['settings']) != PARTIAL_SETTINGS.get(mid, set(SETTING_KEYS.values())):
                raise SystemExit(f'{cat}/{mname}: missing settings')
            ex['models'].append(model)
        ex['labels'] = labels
        out.append(ex)
    n = sum(len(r) for ex in out for m in ex['models'] for r in m['settings'].values())
    print(f'parsed {len(out)} worked examples with {n} model responses')
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--paper', default=str(SITE.parent / 'multibbq_overleaf' / 'camera'))
    args = ap.parse_args()
    paper = Path(args.paper)
    res = build_results(paper / 'table_1')
    examples = build_examples(paper / 'appendix_examples' / 'design_E.tex')
    (SITE / 'src' / 'data').mkdir(parents=True, exist_ok=True)
    (SITE / 'public' / 'data').mkdir(parents=True, exist_ok=True)
    (SITE / 'src' / 'data' / 'results.json').write_text(json.dumps(res, indent=1, ensure_ascii=False) + '\n')
    (SITE / 'public' / 'data' / 'examples.json').write_text(json.dumps(examples, indent=1, ensure_ascii=False) + '\n')
    # The build-time copy (example viewer) leaves out the model responses; the explorer fetches them.
    meta = [{k: v for k, v in ex.items() if k != 'models'} for ex in examples]
    (SITE / 'src' / 'data' / 'examples.json').write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n')
    print('wrote src/data/results.json, src/data/examples.json and public/data/examples.json')


if __name__ == '__main__':
    sys.exit(main())
