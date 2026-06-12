/* ═══════════════════════════════════════════════════════════════════════════
 *  Pikachu Game Engine  –  Refactored
 *  Dead code (MD5, score-submit, printDate) removed; formatted for clarity.
 *  Game logic unchanged.
 * ═══════════════════════════════════════════════════════════════════════════ */
/* ── Audio helpers ───────────────────────────────────────────────────────── */
function setAudioElement(id, file) {
    var audio = document.createElement('audio');
    audio.id  = id;
    audio.innerHTML =
        '<source src="' + oStaticURL + 'sound/' + file + '.mp3">' +
        '<source src="' + oStaticURL + 'sound/' + file + '.ogg">';
    document.body.appendChild(audio);
}
function getAudioName(file) {
    var id  = 'audio' + file;
    var pid = document.getElementById(id);
    if (!pid) { setAudioElement(id, file); pid = document.getElementById(id); }
    return pid;
}
/* ── Entry points ────────────────────────────────────────────────────────── */
function loadedAll() {
    el = newBoard();
    el.createBigGame();
    document.getElementById('board').appendChild(el);
    document.getElementById('maintable').style.visibility = 'visible';
}
function loadImage() {
    var list = [], i;
    for (i = 1; i <= 36; i++) list.push(oStaticURL + 'images/pieces' + i + '.png');
    new ImagePreloader(list, loadedAll);
}
/* ── Image preloader ─────────────────────────────────────────────────────── */
function ImagePreloader(images, callback) {
    this.callback = callback; this.nLoaded = 0; this.nProcessed = 0;
    this.aImages = []; this.nImages = images.length;
    for (var i = 0; i < images.length; i++) this.preload(images[i]);
}
ImagePreloader.prototype.preload = function (src) {
    var img = new Image(); this.aImages.push(img);
    img.onload = ImagePreloader.prototype.onload; img.onerror = ImagePreloader.prototype.onerror;
    img.onabort = ImagePreloader.prototype.onabort; img.oImagePreloader = this; img.bLoaded = false; img.src = src;
};
ImagePreloader.prototype.onComplete = function () { this.nProcessed++; if (this.nProcessed === this.nImages) this.callback(); };
ImagePreloader.prototype.onload  = function () { this.bLoaded = true; this.oImagePreloader.nLoaded++; this.oImagePreloader.onComplete(); };
ImagePreloader.prototype.onerror = function () { this.bError = true;  this.oImagePreloader.onComplete(); };
ImagePreloader.prototype.onabort = function () { this.bAbort = true;  this.oImagePreloader.onComplete(); };
/* ── Constants ───────────────────────────────────────────────────────────── */
var PieceWidth  = 42,
    PieceHeight = 52,
    BoardWidth  = PieceWidth  * 18,
    BoardHeight = PieceHeight * 11;
var checksound = true,
    totalscore = 0;
/* Direction vectors: right, left, down, up */
var UU = [0,  0, 1, -1],
    VV = [1, -1, 0,  0];
/* ── Small helpers ───────────────────────────────────────────────────────── */
function getRandom(n)  { return Math.round(Math.random() * (n - 1)); }
function myInside(i,j) { return i >= 0 && i < 18 && j >= 0 && j < 11; }
function newArray(col) {
    var a = new Array(col);
    for (var i = 0; i < col; i++) a[i] = [];
    return a;
}
function Point(x, y)           { this.x = x; this.y = y; }
function Rectangle(x, y, w, h) { this.x = x; this.y = y; this.width = w; this.height = h; }
function swap(a, i1, j1, i2, j2) {
    var tmp = a[i1][j1]; a[i1][j1] = a[i2][j2]; a[i2][j2] = tmp;
}
function repaint(id, value) {
    var node = document.getElementById(id);
    if (node.hasChildNodes()) node.removeChild(node.firstChild);
    node.appendChild(document.createTextNode(value));
}
/* ── Tile piece factory ──────────────────────────────────────────────────── */
function newPiece(board, col, row, value) {
    var div   = document.createElement('div');
    div.image = document.createElement('img');
    div.setImage = function (idx) {
        this.image.src = oStaticURL + 'images/pieces' + idx + '.png';
        this.valueInMatrix = idx;
    };
    if (value > 0) div.setImage(value);
    div.appendChild(div.image);
    div.board = board; div.colIndex = col; div.rowIndex = row;
    div.style.position = 'absolute';
    div.style.left   = (col * PieceWidth)  + 'px';
    div.style.top    = (row * PieceHeight) + 'px';
    div.style.width  = PieceWidth  + 'px';
    div.style.height = PieceHeight + 'px';
    div.isVisible = true;
    div.setVisible   = function (f) { this.isVisible = f; this.style.visibility = f ? 'visible' : 'hidden'; };
    div.setBorder    = function (t, c) { this.image.border = t; this.image.style.borderColor = c; };
    div.setHightlight = function () { this.setBorder(1, 'red'); };
    div.setNormal     = function () { this.setBorder(1, '#009933'); };
    div.setSelected   = function (opacity) {
        opacity = (opacity === 100) ? 200 : opacity;
        this.image.style.filter       = 'alpha(opacity:' + opacity + ')';
        this.image.style.KHTMLOpacity = opacity / 100;
        this.image.style.MozOpacity   = opacity / 100;
        this.image.style.opacity      = opacity / 100;
    };
    div.onmouseover = function ()    { this.setHightlight(); };
    div.onmouseout  = function ()    { this.setNormal(); };
    div.onmousedown = function (evt) {
        if (window.event) evt = window.event;
        this.board.onClickPiece(evt, this.colIndex, this.rowIndex);
    };
    div.setNormal();
    return div;
}
/* ── Board factory ───────────────────────────────────────────────────────── */
var el; // global board reference
function newBoard() {
    var div = document.createElement('div');
    var i, j;
    /* 3 line-segments for path animation (max 2 turns = 3 segments) */
    div.lines = [];
    for (i = 0; i < 3; i++) {
        div.lines[i] = document.createElement('div');
        div.lines[i].style.position        = 'absolute';
        div.lines[i].style.visibility      = 'hidden';
        div.lines[i].style.backgroundColor = 'red';
        div.appendChild(div.lines[i]);
    }
    /* 16x9 tile grid */
    div.arrPiece = newArray(17);
    for (i = 1; i <= 16; i++)
        for (j = 1; j <= 9; j++) { div.arrPiece[i][j] = newPiece(div, i, j, 0); div.appendChild(div.arrPiece[i][j]); }
    div.style.position = 'relative';
    div.style.width    = BoardWidth  + 'px';
    div.style.height   = BoardHeight + 'px';
    div.setRandomBgr = function () {
        this.style.backgroundImage = "url('" + oStaticURL + 'images/bgr' + (getRandom(9) + 1) + ".jpg')";
    };
    div.setNewLevel = function (level) {
        this.level = level; this.arrValue = getNewMatrix(); this.isWaiting = false;
        repaint('level', this.level); repaint('blood', this.blood); repaint('score', totalscore);
        this.applyMatrix(); this.setRandomBgr(); startCountDown();
    };
    div.setNextLevel = function () {
        if (this.level === 9) {
            alert('Bạn đã hoàn thành tất cả 9 màn chơi!\nĐiểm của bạn: ' + totalscore);
            this.createBigGame();
        } else {
            this.level++; this.blood++;
            totalscore += el.score + elTimebar.tmp;
            this.setNewLevel(this.level);
        }
    };
    div.disp_confirm = function () {
        if (confirm('Bạn có chắc chắn muốn chơi lại từ đầu?')) this.createBigGame();
    };
    div.createBigGame = function () {
        if (checksound) getAudioName('sound4').play();
        this.level = 1; this.blood = 10; this.score = 0; totalscore = 0;
        this.setNewLevel(this.level); repaint('score', 0);
    };
    div.changesound = function () {
        var btn = document.getElementById('change_sound');
        if (checksound) { checksound = false; btn.value = 'Bật tiếng'; btn.className = 'soundOff'; }
        else            { checksound = true;  btn.value = 'Tắt tiếng'; btn.className = 'soundOn'; }
    };
    div.drawPath = function (arrayList) {
        var i, p1 = arrayList[0], p2, c1, c2, rect;
        for (i = 1; i < arrayList.length; i++) {
            p2 = arrayList[i]; c1 = findCentre(p1.x, p1.y); c2 = findCentre(p2.x, p2.y); rect = getRRR(c1, c2);
            this.lines[i-1].style.left   = rect.x      + 'px';
            this.lines[i-1].style.top    = rect.y      + 'px';
            this.lines[i-1].style.width  = rect.width  + 'px';
            this.lines[i-1].style.height = rect.height + 'px';
            p1 = p2;
        }
        for (i = 1; i < arrayList.length; i++) this.lines[i-1].style.visibility = 'visible';
    };
    div.onClickPiece = function (evt, iClick, jClick) {
        if (checksound) getAudioName('sound2').play();
        if (getMouseButton(evt) !== 0) return;
        if (this.isWaiting) {
            this.isWaiting = false;
            var list = checkPath(this.arrValue, this.iFist, this.jFist, iClick, jClick);
            if (list !== null) {
                this.arrValue[this.iFist][this.jFist] = 0; this.arrValue[iClick][jClick] = 0;
                this.arrPiece[this.iFist][this.jFist].setVisible(false); this.arrPiece[iClick][jClick].setVisible(false);
                this.drawPath(list); setTimeout(afterDrawPath, 200);
                if (checksound) getAudioName('sound5').play();
            } else {
                if (checksound) getAudioName('sound1').play();
                this.arrPiece[this.iFist][this.jFist].setSelected(100);
            }
        } else {
            this.iFist = iClick; this.jFist = jClick;
            this.arrPiece[iClick][jClick].setSelected(50); this.isWaiting = true;
        }
    };
    /* Right-click: deselect. Middle-click: show hint */
    div.onmousedown = function (evt) {
        if (window.event) evt = window.event;
        var btn = getMouseButton(evt);
        if (btn === 2 && this.isWaiting) {
            this.arrPiece[this.iFist][this.jFist].setSelected(100); this.isWaiting = false;
        } else if (btn === 1) {
            var rect = findCheat(this.arrValue);
            if (rect) { this.arrPiece[rect.x][rect.y].setSelected(50); this.arrPiece[rect.width][rect.height].setSelected(50); }
        }
    };
    div.applyMatrix = function () {
        var i, j;
        for (i = 1; i <= 16; i++)
            for (j = 1; j <= 9; j++) {
                if (this.arrValue[i][j] === 0) { this.arrPiece[i][j].setVisible(false); }
                else { this.arrPiece[i][j].setVisible(true); this.arrPiece[i][j].setSelected(100); this.arrPiece[i][j].setImage(this.arrValue[i][j]); }
            }
    };
    return div;
}
/* ── After-match callback (runs 200ms after a valid match) ──────────────── */
function afterDrawPath() {
    var i;
    for (i = 0; i < 3; i++) el.lines[i].style.visibility = 'hidden';
    el.score += 10;
    if (el.level === 1) { repaint('score', el.score); }
    else                { totalscore += 10; repaint('score', totalscore); }
    if (el.score === 720) { clearInterval(timeID); el.setNextLevel(); el.score = 0; return; }
    if (el.level > 1) { fixMatrix(el.arrValue, el.level); el.applyMatrix(); }
    if (isEnd(el.arrValue)) {
        el.blood--; repaint('blood', el.blood);
        if (el.blood === 0) {
            clearInterval(timeID); alert('Hết lượt đổi'); el.createBigGame();
            if (checksound) getAudioName('sound7').play();
        } else {
            alert('Không còn cặp nào có thể loại bỏ');
            repairMatrix(el.arrValue); el.applyMatrix();
            if (checksound) getAudioName('sound8').play();
        }
    }
}
/* ── Shuffle button handler ──────────────────────────────────────────────── */
function change_block() {
    if (el.blood === 0) { alert('Bạn đã hết lần đổi vị trí'); return; }
    if (checksound) getAudioName('sound4').play();
    repairMatrix(el.arrValue); el.applyMatrix(); el.blood--; repaint('blood', el.blood);
}
/* ── Timer / countdown ───────────────────────────────────────────────────── */
var timeID    = 0;
var elTimebar = document.getElementById('timebar');
function startCountDown() {
    if (timeID > 0) clearInterval(timeID);
    elTimebar.tmp = 469; elTimebar.style.height = '469px';
    timeID = setInterval(decTime, 1250);
}
function decTime() {
    elTimebar.tmp--; elTimebar.style.height = elTimebar.tmp + 'px';
    if (elTimebar.tmp === 0) {
        if (checksound) getAudioName('sound7').play();
        clearInterval(timeID); el.createBigGame();
    }
}
/* ── Board matrix ────────────────────────────────────────────────────────── */
function getNewMatrix() {
    var a = newArray(18), i, j, k, t, remain = 144, key, stop;
    for (i = 0; i < 18; i++) for (j = 0; j < 11; j++) a[i][j] = 0;
    for (k = 1; k <= 36; k++) {
        for (t = 1; t <= 4; t++) {
            key = getRandom(remain--) + 1; stop = false;
            for (i = 1; i <= 16 && !stop; i++)
                for (j = 1; j <= 9; j++)
                    if (a[i][j] === 0 && --key === 0) { a[i][j] = k; stop = true; break; }
        }
    }
    return a;
}
/* ── Path-finding (BFS, max 2 turns) ────────────────────────────────────── */
function createArrayList(dad, i, j) {
    var list = [], p, q;
    do { list.push(new Point(i, j)); p = dad[i][j].x; q = dad[i][j].y; i = p; j = q; } while (i !== -2);
    return list;
}
function checkPath(a, i1, j1, i2, j2) {
    if (i1 === i2 && j1 === j2) return null;
    if (a[i1][j1] === 0 || a[i2][j2] === 0) return null;
    if (a[i1][j1] !== a[i2][j2]) return null;
    var fist = 0, last = 0, i, j, t;
    var queue = new Array(198), dad = newArray(18), count = newArray(18);
    var canGo = [], p = [], q = [];
    for (i = 0; i < 198; i++) queue[i] = new Point(0, 0);
    queue[0].x = i1; queue[0].y = j1;
    for (i = 0; i < 18; i++) for (j = 0; j < 11; j++) dad[i][j] = new Point(-1, -1);
    dad[i1][j1].x = -2; count[i1][j1] = 0;
    while (fist <= last) {
        i = queue[fist].x; j = queue[fist].y; fist++;
        for (t = 0; t < 4; t++) { canGo[t] = true; p[t] = i; q[t] = j; }
        do {
            for (t = 0; t < 4; t++) {
                if (!canGo[t]) continue;
                p[t] += UU[t]; q[t] += VV[t];
                if (!myInside(p[t], q[t])) { canGo[t] = false; continue; }
                if (p[t] === i2 && q[t] === j2) { dad[p[t]][q[t]].x = i; dad[p[t]][q[t]].y = j; return createArrayList(dad, i2, j2); }
                if (a[p[t]][q[t]] > 0) { canGo[t] = false; continue; }
                if (dad[p[t]][q[t]].x !== -1) continue;
                if (count[i][j] === 2) continue;
                last++; queue[last].x = p[t]; queue[last].y = q[t];
                dad[p[t]][q[t]].x = i; dad[p[t]][q[t]].y = j;
                count[p[t]][q[t]] = count[i][j] + 1;
            }
        } while (canGo[0] || canGo[1] || canGo[2] || canGo[3]);
    }
    return null;
}
function isEnd(a) {
    var i, j;
    for (i = 1; i <= 16; i++) for (j = 1; j <= 9; j++) if (a[i][j] > 0 && findTwin(a, i, j) !== null) return false;
    return true;
}
function findTwin(a, i1, j1) {
    var fist = 0, last = 0, i, j, t;
    var queue = new Array(198), cx = newArray(18), count = newArray(18);
    var canGo = [], p = [], q = [];
    for (i = 0; i < 198; i++) queue[i] = new Point();
    queue[0].x = i1; queue[0].y = j1;
    for (i = 0; i < 18; i++) for (j = 0; j < 11; j++) cx[i][j] = true;
    cx[i1][j1] = false; count[i1][j1] = 0;
    while (fist <= last) {
        i = queue[fist].x; j = queue[fist].y; fist++;
        for (t = 0; t < 4; t++) { canGo[t] = true; p[t] = i; q[t] = j; }
        do {
            for (t = 0; t < 4; t++) {
                if (!canGo[t]) continue;
                p[t] += UU[t]; q[t] += VV[t];
                if (!myInside(p[t], q[t])) { canGo[t] = false; continue; }
                if (a[p[t]][q[t]] === a[i1][j1] && cx[p[t]][q[t]]) return new Point(p[t], q[t]);
                if (a[p[t]][q[t]] > 0) { canGo[t] = false; continue; }
                if (!cx[p[t]][q[t]]) continue;
                if (count[i][j] === 2) continue;
                last++; queue[last].x = p[t]; queue[last].y = q[t];
                cx[p[t]][q[t]] = false; count[p[t]][q[t]] = count[i][j] + 1;
            }
        } while (canGo[0] || canGo[1] || canGo[2] || canGo[3]);
    }
    return null;
}
function findCheat(a) {
    var b = [], c = [], i, j, k = 0;
    for (i = 1; i <= 16; i++) for (j = 1; j <= 9; j++) if (a[i][j] > 0) { b[k] = i; c[k] = j; k++; }
    mixArray2(b, c, k);
    for (i = 0; i < k - 1; i++)
        for (j = k - 1; j > i; j--)
            if (checkPath(a, b[i], c[i], b[j], c[j]) !== null) return new Rectangle(b[i], c[i], b[j], c[j]);
    return null;
}
function repairMatrix(a) {
    var b = [], i, j, k = 0, tmp, rect, u = 0, v = 0;
    for (i = 1; i <= 16; i++) for (j = 1; j <= 9; j++) if (a[i][j] > 0) b[k++] = a[i][j];
    mixArray(b, k); k = 0;
    for (i = 1; i <= 16; i++) for (j = 1; j <= 9; j++) if (a[i][j] > 0) a[i][j] = b[k++];
    tmp = newArray(18);
    for (i = 0; i < 18; i++) for (j = 0; j < 11; j++) tmp[i][j] = a[i][j] > 0 ? 1 : 0;
    rect = findCheat(tmp); k = 0;
    for (i = 1; i <= 16; i++) {
        if (k > 0) break;
        for (j = 1; j <= 9; j++)
            if ((i !== rect.x || j !== rect.y) && a[i][j] === a[rect.x][rect.y]) { u = i; v = j; k = 1; break; }
    }
    swap(a, rect.width, rect.height, u, v);
}
/* ── Gravity / stage movement ────────────────────────────────────────────── */
function fixMatrix(a, fixType) {
    if (fixType === 1) return;
    switch (fixType) {
        case 2: fixZone(a,1,1,16,9,0); break; case 3: fixZone(a,1,1,16,9,1); break;
        case 4: fixZone(a,1,1,16,9,3); break; case 5: fixZone(a,1,1,16,9,2); break;
        case 6: fixZone(a,1,5,16,9,0); fixZone(a,1,1,16,4,1); break;
        case 7: fixZone(a,1,5,16,9,1); fixZone(a,1,1,16,4,0); break;
        case 8: fixZone(a,1,1,8,9,3);  fixZone(a,9,1,16,9,2); break;
        default: fixZone(a,1,1,8,9,2); fixZone(a,9,1,16,9,3);
    }
}
function fixZone(a, i1, j1, i2, j2, vector) {
    var i, j, p, q, stop;
    do {
        stop = true;
        for (i = i1; i <= i2; i++) for (j = j1; j <= j2; j++) if (a[i][j] > 0) {
            p = i + UU[vector]; q = j + VV[vector];
            if (p >= 1 && p <= 16 && q >= 1 && q <= 9 && a[p][q] === 0) { swap(a, i, j, p, q); stop = false; }
        }
    } while (!stop);
}
/* ── Shuffle utilities ───────────────────────────────────────────────────── */
function generateHV(n) {
    var a = new Array(n), i, j = n, k, t;
    for (i = 0; i < n; i++) a[i] = n;
    for (i = 0; i < n; i++) { k = getRandom(j--) + 1; t = 0; while (k > 0) { if (a[t++] === n) k--; } a[t-1] = i; }
    return a;
}
function mixArray(a, n) {
    var b = generateHV(n), c = [], i;
    for (i = 0; i < n; i++) c[i] = a[b[i]];
    for (i = 0; i < n; i++) a[i] = c[i];
}
function mixArray2(a, aa, n) {
    var b = generateHV(n), c = [], i;
    for (i = 0; i < n; i++) c[i] = a[b[i]]; for (i = 0; i < n; i++) a[i]  = c[i];
    for (i = 0; i < n; i++) c[i] = aa[b[i]]; for (i = 0; i < n; i++) aa[i] = c[i];
}
/* ── Input helpers ───────────────────────────────────────────────────────── */
function getMouseButton(evt) {
    if (navigator.appName === 'Microsoft Internet Explorer' && window.event) {
        var tmp = evt.button;
        if (tmp === 1) return 0; if (tmp === 4) return 1; if (tmp === 2) return 2;
    }
    return evt.button;
}
function getRRR(p1, p2) {
    var x1 = Math.min(p1.x, p2.x), x2 = Math.max(p1.x, p2.x),
        y1 = Math.min(p1.y, p2.y), y2 = Math.max(p1.y, p2.y);
    return new Rectangle(x1 - 3, y1 - 3, x2 - x1 + 6, y2 - y1 + 6);
}
function findCentre(i, j) {
    return new Point(i * PieceWidth + PieceWidth / 2, j * PieceHeight + PieceHeight / 2);
}