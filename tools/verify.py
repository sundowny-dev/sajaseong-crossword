#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""사자성어 십자말퍼즐 데이터 검증 스크립트.

data/puzzles.json 의 모든 스테이지를 아래 규칙으로 검사한다.
 1. 구조: 스테이지 수(>=8), 각 스테이지 rows/cols 7~9, 단어 4~6개
 2. 한글 4글자(완성형 한글 음절), 정체 한자 4글자, 힌트·예문 존재, 힌트에 정답 노출 금지
 3. 스테이지 안/스테이지 간 사자성어 중복 없음
 4. 모든 단어가 판 안에 들어오고, 교차 칸의 한글 글자가 정확히 일치
 5. 같은 방향 단어끼리 겹치지 않음, 두 단어가 두 칸 이상 겹치지 않음
 6. 가로/세로로 연속된 2칸 이상의 모든 글자 줄이 정확히 배치된 단어 하나와 일치
    (의도하지 않은 인접 글자 조합·오류·더미 연결 없음)
 7. 모든 단어가 최소 1개 이상 다른 단어와 교차, 교차 그래프가 단일 컴포넌트

실행: python3 tools/verify.py [puzzles.json 경로]
"""
import json
import os
import sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PATH = os.path.join(HERE, '..', 'data', 'puzzles.json')

PASS = 0
FAIL = 0
FAILS = []


def check(cond, msg):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        FAILS.append(msg)
    return cond


def is_hangul_syllable(ch):
    return '\uac00' <= ch <= '\ud7a3'


def is_cjk(ch):
    return '\u4e00' <= ch <= '\u9fff' or '\u3400' <= ch <= '\u4dbf' or '\uf900' <= ch <= '\ufaff'


def word_cells(w):
    dr = 1 if w['dir'] == 'down' else 0
    dc = 1 if w['dir'] == 'across' else 0
    return [(w['row'] + dr * k, w['col'] + dc * k) for k in range(len(w['answer']))]


def verify(data):
    check(isinstance(data, dict), 'root must be an object')
    stages = data.get('stages', [])
    check(isinstance(stages, list) and len(stages) >= 8, f'need >= 8 stages, got {len(stages)}')

    seen_global = {}
    total_words = 0

    for si, st in enumerate(stages):
        tag = f"stage[{si}]"
        sid = st.get('id')
        R, C = st.get('rows'), st.get('cols')
        words = st.get('words', [])
        check(isinstance(sid, int), f'{tag}: id must be int')
        check(isinstance(R, int) and isinstance(C, int), f'{tag}: rows/cols must be int')
        check(isinstance(R, int) and 7 <= R <= 9, f'{tag}: rows {R} not in 7..9')
        check(isinstance(C, int) and 7 <= C <= 9, f'{tag}: cols {C} not in 7..9')
        check(bool(st.get('level')), f'{tag}: level missing')
        check(bool(st.get('title')), f'{tag}: title missing')
        check(4 <= len(words) <= 6, f'{tag}: word count {len(words)} not in 4..6')

        local = set()
        occupied = {}      # (r,c) -> [(word_index, char)]
        runs = set()       # (text, r, c, dir)
        for wi, w in enumerate(words):
            wt = f'{tag}.words[{wi}] {w.get("answer")}'
            ans = w.get('answer', '')
            hanja = w.get('hanja', '')
            hint = w.get('hint', '')
            example = w.get('example', '')
            check(len(ans) == 4 and all(is_hangul_syllable(ch) for ch in ans), f'{wt}: answer must be 4 Hangul syllables')
            check(len(hanja) == 4 and all(is_cjk(ch) for ch in hanja), f'{wt}: hanja must be 4 CJK ideographs')
            check(len(hint.strip()) > 0 and len(hint) <= 70, f'{wt}: hint length {len(hint)} invalid')
            check(ans not in hint, f'{wt}: hint leaks the answer')
            check(len(example.strip()) > 0 and ans in example, f'{wt}: example missing or does not use the answer')
            check(w.get('dir') in ('across', 'down'), f'{wt}: bad dir {w.get("dir")}')
            check(isinstance(w.get('row'), int) and isinstance(w.get('col'), int), f'{wt}: row/col must be int')
            check(ans not in local, f'{wt}: duplicate word inside stage')
            local.add(ans)
            if ans in seen_global:
                check(False, f'{wt}: duplicate word across stages (also in stage {seen_global[ans]})')
            else:
                seen_global[ans] = sid
                check(True, f'{wt}: globally unique')
            total_words += 1

            cells = word_cells(w)
            inside = all(0 <= r < R and 0 <= c < C for r, c in cells)
            check(inside, f'{wt}: word goes out of {R}x{C} board: {cells}')
            if inside:
                for k, (r, c) in enumerate(cells):
                    occupied.setdefault((r, c), []).append((wi, ans[k]))

        n = len(words)
        # 4. 교차 글자 일치 / 5. 겹침 규칙
        for cell, owners in occupied.items():
            chars = {ch for _, ch in owners}
            check(len(chars) == 1, f'{tag} cell {cell}: crossing letters disagree {owners}')
            if len(owners) > 1:
                check(len(owners) == 2, f'{tag} cell {cell}: more than two words share a cell {owners}')
                if len(owners) == 2:
                    d0 = words[owners[0][0]]['dir']
                    d1 = words[owners[1][0]]['dir']
                    check(d0 != d1, f'{tag} cell {cell}: same-direction overlap {owners}')

        # 단어 쌍이 두 칸 이상 겹치는지
        pair_cells = defaultdict(list)
        for cell, owners in occupied.items():
            if len(owners) >= 2:
                a, b = sorted((owners[0][0], owners[1][0]))
                pair_cells[(a, b)].append(cell)
        for (a, b), cl in pair_cells.items():
            check(len(cl) == 1, f'{tag}: words {words[a]["answer"]} & {words[b]["answer"]} share {len(cl)} cells')

        # 6. 가로/세로 연속 줄 == 단어 집합
        grid = {}
        for (r, c), owners in occupied.items():
            grid[(r, c)] = owners[0][1]
        for r in range(R):
            c = 0
            while c < C:
                if (r, c) in grid:
                    s = c
                    while c < C and (r, c) in grid:
                        c += 1
                    if c - s >= 2:
                        runs.add((''.join(grid[(r, x)] for x in range(s, c)), r, s, 'across'))
                else:
                    c += 1
        for c in range(C):
            r = 0
            while r < R:
                if (r, c) in grid:
                    s = r
                    while r < R and (r, c) in grid:
                        r += 1
                    if r - s >= 2:
                        runs.add((''.join(grid[(x, c)] for x in range(s, r)), s, c, 'down'))
                else:
                    r += 1
        placed = {(w['answer'], w['row'], w['col'], w['dir']) for w in words}
        extra = runs - placed
        missing = placed - runs
        check(not extra, f'{tag}: unintended runs / adjacency: {sorted(extra)}')
        check(not missing, f'{tag}: placed words missing from runs: {sorted(missing)}')
        if not extra and not missing:
            check(True, f'{tag}: all horizontal/vertical runs match placed words exactly')

        # 7. 교차 연결성
        adj = defaultdict(set)
        for (a, b) in pair_cells:
            adj[a].add(b)
            adj[b].add(a)
        if n > 1:
            for i in range(n):
                check(len(adj[i]) >= 1, f'{tag}: word {words[i]["answer"]} crosses nothing')
            seen = {0}
            stack = [0]
            while stack:
                u = stack.pop()
                for v in adj[u]:
                    if v not in seen:
                        seen.add(v)
                        stack.append(v)
            check(len(seen) == n, f'{tag}: crossing graph not a single component ({len(seen)}/{n})')
        crossings = sum(1 for cell, owners in occupied.items() if len(owners) >= 2)
        filled = len(occupied)
        print(f'  스테이지 {sid} [{st.get("level")}] {st.get("title")}: {R}x{C}, 단어 {n}개, 교차 {crossings}곳, 채운 칸 {filled}/{R*C}')
        for r in range(R):
            print('    ' + ' '.join(grid.get((r, c), '·') for c in range(C)))
        print('    ' + ', '.join(f'{w["answer"]}({w["hanja"]})' for w in words))

    print(f'\n총 {len(stages)}개 스테이지 / 사자성어 {total_words}개 (중복 없음: {len(seen_global) == total_words})')

    # 스테이지 간 난이도 단계 존재 확인
    levels = [st.get('level') for st in stages]
    for lv in ('입문', '초중급', '심화'):
        check(lv in levels, f'level "{lv}" has no stage')


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PATH
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    print(f'검증 파일: {os.path.abspath(path)}')
    verify(data)
    print(f'\n결과: {PASS} PASS / {FAIL} FAIL')
    if FAIL:
        print('실패 항목:')
        for m in FAILS:
            print('  -', m)
        sys.exit(1)
    print('전체 검증 통과 (100% PASS)')


if __name__ == '__main__':
    main()
