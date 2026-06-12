/**
 * Pikachu Game Auto-Solver  –  Full port of run.py
 *
 * Equivalent to running Python with:
 *   --max-stages 9 --lookahead-depth 3 --beam-width 12 --branching 8
 *   --speed  →  #speedSlider in UI
 *
 * Architecture mirrors try_match_pairs_v2 + beam_search_root from run.py.
 */
(function () {
    'use strict';

    /* ═══ CONFIG  –  equivalent to Python CLI args ═══════════════════════════ */
    const CONFIG = {
        maxStages:      9,   // --max-stages
        lookaheadDepth: 20,   // --lookahead-depth
        beamWidth:      20,  // --beam-width
        branching:      20,   // --branching
        // speed → read from #speedSlider at runtime
    };

    /* ═══ Suppress window.alert while solving ════════════════════════════════ */
    const _origAlert = window.alert;
    window.alert = function (msg) {
        if (isSolving) { console.info('[Solver] alert suppressed:', msg); return; }
        _origAlert.apply(window, arguments);
    };

    /* ═══ Board constants ════════════════════════════════════════════════════ */
    const COLS = 16, ROWS = 9;      // tile area  (arrValue[1..16][1..9])
    const GCOLS = 18, GROWS = 11;   // full grid with 1-cell border

    function copyBoard(src) {
        const dst = [];
        for (let c = 0; c < GCOLS; c++) {
            dst[c] = [];
            for (let r = 0; r < GROWS; r++)
                dst[c][r] = (src[c] && src[c][r]) ? src[c][r] : 0;
        }
        return dst;
    }

    function countTiles(board) {
        let n = 0;
        for (let c = 1; c <= COLS; c++)
            for (let r = 1; r <= ROWS; r++)
                if (board[c] && board[c][r] > 0) n++;
        return n;
    }

    function buildCandidates(board) {
        const out = [];
        for (let c = 1; c <= COLS; c++)
            for (let r = 1; r <= ROWS; r++)
                if (board[c] && board[c][r] > 0)
                    out.push({ val: board[c][r], c, r });
        return out;
    }

    function groupByVal(cands) {
        const g = {};
        for (const t of cands) (g[t.val] = g[t.val] || []).push(t);
        for (const v of Object.keys(g)) if (g[v].length < 2) delete g[v];
        return g;
    }

    /* ═══ can_connect_k  –  0-1 BFS, port of Python can_connect() ═══════════ */
    const DC = [0, 0, 1, -1];   // dCol  (matches game UU[])
    const DR = [1, -1, 0, 0];   // dRow  (matches game VV[])

    function canConnect_k(board, c1, r1, c2, r2, maxTurns) {
        if (c1 === c2 && r1 === r2) return false;
        if (!board[c1] || !board[c1][r1] || !board[c2] || !board[c2][r2]) return false;
        if (board[c1][r1] !== board[c2][r2]) return false;

        const isPassable = (c, r) =>
            c >= 0 && c < GCOLS && r >= 0 && r < GROWS &&
            (board[c][r] === 0 || (c === c2 && r === r2));

        const visited = new Int16Array(GCOLS * GROWS * 4).fill(9999);
        const vKey = (c, r, d) => (c * GROWS + r) * 4 + d;
        const buckets = Array.from({ length: maxTurns + 2 }, () => []);

        for (let d = 0; d < 4; d++) {
            const nc = c1 + DC[d], nr = r1 + DR[d];
            if (isPassable(nc, nr)) {
                const k = vKey(nc, nr, d);
                if (visited[k] > 0) {
                    visited[k] = 0;
                    if (nc === c2 && nr === r2) return true;
                    buckets[0].push([nc, nr, d, 0]);
                }
            }
        }

        for (let t = 0; t <= maxTurns; t++) {
            const bkt = buckets[t];
            for (let qi = 0; qi < bkt.length; qi++) {
                const [c, r, d, turns] = bkt[qi];
                if (visited[vKey(c, r, d)] !== turns) continue;
                if (c === c2 && r === r2) return true;

                // Same direction (0-cost) → current bucket
                const nc0 = c + DC[d], nr0 = r + DR[d];
                if (isPassable(nc0, nr0)) {
                    const k = vKey(nc0, nr0, d);
                    if (visited[k] > turns) { visited[k] = turns; bkt.push([nc0, nr0, d, turns]); }
                }
                // Direction change (+1 turn) → next bucket
                if (turns + 1 <= maxTurns) {
                    for (let nd = 0; nd < 4; nd++) {
                        if (nd === d) continue;
                        const nc1 = c + DC[nd], nr1 = r + DR[nd];
                        if (isPassable(nc1, nr1)) {
                            const k = vKey(nc1, nr1, nd), nt = turns + 1;
                            if (visited[k] > nt) { visited[k] = nt; buckets[nt].push([nc1, nr1, nd, nt]); }
                        }
                    }
                }
            }
        }
        return false;
    }

    /* 2-turn: delegate to game's own checkPath for maximum speed */
    function canConnect2(board, c1, r1, c2, r2) {
        if (!board[c1] || !board[c1][r1] || !board[c2] || !board[c2][r2]) return false;
        if (board[c1][r1] !== board[c2][r2]) return false;
        return checkPath(board, c1, r1, c2, r2) !== null;
    }

    /* ═══ Feasible pair collection ═══════════════════════════════════════════ */

    function collectFeasiblePairs(board, maxTurns) {
        maxTurns = maxTurns || 2;
        const pairs = [];
        for (const tiles of Object.values(groupByVal(buildCandidates(board)))) {
            for (let i = 0; i < tiles.length; i++)
                for (let j = i + 1; j < tiles.length; j++) {
                    const a = tiles[i], b = tiles[j];
                    if (maxTurns === 2 ? canConnect2(board, a.c, a.r, b.c, b.r)
                                      : canConnect_k(board, a.c, a.r, b.c, b.r, maxTurns))
                        pairs.push([a, b]);
                }
        }
        return pairs;
    }

    function collectFeasiblePairsExcluding(board, excludeVal) {
        const cands = buildCandidates(board).filter(t => t.val !== excludeVal);
        const pairs = [];
        for (const tiles of Object.values(groupByVal(cands)))
            for (let i = 0; i < tiles.length; i++)
                for (let j = i + 1; j < tiles.length; j++) {
                    const a = tiles[i], b = tiles[j];
                    if (canConnect2(board, a.c, a.r, b.c, b.r)) pairs.push([a, b]);
                }
        return pairs;
    }

    /* ═══ apply_stage_movement  →  uses game's fixMatrix on a copy ═══════════ */
    function applyStageMovement(board, stage) {
        if (stage <= 1) return board;
        const nb = copyBoard(board);
        fixMatrix(nb, stage);
        return nb;
    }

    function simulateAfterRemoval(board, a, b, stage) {
        const nb = copyBoard(board);
        nb[a.c][a.r] = 0;
        nb[b.c][b.r] = 0;
        return applyStageMovement(nb, stage);
    }

    /* ═══ compute_new_pairs_created  –  port of Python ════════════════════════ */
    function pairKey(a, b) {
        const k1 = `${a.val},${a.c},${a.r}`, k2 = `${b.val},${b.c},${b.r}`;
        return k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1;
    }

    function computeNewPairsCreated(board, a, b, stage) {
        const removedVal = board[a.c][a.r];
        const beforeSet = new Set();
        for (const [pa, pb] of collectFeasiblePairsExcluding(board, removedVal))
            beforeSet.add(pairKey(pa, pb));
        const sim = simulateAfterRemoval(board, a, b, stage);
        let count = 0;
        for (const [pa, pb] of collectFeasiblePairsExcluding(sim, removedVal))
            if (!beforeSet.has(pairKey(pa, pb))) count++;
        return count;
    }

    /* ═══ compute_isolated_tile_penalty  –  port of Python ════════════════════ */
    function computeIsolatedTilePenalty(board, a, b) {
        const counts = {};
        for (let c = 1; c <= COLS; c++)
            for (let r = 1; r <= ROWS; r++) {
                const v = board[c] && board[c][r];
                if (v > 0 && !(c === a.c && r === a.r) && !(c === b.c && r === b.r))
                    counts[v] = (counts[v] || 0) + 1;
            }
        let odd = 0;
        for (const cnt of Object.values(counts)) if (cnt % 2 === 1) odd++;
        return 0.5 * odd;
    }

    /* ═══ score_pair  –  port of Python score_pair() ═════════════════════════ */
    function stageWeights(stage) {
        if (stage >= 2 && stage <= 5) return { wE: 5.0, wSA: 3.0, wBen: 2.0, wCtr: 0.0 };
        if (stage >= 6 && stage <= 9) return { wE: 1.0, wSA: 1.0, wBen: 2.0, wCtr: 2.0 };
        return { wE: 3.0, wSA: 1.5, wBen: 3.0, wCtr: 0.0 };
    }

    function scorePair(board, a, b, stage, newPairs, isoPenalty) {
        const dist = Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
        const proximity = Math.max(0, 10 - dist) / 10.0;
        const { wE, wSA, wBen, wCtr } = stageWeights(stage);
        let edgeBonus = 0, sameAxisBonus = 0, centreBonus = 0;

        if (stage === 2 || stage === 3) {
            sameAxisBonus = (a.c === b.c) ? 1.0 : 0.0;
            const colMin = {}, colMax = {};
            for (let c = 1; c <= COLS; c++)
                for (let r = 1; r <= ROWS; r++)
                    if (board[c] && board[c][r] > 0) {
                        if (colMin[c] === undefined || r < colMin[c]) colMin[c] = r;
                        if (colMax[c] === undefined || r > colMax[c]) colMax[c] = r;
                    }
            edgeBonus = stage === 2
                ? ((a.r === colMin[a.c] ? 1 : 0) + (b.r === colMin[b.c] ? 1 : 0)) / 2
                : ((a.r === colMax[a.c] ? 1 : 0) + (b.r === colMax[b.c] ? 1 : 0)) / 2;

        } else if (stage === 4 || stage === 5) {
            sameAxisBonus = (a.r === b.r) ? 1.0 : 0.0;
            const rowMin = {}, rowMax = {};
            for (let c = 1; c <= COLS; c++)
                for (let r = 1; r <= ROWS; r++)
                    if (board[c] && board[c][r] > 0) {
                        if (rowMin[r] === undefined || c < rowMin[r]) rowMin[r] = c;
                        if (rowMax[r] === undefined || c > rowMax[r]) rowMax[r] = c;
                    }
            edgeBonus = stage === 4
                ? ((a.c === rowMax[a.r] ? 1 : 0) + (b.c === rowMax[b.r] ? 1 : 0)) / 2
                : ((a.c === rowMin[a.r] ? 1 : 0) + (b.c === rowMin[b.r] ? 1 : 0)) / 2;

        } else if (stage >= 6 && stage <= 9) {
            let minR = ROWS, maxR = 1, minC = COLS, maxC = 1;
            for (let c = 1; c <= COLS; c++)
                for (let r = 1; r <= ROWS; r++)
                    if (board[c] && board[c][r] > 0) {
                        if (r < minR) minR = r; if (r > maxR) maxR = r;
                        if (c < minC) minC = c; if (c > maxC) maxC = c;
                    }
            const midR = (minR + maxR) / 2, midC = (minC + maxC) / 2;
            const maxRD = Math.max(maxR - minR, 1), maxCD = Math.max(maxC - minC, 1);
            if (stage === 6)
                centreBonus = 1.0 - (Math.abs(a.r-midR)+Math.abs(b.r-midR))/(2*maxRD);
            else if (stage === 7)
                centreBonus = (Math.abs(a.r-midR)+Math.abs(b.r-midR))/(2*maxRD);
            else if (stage === 8)
                centreBonus = 1.0 - (Math.abs(a.c-midC)+Math.abs(b.c-midC))/(2*maxCD);
            else
                centreBonus = (Math.abs(a.c-midC)+Math.abs(b.c-midC))/(2*maxCD);
        }

        return wBen*newPairs + 0.2*proximity + wE*edgeBonus
             + wSA*sameAxisBonus + wCtr*centreBonus - 8.0*isoPenalty;
    }

    function scorePairFast(board, a, b, stage) { return scorePair(board, a, b, stage, 0, 0); }

    /* ═══ rank_pairs_fast  (beam search planning – no expensive lookahead) ════ */
    function rankPairsFast(board, stage) {
        const ranked = collectFeasiblePairs(board, 2).map(([a, b]) => ({
            score: scorePairFast(board, a, b, stage), a, b
        }));
        ranked.sort((x, y) => y.score - x.score);
        return ranked;
    }

    /* ═══ rank_pairs  (full scoring for actual execution) ════════════════════ */
    function rankPairs(board, stage) {
        const ranked = collectFeasiblePairs(board, 2).map(([a, b]) => {
            try {
                const np = computeNewPairsCreated(board, a, b, stage);
                const ip = computeIsolatedTilePenalty(board, a, b);
                return { score: scorePair(board, a, b, stage, np, ip), a, b };
            } catch (_) {
                return { score: scorePairFast(board, a, b, stage), a, b };
            }
        });
        ranked.sort((x, y) => y.score - x.score);
        return ranked;
    }

    /* ═══ beam_search_root  –  port of Python beam_search_root() ════════════ */
    function beamSearchRoot(board, stage) {
        const { lookaheadDepth: depth, beamWidth, branching } = CONFIG;
        let states = [{ score: 0, board, moves: [] }];
        for (let d = 0; d < depth; d++) {
            const next = [];
            for (const { score: base, board: b0, moves } of states) {
                const ranked = rankPairsFast(b0, stage);
                if (!ranked.length) { next.push({ score: base, board: b0, moves }); continue; }
                for (const { score: ps, a, b } of ranked.slice(0, branching))
                    next.push({
                        score: base + ps,
                        board: simulateAfterRemoval(b0, a, b, stage),
                        moves: [...moves, [a, b]]
                    });
            }
            if (!next.length) break;
            next.sort((x, y) => y.score - x.score);
            states = next.slice(0, beamWidth);
        }
        if (!states.length) return [];
        return states.reduce((a, b) => a.score > b.score ? a : b).moves;
    }

    /* ═══ Solver state ════════════════════════════════════════════════════════ */
    let isSolving = false, solveTimer = null;

    function getSpeed() {
        const s = document.getElementById('speedSlider');
        if (!s) return 1.0;
        const v = parseFloat(s.value);
        return (isNaN(v) || v <= 0) ? 1.0 : Math.min(v, 10);
    }
    function updateSpeedLabel() {
        const s = document.getElementById('speedSlider'), l = document.getElementById('speedLabel');
        if (s && l) l.textContent = parseFloat(s.value).toFixed(1) + '×';
    }
    function setStatus(msg) { const e = document.getElementById('solverStatus'); if (e) e.textContent = msg; }
    function validateTile(board, t) { return board[t.c] && board[t.c][t.r] === t.val; }

    /* ═══ clickPair  ──────────────────────════════════════════════════════════
     * Sound fix: monkeypatch sound2.play to no-op for click 2 call only.
     * The game's onClickPiece then plays sound5/sound1 without interference.
     * ═══════════════════════════════════════════════════════════════════════ */
    function clickPair(a, b, onDone) {
        const speed  = getSpeed();
        const gap    = Math.max(80, Math.round(120 / speed));
        const stage  = (el && el.level) ? el.level : 1;
        const settle = Math.max(300, Math.round(500 / speed)) + (stage > 1 ? Math.round(250 / speed) : 0);

        // Deselect any stale tile
        if (el.isWaiting) {
            try { el.arrPiece[el.iFist][el.jFist].setSelected(100); } catch (_) {}
            el.isWaiting = false;
        }

        // Click 1: register tile A (no sound)
        el.iFist = a.c; el.jFist = a.r;
        try { el.arrPiece[a.c][a.r].setSelected(50); } catch (_) {}
        el.isWaiting = true;

        // Click 2: let game handle match; silence only sound2
        solveTimer = setTimeout(() => {
            if (!isSolving) return;
            const s2 = getAudioName('sound2');
            const orig = s2.play;
            s2.play = function () {};          // mute sound2 for this call
            try { el.onClickPiece({ button: 0 }, b.c, b.r); }
            finally { s2.play = orig; }        // restore immediately
            solveTimer = setTimeout(() => onDone(true), settle);
        }, gap);
    }

    /* ═══ step()  –  one solver iteration ════════════════════════════════════ */
    function step() {
        if (!isSolving) return;
        try {
            const board = el.arrValue;
            const stage = (el && el.level) ? el.level : 1;
            const tiles = countTiles(board);
            const speed = getSpeed();

            if (stage > CONFIG.maxStages) { setStatus(`Xong ${CONFIG.maxStages} màn!`); stopSolving(); return; }

            if (tiles === 0) {
                setStatus('Bảng sạch – chờ màn tiếp theo…');
                solveTimer = setTimeout(step, Math.round(1500 / speed));
                return;
            }

            const pairs2 = collectFeasiblePairs(board, 2);

            if (!pairs2.length) {
                // 3-turn fallback (Python zero_feasible_streak block)
                const pairs3 = collectFeasiblePairs(board, 3);
                if (pairs3.length) {
                    setStatus(`Màn ${stage}: 3-turn fallback (${pairs3.length} cặp)`);
                    const [a, b] = pairs3[0];
                    clickPair(a, b, () => { if (isSolving) solveTimer = setTimeout(step, 0); });
                    return;
                }
                setStatus('Không có cặp – xáo bài…');
                if (typeof isEnd === 'function' && isEnd(board)) {
                    if (el.blood > 0) {
                        if (typeof repairMatrix === 'function') { repairMatrix(el.arrValue); el.applyMatrix(); }
                        el.blood--;
                        repaint('blood', el.blood);
                        if (el.blood <= 0) { setStatus('Hết lượt đổi!'); stopSolving(); return; }
                        solveTimer = setTimeout(step, Math.round(800 / speed));
                    } else { setStatus('Game over!'); stopSolving(); }
                } else {
                    solveTimer = setTimeout(step, Math.round(600 / speed));
                }
                return;
            }

            setStatus(`Màn ${stage} · ${pairs2.length} cặp · ${tiles} ô`);

            // Beam search
            let sequence = [];
            if (tiles >= 20 && CONFIG.lookaheadDepth > 1)
                sequence = beamSearchRoot(board, stage);

            // Execute seq[0] if still valid on live board
            for (const [a, b] of sequence) {
                const live = el.arrValue;
                if (validateTile(live, a) && validateTile(live, b) && canConnect2(live, a.c, a.r, b.c, b.r)) {
                    clickPair(a, b, () => { if (isSolving) solveTimer = setTimeout(step, 0); });
                    return;
                }
                break; // seq[0] stale → fall through to greedy
            }

            // Greedy fallback with full rank_pairs scoring
            const ranked = rankPairs(board, stage);
            if (!ranked.length) { solveTimer = setTimeout(step, 200); return; }
            const { a, b } = ranked[0];
            const live = el.arrValue;
            if (validateTile(live, a) && validateTile(live, b))
                clickPair(a, b, () => { if (isSolving) solveTimer = setTimeout(step, 0); });
            else
                solveTimer = setTimeout(step, 200);

        } catch (err) {
            console.error('[Solver]', err);
            setStatus('Lỗi: ' + err.message);
            solveTimer = setTimeout(step, 1000);
        }
    }

    /* ═══ Public API ══════════════════════════════════════════════════════════ */
    function startSolving() {
        if (isSolving) return;
        isSolving = true;
        const btn = document.getElementById('solveBtn');
        if (btn) { btn.value = '■ Dừng'; btn.classList.add('solving'); }
        setStatus('Khởi động…');
        solveTimer = setTimeout(step, 300);
    }
    function stopSolving() {
        isSolving = false;
        if (solveTimer) { clearTimeout(solveTimer); solveTimer = null; }
        const btn = document.getElementById('solveBtn');
        if (btn) { btn.value = '▶ Play'; btn.classList.remove('solving'); }
        setStatus('');
    }
    window.toggleSolver = function () { if (isSolving) stopSolving(); else startSolving(); };
    window.PikachuSolver = { start: startSolving, stop: stopSolving, config: CONFIG };

    document.addEventListener('DOMContentLoaded', function () {
        const s = document.getElementById('speedSlider');
        if (s) { s.addEventListener('input', updateSpeedLabel); updateSpeedLabel(); }
    });
    (function () {
        const s = document.getElementById('speedSlider');
        if (s) { s.addEventListener('input', updateSpeedLabel); updateSpeedLabel(); }
    })();

})();
