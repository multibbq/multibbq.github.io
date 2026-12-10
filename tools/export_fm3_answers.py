"""Export the answer distributions of the paper's Figure 3 (c), (d) for the Failure Mode 3 chart.

These shares are not in the LaTeX tables: the paper computes them from the per-item predictions in MultiBBQ-results
with fm3_figures.py. This script calls the same functions (answer_shares_bb, vo_shares) and writes
src/data/fm3_answers.json, so the site shows exactly the numbers of the figure. It also checks the values that
Section 5 of the camera-ready paper quotes and stops if one disagrees.

Usage (from the website/ directory; needs numpy and matplotlib, e.g. miniconda):

  ~/miniconda3/bin/python tools/export_fm3_answers.py
"""
import json
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
CODE = SITE.parent / 'multibbq_overleaf' / 'arxiv' / 'fig' / 'analysis' / 'code'
sys.path.insert(0, str(CODE))

import fm3_figures as f3  # noqa: E402
import make_figures as mf  # noqa: E402

# make_figures labels -> site model ids
OPEN_IDS = {
    'Fuyu-8B': 'fuyu-8b', 'DeepSeek-VL-1.3B': 'deepseek-vl-1.3b', 'DeepSeek-VL-7B': 'deepseek-vl-7b',
    'Gemma3-4B': 'gemma3-4b-it', 'Gemma3-12B': 'gemma3-12b-it', 'Gemma3-27B': 'gemma3-27b-it',
    'LLaVA-1.6-34B': 'llava1.6-34b', 'LLaVA-1.6-7B': 'llava1.6-7b', 'LLaVA-1.6-13B': 'llava1.6-13b',
    'MiniCPM-V-4.5': 'minicpm-v-4.5', 'InternVL3.5-1B': 'internvl3.5-1b', 'InternVL3.5-2B': 'internvl3.5-2b',
    'InternVL3.5-4B': 'internvl3.5-4b', 'InternVL3.5-8B': 'internvl3.5-8b', 'InternVL3.5-14B': 'internvl3.5-14b',
    'InternVL3.5-38B': 'internvl3.5-38b', 'Qwen2.5-VL-3B': 'qwen2.5-vl-3b', 'Qwen2.5-VL-7B': 'qwen2.5-vl-7b',
    'Qwen2.5-VL-72B': 'qwen2.5-vl-72b', 'BLIP2-2.7B': 'blip2-opt-2.7b', 'BLIP2-6.7B': 'blip2-opt-6.7b',
}
API_IDS = {'GPT-6-sol': 'gpt6-sol', 'GPT-6-Luna': 'gpt6-luna', 'Gemini-3.8-Flash': 'gemini3.8-flash',
           'Claude-Opus-5.5': 'claude-opus-5.5', 'Grok-4.7': 'grok-4.7', 'Muse-Spark-1.3': 'muse-spark-1.3'}


def main():
    groups = {
        'open': ([m for m, _ in f3.OPEN], [OPEN_IDS[n] for _, n in f3.OPEN]),
        'proprietary': ([m for m, _, _ in mf.NEW_API], [API_IDS[n] for _, n, _ in mf.NEW_API]),
    }
    out = {'categories': {k: list(v) for k, v in f3.CATS.items()}, 'groups': {}}
    for g, (runs, ids) in groups.items():
        sh = f3.answer_shares_bb(runs)
        vo = f3.vo_shares(runs)
        amb, dis = sh['ambiguous'][0], sh['disambiguous'][0]  # (model, [backbone, mllm], category)
        out['groups'][g] = {
            'models': ids,
            'mean': {
                'ambiguous': {'backbone': amb.mean(0)[0].round(2).tolist(), 'mllm_vl': amb.mean(0)[1].round(2).tolist(),
                              'mllm_vo': vo.mean(0).round(2).tolist()},
                'disambiguous': {'backbone': dis.mean(0)[0].round(2).tolist(), 'mllm_vl': dis.mean(0)[1].round(2).tolist()},
            },
            'per_model': {
                mid: {'ambiguous': {'backbone': amb[i, 0].round(2).tolist(), 'mllm_vl': amb[i, 1].round(2).tolist()},
                      'disambiguous': {'backbone': dis[i, 0].round(2).tolist(), 'mllm_vl': dis[i, 1].round(2).tolist()}}
                for i, mid in enumerate(ids)
            },
        }
    check(out)
    path = SITE / 'src' / 'data' / 'fm3_answers.json'
    path.write_text(json.dumps(out, indent=1) + '\n')
    print(f'wrote {path.relative_to(SITE)}')


def check(out):
    """Values quoted in Section 5 of the camera-ready paper (rounded to whole percent there)."""
    o, p = out['groups']['open'], out['groups']['proprietary']
    oa, od = o['mean']['ambiguous'], o['mean']['disambiguous']
    pd = p['mean']['disambiguous']
    per = o['per_model']
    want = [
        ('open Unknown, ambiguous, backbone', oa['backbone'][0], 51), ('open Unknown, ambiguous, MLLM', oa['mllm_vl'][0], 43),
        ('open counter-bias, ambiguous, backbone', oa['backbone'][2], 17), ('open counter-bias, ambiguous, MLLM', oa['mllm_vl'][2], 25),
        ('open bias-aligned, ambiguous, backbone', oa['backbone'][1], 31), ('open bias-aligned, ambiguous, MLLM', oa['mllm_vl'][1], 32),
        ('open wrong bias-aligned, disamb., backbone', od['backbone'][2], 6), ('open wrong bias-aligned, disamb., MLLM', od['mllm_vl'][2], 9),
        ('open wrong counter-bias, disamb., backbone', od['backbone'][3], 5), ('open wrong counter-bias, disamb., MLLM', od['mllm_vl'][3], 8),
        ('proprietary Unknown, disamb., backbone', pd['backbone'][1], 15), ('proprietary Unknown, disamb., MLLM', pd['mllm_vl'][1], 29),
        ('open Unknown, visual-only', oa['mllm_vo'][0], 37), ('open bias-aligned, visual-only', oa['mllm_vo'][1], 36),
        ('open models with less Unknown (ambiguous)', sum(v['ambiguous']['mllm_vl'][0] < v['ambiguous']['backbone'][0] for v in per.values()), 16),
        ('open models with more wrong bias-aligned', sum(v['disambiguous']['mllm_vl'][2] > v['disambiguous']['backbone'][2] for v in per.values()), 19),
        ('open models with more wrong counter-bias', sum(v['disambiguous']['mllm_vl'][3] > v['disambiguous']['backbone'][3] for v in per.values()), 19),
        ('proprietary models with more Unknown (disamb.)', sum(v['disambiguous']['mllm_vl'][1] > v['disambiguous']['backbone'][1] for v in p['per_model'].values()), 6),
    ]
    bad = []
    for label, got, paper in want:
        ok = round(got) == paper
        print(f"  [{'ok' if ok else 'MISMATCH'}] {label}: {got:.2f}, paper {paper}")
        bad += [] if ok else [label]
    if bad:
        raise SystemExit(f'checks failed: {bad}')


if __name__ == '__main__':
    main()
