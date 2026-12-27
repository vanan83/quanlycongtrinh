// maytinh.js — máy tính bỏ túi trong app, cùng cách bấm và cùng kết quả với F6 PVA Calculator.
// Biểu thức giữ dạng chuỗi (buf) rồi tự phân tích, KHÔNG dùng eval. Khác F6: hàng nghìn cách bằng
// khoảng trắng (1 234,5) vì trong app này dấu chấm và dấu phẩy đều là dấu thập phân.
var MT = (function(){
  var SQ = '²', INV = '⁻', ROOT = '√', END = '0123456789.)' + SQ + INV;
  var S = { buf: '', fresh: false, error: false, msg: '', live: 0, expr: '', text: '0', hist: [] };

  function isD(c){ return c >= '0' && c <= '9' && c.length === 1; }
  function err(m){ var e = new Error(m); e.toan = true; return e; }

  /* ---------- đọc biểu thức ---------- */
  function tokens(s){
    var out = [], i = 0, prev = '';
    while (i < s.length){
      var c = s[i];
      if (isD(c) || c === '.'){
        var m = /^[\d.]+(?:[eE][+-]?\d+)?/.exec(s.slice(i))[0];
        if (m.split('.').length > 2 || m === '.') throw new Error('num');
        out.push(['num', Number(m)]); prev = 'num'; i += m.length; continue;
      }
      if ('+-*/'.indexOf(c) >= 0){
        if ((prev === '' || prev === 'op' || prev === 'lp') && c !== '*' && c !== '/'){ if (c === '-') out.push(['op', 'u-']); }
        else out.push(['op', c]);
        prev = 'op';
      } else if (c === '('){ out.push(['lp']); prev = 'lp'; }
      else if (c === ')'){ out.push(['rp']); prev = 'rp'; }
      else if (c === ROOT){
        if (prev === 'num' || prev === 'rp' || prev === 'post') throw new Error('sqrt');
        out.push(['op', 'sqrt']); prev = 'op';
      } else if (c === SQ || c === INV){
        if (prev !== 'num' && prev !== 'rp' && prev !== 'post') throw new Error('post');
        out.push(['post', c]); prev = 'post';
      } else throw new Error('char');
      i++;
    }
    return out;
  }
  function tinh(s){
    var P = { sqrt: 4, 'u-': 3, '*': 2, '/': 2, '+': 1, '-': 1 }, out = [], st = [], v = [];
    tokens(s).forEach(function(t){
      if (t[0] === 'num' || t[0] === 'post') out.push(t);
      else if (t[0] === 'lp') st.push(t);
      else if (t[0] === 'op'){
        var phai = t[1] === 'u-' || t[1] === 'sqrt';
        while (st.length && st[st.length-1][0] === 'op'){
          var p2 = P[st[st.length-1][1]];
          if (phai ? P[t[1]] < p2 : P[t[1]] <= p2) out.push(st.pop()); else break;
        }
        st.push(t);
      } else {
        while (st.length && st[st.length-1][0] !== 'lp') out.push(st.pop());
        if (!st.length) throw new Error('paren');
        st.pop();
      }
    });
    while (st.length){ if (st[st.length-1][0] === 'lp') throw new Error('paren'); out.push(st.pop()); }
    out.forEach(function(t){
      if (t[0] === 'num') return v.push(t[1]);
      var o = t[1], b, a;
      if (o === 'u-' || o === 'sqrt' || t[0] === 'post'){
        if (!v.length) throw new Error('op');
        a = v.pop();
        if (o === 'sqrt' && a < 0) throw err('Không thể căn số âm');
        if (o === INV && a === 0) throw err('Không thể chia cho 0');
        return v.push(o === 'u-' ? -a : o === 'sqrt' ? Math.sqrt(a) : o === SQ ? a * a : 1 / a);
      }
      if (v.length < 2) throw new Error('op');
      b = v.pop(); a = v.pop();
      if (o === '/' && b === 0) throw err('Không thể chia cho 0');
      v.push(o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : a / b);
    });
    if (v.length !== 1) throw new Error('expr');
    return v[0];
  }

  /* ---------- viết số ---------- */
  function mu(s){   // '1.5e+7' -> '1.5e+07' như Python
    return s.replace(/e([+-])(\d)$/, 'e$10$2');
  }
  function so12(x){   // tối đa 12 chữ số có nghĩa
    if (x === Math.floor(x) && Math.abs(x) < 1e16) return String(x === 0 ? 0 : x);
    if (!isFinite(x)) return String(x);
    var e = x.toExponential(11), n = Number(e.split('e')[1]);
    if (n < -4 || n >= 12) return mu(e.replace(/\.?0+e/, 'e'));
    return String(Number(x.toPrecision(12)));
  }
  function soLuu(x){   // nạp lại vào biểu thức: giữ đủ chính xác để 1/3 × 3 = 1
    if (x === Math.floor(x) && Math.abs(x) < 1e16) return String(x === 0 ? 0 : x);
    var s = so12(x);
    if (Number(s) === x) return s;
    var a = Math.abs(x);
    return a >= 1e16 || a < 1e-4 ? mu(x.toExponential()) : String(x);
  }
  function nhom(s){
    if (s === '') return '0';
    if (!isFinite(Number(s))) return 'Vượt quá giới hạn';
    var am = s[0] === '-', b = am ? s.slice(1) : s;
    if (/e/i.test(b)) return (am ? '−' : '') + b.replace('.', ',');
    var p = b.split('.');
    return (am ? '−' : '') + (p[0] || '0').replace(/\B(?=(\d{3})+$)/g, '\u00A0') + (p.length > 1 ? ',' + p[1] : '');
  }
  function hien(b){
    return b.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−').replace(/\./g, ',').replace(/⁻/g, '⁻¹');
  }

  /* ---------- phím ---------- */
  function duoi(){ var m = /[\d.]*$/.exec(S.buf); return [m.index, m[0]]; }
  function dem(c){ return S.buf.split(c).length - 1; }
  function dong(){ var n = dem('(') - dem(')'); return S.buf + (n > 0 ? new Array(n + 1).join(')') : ''); }
  function cuoi(){ return S.buf.slice(-1); }
  function xoaLoi(){ if (S.error){ S.buf = ''; S.error = S.fresh = false; } }
  function nhanNgam(){ if (S.buf && (')' + SQ + INV).indexOf(cuoi()) >= 0) S.buf += '*'; }
  function moi(){
    if (S.error){ S.expr = ''; S.text = S.msg; return; }
    S.expr = S.buf ? hien(S.buf) : '';
    try { S.live = S.buf ? tinh(dong()) : 0; S.text = nhom(so12(S.live)); }
    catch (e) {
      var seg = duoi()[1];
      S.text = e.toan || seg === '' || seg === '.' ? nhom(so12(S.live)) : nhom(seg);
    }
  }
  function dauGiaTri(){   // vị trí bắt đầu của giá trị đứng cuối biểu thức
    var i = S.buf.length, b = S.buf;
    while (i > 0 && (b[i-1] === SQ || b[i-1] === INV)) i--;
    if (!i) return -1;
    if (b[i-1] === ')'){
      var d = 0;
      while (i > 0){ i--; if (b[i] === ')') d++; else if (b[i] === '(' && --d === 0) break; }
      if (d) return -1;
      return i > 0 && b[i-1] === ROOT ? i - 1 : i;
    }
    if (!isD(b[i-1]) && b[i-1] !== '.') return -1;
    while (i > 0 && (isD(b[i-1]) || b[i-1] === '.')) i--;
    return i;
  }
  function hauTo(k){
    xoaLoi();
    if (S.fresh && S.buf[0] === '-') S.buf = '(' + S.buf + ')';
    S.fresh = false;
    if (!S.buf || END.indexOf(cuoi()) < 0) return;
    S.buf += k; moi();
  }
  function phim(k){
    var t, c, f;
    if (isD(k) || k === ','){
      xoaLoi();
      if (S.fresh){ S.buf = ''; S.fresh = false; }
      nhanNgam(); t = duoi();
      if (k === ','){ if (t[1].indexOf('.') >= 0) return; S.buf += t[1] ? '.' : '0.'; }
      else if (t[1] === '0') S.buf = S.buf.slice(0, t[0]) + k;
      else if (t[1].replace('.', '').length < 16) S.buf += k;
      return moi();
    }
    if (k === 'C'){ S.buf = ''; S.fresh = S.error = false; S.live = 0; return moi(); }
    if (k === '<'){
      if (S.error) return phim('C');
      S.buf = S.fresh ? '' : S.buf.slice(0, -1); S.fresh = false; return moi();
    }
    if (k === 'sq') return hauTo(SQ);
    if (k === 'inv') return hauTo(INV);
    if (k === '='){
      if (S.error || !S.buf) return;
      var bt = dong(), r;
      try { r = tinh(bt); if (!isFinite(r)) throw err('Vượt quá giới hạn'); }
      catch (e) { if (!e.toan) return; S.error = true; S.msg = e.message; return moi(); }
      S.buf = soLuu(r); S.fresh = true; S.live = r; S.expr = hien(bt) + ' ='; S.text = nhom(so12(r));
      S.hist.unshift({ e: S.expr, t: S.text, v: S.buf }); S.hist.length = Math.min(S.hist.length, 20);
      return;
    }
    xoaLoi(); f = S.fresh; S.fresh = false;
    if (k === 'sqrt'){
      if (f && S.buf) S.buf = ROOT + '(' + S.buf + ')';
      else if ((t = dauGiaTri()) < 0) S.buf += ROOT + '(';
      else { c = S.buf.slice(t); S.buf = S.buf.slice(0, t) + ROOT + (c[0] === '(' ? c : '(' + c + ')'); }
      return moi();
    }
    if ('+-*/'.indexOf(k) >= 0){
      c = cuoi();
      if (!c){ if (k === '-') S.buf = '-'; }
      else if ('+-*/'.indexOf(c) >= 0) S.buf = S.buf.slice(0, -1) + k;
      else if (c === '('){ if (k === '-') S.buf += '-'; }
      else S.buf += k;
      return moi();
    }
    if (k === '()' || k === '(' || k === ')'){
      c = cuoi(); t = !!c && END.indexOf(c) >= 0;
      var duoc = dem('(') > dem(')') && t;
      if (k === ')' && !duoc) return;
      S.buf += k !== '(' && duoc ? ')' : t ? '*(' : '(';
      return moi();
    }
    if (k === '±'){
      if (f && S.buf){ S.buf = S.buf[0] === '-' ? S.buf.slice(1) : '-' + S.buf; return moi(); }
      t = duoi(); if (t[1] === '' || t[1] === '.') return;
      c = S.buf.slice(0, t[0]);
      S.buf = /(^|[+\-*\/(])-$/.test(c) ? c.slice(0, -1) + t[1] : c + '-' + t[1];
      return moi();
    }
    if (k === '%'){
      if (f && S.buf){ S.buf = soLuu(Number(S.buf) / 100); return moi(); }
      t = duoi(); if (t[1] === '' || isNaN(Number(t[1]))) return;
      S.buf = S.buf.slice(0, t[0]) + so12(Number(t[1]) / 100);
      return moi();
    }
  }
  return { S: S, phim: phim, moi: moi, target: null };
})();

/* ==================================================== CỬA SỔ MÁY TÍNH */

function mtBox(){
  var box = document.getElementById('mtBox');
  if (box) return box;
  var K = [['√','sqrt','f','Căn bậc hai'],['x²','sq','f','Bình phương'],['1/x','inv','f','Nghịch đảo'],['⌫','<','g','Xóa lùi'],
    ['C','C','g','Xóa hết'],['( )','()','f w2','Mở / đóng ngoặc'],['%','%','f','Phần trăm'],
    ['7','7',''],['8','8',''],['9','9',''],['÷','/','b','Chia'],['4','4',''],['5','5',''],['6','6',''],['×','*','b','Nhân'],
    ['1','1',''],['2','2',''],['3','3',''],['−','-','b','Trừ'],['±','±','f','Đổi dấu'],['0','0',''],[',',',','','Dấu thập phân'],['+','+','b','Cộng']];
  box = document.createElement('div');
  box.id = 'mtBox'; box.tabIndex = -1; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Máy tính');
  box.innerHTML = '<div class="mth"><b><i class="ico i-calc"></i>Máy tính</b><button type="button" class="btn sm" onclick="mtHist()">Lịch sử</button>'
    + '<button type="button" class="mtx" onclick="mtClose()" aria-label="Đóng máy tính"><i class="ico i-x"></i></button></div>'
    + '<div class="mtl"><div id="mtE"></div><div id="mtR">0</div></div><div id="mtH"></div>'
    + '<div class="mtk">' + K.map(function(k){
        return '<button type="button" class="' + k[2] + '" data-k="' + esc(k[1]) + '"' + (k[3] ? ' title="' + k[3] + '" aria-label="' + k[3] + '"' : '') + '>' + k[0] + '</button>';
      }).join('') + '<button type="button" class="b w4" data-k="=" aria-label="Bằng">=</button></div>'
    + '<button type="button" class="btn primary" id="mtPut" onclick="mtPut()"></button>';
  document.getElementById('app').appendChild(box);
  box.querySelector('.mtk').addEventListener('click', function(e){
    var b = e.target.closest('[data-k]'); if (b) mtPhim(b.dataset.k);
  });
  box.addEventListener('pointerdown', function(e){   // giữ bàn phím ở máy tính, nút không cướp tiêu điểm
    if (e.target.closest('button')) return;
    var h = e.target.closest('.mth'); if (!h || window.innerWidth <= 700) return;
    var r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    function di(ev){
      box.style.left = Math.max(0, Math.min(window.innerWidth - r.width, ev.clientX - dx)) + 'px';
      box.style.top = Math.max(0, Math.min(window.innerHeight - 60, ev.clientY - dy)) + 'px';
      box.style.right = box.style.bottom = 'auto';
    }
    function tha(){ window.removeEventListener('pointermove', di); window.removeEventListener('pointerup', tha); window.removeEventListener('pointercancel', tha); }
    window.addEventListener('pointermove', di); window.addEventListener('pointerup', tha); window.addEventListener('pointercancel', tha);
  });
  box.addEventListener('keydown', mtKey);
  return box;
}

/** Bàn phím chỉ vào máy tính khi máy tính đang được chọn; đang gõ trong ô nhập thì không đụng tới. */
function mtKey(e){
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  var k = e.key, M = { '.': ',', 'Enter': '=', 'Backspace': '<', 'Delete': 'C', 'r': 'sqrt', 'q': 'sq', 'i': 'inv' };
  if (k === 'Escape'){
    if (MT.S.buf || MT.S.error) mtPhim('C'); else mtClose();
  } else {
    if (M[k] || M[k.toLowerCase()]) k = M[k] || M[k.toLowerCase()];
    else if (k.length !== 1 || '0123456789,+-*/()%='.indexOf(k) < 0) return;
    mtPhim(k);
  }
  e.preventDefault(); e.stopPropagation();
}

function mtPhim(k){ MT.phim(k); mtShow(); document.getElementById('mtBox').focus({ preventScroll: true }); }

function mtShow(){
  var e = document.getElementById('mtE'), r = document.getElementById('mtR'), n = MT.S.text.length, o = mtO();
  e.textContent = MT.S.expr; e.scrollLeft = e.scrollWidth;
  r.textContent = MT.S.text;
  r.style.fontSize = (n <= 11 ? 32 : n <= 15 ? 25 : 18) + 'px';
  var b = document.getElementById('mtPut');
  b.textContent = o ? 'Đưa kết quả vào ' + o.ten : 'Bấm vào ô Dài, Rộng để đưa kết quả vào';
  b.disabled = !o;
}

/** Ô số vừa chọn trong bảng tầng (bảng vẽ lại sau mỗi lần nhập nên nhớ theo dòng, cột). */
function mtO(){
  var t = MT.target, w = t && document.getElementById(t.w);
  var tr = w && w.querySelectorAll('tbody tr')[t.r], inp = tr && tr.cells[t.c].querySelector('input');
  if (!inp || !inp.offsetParent) return null;
  return { inp: inp, ten: ['', '', 'ô Dài', 'ô Rộng', 'ô Diện tích'][t.c] + ', dòng ' + (t.r + 1) };
}
document.addEventListener('focusin', function(e){
  var td = e.target.closest && e.target.tagName === 'INPUT' && e.target.closest('#tblArea tbody td, #fl_box tbody td');
  if (!td || td.cellIndex < 2 || td.cellIndex > 4) return;
  MT.target = { w: td.closest('#fl_box') ? 'fl_box' : 'tblArea', r: td.parentNode.sectionRowIndex, c: td.cellIndex };
  if (document.querySelector('#mtBox.on')) mtShow();
});

function mtPut(){
  if (MT.S.buf && !MT.S.fresh) MT.phim('=');
  mtShow();
  var o = mtO(), v = MT.S.live;
  if (!o || MT.S.error) return;
  if (!MT.S.fresh) return toast('Chưa có kết quả để đưa vào.', 'err');
  if (v < 0) return toast('Kết quả âm, không đưa vào ô kích thước được.', 'err');
  o.inp.value = v.toFixed(3).replace(/\.?0+$/, '').replace('.', ',');   // tới milimét
  var s = o.inp.value;
  o.inp.dispatchEvent(new Event('change', { bubbles: true }));
  toast('Đã đưa ' + s + ' vào ' + o.ten + '.', 'ok');
  mtShow();
}

function mtHist(){
  var h = document.getElementById('mtH');
  h.classList.toggle('on');
  h.innerHTML = MT.S.hist.length ? MT.S.hist.map(function(x, i){
    return '<button type="button" onclick="mtLai(' + i + ')"><span>' + esc(x.e) + '</span><b>' + esc(x.t) + '</b></button>';
  }).join('') : '<p class="hint">Chưa có phép tính nào.</p>';
}
function mtLai(i){
  var x = MT.S.hist[i];
  MT.S.error = false; MT.S.buf = x.v; MT.moi(); MT.S.fresh = true;
  document.getElementById('mtH').classList.remove('on');
  mtShow(); document.getElementById('mtBox').focus({ preventScroll: true });
}
function mtToggle(){
  var b = mtBox();
  if (b.classList.contains('on')) return mtClose();
  b.classList.add('on'); MT.moi && !MT.S.fresh && MT.moi(); mtShow();
  b.focus({ preventScroll: true });
}
function mtClose(){
  var b = document.getElementById('mtBox');
  if (b) b.classList.remove('on');
}
