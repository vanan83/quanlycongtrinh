/* =========================================================================
   PVA Design Office (Quản lý công trình) — giao diện (GitHub Pages), máy chủ là Apps Script (js/config.js).
   Toàn bộ dữ liệu nạp một lần qua apiLoad(); mọi thống kê tính tại đây cho
   nhanh, chỉ khi thêm/sửa/xóa mới gọi ngược lên server.
   Công thức và cách tính giữ nguyên như bản desktop Python.
   ========================================================================= */

var DB = { partners: [], projects: [], advances: [], floors: [], settings: {} };
var TODAY = '';
var CLOCK_OFF = 0;                // giờ máy chủ trừ giờ máy tính (ms), đo lại mỗi lần tải dữ liệu
var DAY_LOADED = '';              // ngày Việt Nam lúc tải dữ liệu gần nhất
var RANGE = null;                 // [dfrom, dto] hoặc null = toàn bộ
var SEL = {};                     // id đang chọn của từng bảng
var DEBT_SEL = [];                // công nợ cho chọn nhiều dòng
var SORT = {};                    // trạng thái sắp xếp từng bảng
var AREA_ROWS = [];               // bảng tính diện tích dùng riêng
var TOKEN = '';                   // mã phiên đăng nhập — gửi kèm mọi lệnh gọi server
var ME = null;                    // { username, name, title, role: 'admin'|'staff', owner }
var ARISING_OK = {};              // { project_id: tổng phát sinh đã duyệt }
var VERSION = '2026.12.30-3';     // đặt trùng CACHE trong sw.js và APP_VER trong Code.gs
var SERVER_ON = typeof APP_URL === 'string' && /^https:\/\/script\.google\.com\/.+\/exec$/.test(APP_URL)
                && APP_URL.indexOf('DAN_MA') < 0;
// Ghi nhớ đăng nhập 60 ngày trên máy này (token do máy chủ ký, hết hạn tự đăng nhập lại).
function lsGet(k){ try { return localStorage.getItem('qlct.' + k) || ''; } catch (e) { return ''; } }
function lsSet(k, v){ try { if (v) localStorage.setItem('qlct.' + k, v); else localStorage.removeItem('qlct.' + k); } catch (e) {} }
/**
 * Ghi nhớ đăng nhập: tích -> lưu phiên ở localStorage (mở lại app không phải đăng nhập, tối đa 60 ngày);
 * không tích -> chỉ lưu sessionStorage (đóng app / trình duyệt là mất, lần sau phải đăng nhập lại).
 * Không lưu mật khẩu trong app — chỉ lưu mã phiên do máy chủ cấp.
 */
function ssGet(k){ try { return sessionStorage.getItem('qlct.' + k) || ''; } catch (e) { return ''; } }
function ssSet(k, v){ try { if (v) sessionStorage.setItem('qlct.' + k, v); else sessionStorage.removeItem('qlct.' + k); } catch (e) {} }
function saveToken(t){
  var remember = lsGet('remember') !== '0';
  lsSet('token', remember ? t : '');
  ssSet('token', remember ? '' : t);
}
TOKEN = lsGet('token') || ssGet('token');

function isAdmin(){ return !!ME && ME.role === 'admin'; }


/* ==================================================== TIỆN ÍCH SỐ / NGÀY */

function num(v){ var n = Number(v); return isNaN(n) || v === '' || v === null ? 0 : n; }

function money(v){ return Math.round(num(v)).toLocaleString('de-DE') + ' đ'; }

/** Màu thẻ số liệu: bằng 0 thì xám, chỉ có số thật mới tô màu theo ý nghĩa. */
function cardTone(cls, v){ return 'card ' + (Math.round(num(v)) ? cls : 'zero'); }
/** Số tiền trong bảng: 0 thì in mờ cho số thật nổi lên. */
function moneyDim(v){ return Math.round(num(v)) ? moneyPlain(v) : '<span class="z0">0</span>'; }
function moneyPlain(v){ return Math.round(num(v)).toLocaleString('de-DE'); }

/**
 * Đọc số có phần lẻ (diện tích, dài, rộng, hệ số, %). Mỗi máy một kiểu bàn phím nên dấu chấm và dấu phẩy
 * ĐỀU là dấu thập phân: '1320.5' = '1320,5'; '1.250' = 1,25. App vì thế không hiện dấu chấm hàng nghìn ở diện tích.
 * Có cả hai dấu ('1.320,5' / '1,320.5'): dấu đứng sau là thập phân. Một dấu lặp lại ('1.250.000'): hàng nghìn.
 */
function docSo(s){
  s = String(s === null || s === undefined ? '' : s).replace(/\s/g, '');
  if (!s) return 0;
  var dot = s.lastIndexOf('.'), com = s.lastIndexOf(',');
  if (dot >= 0 && com >= 0) s = dot > com ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  else if (s.indexOf('.') !== dot || s.indexOf(',') !== com) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  return num(s);
}

/** Đọc số tiền (đồng, số nguyên; 1–2 chữ số sau dấu cuối là phần lẻ, bỏ đi): chịu được '10.000.000', '10,000,000', '10 000 000 đ'. */
function docTien(s){
  s = String(s === null || s === undefined ? '' : s).trim();
  if (typeof arguments[0] === 'number') return Math.round(arguments[0]);
  var neg = /^[-−]/.test(s);
  s = s.replace(/[.,]\d{1,2}(?=\D*$)/, '').replace(/[^\d]/g, '');
  return s ? (neg ? -1 : 1) * Number(s) : 0;
}

/** Tiền gõ nhanh ở trang Thu - Chi: 500k, 500000, 500.000, 1tr5, 1,5 triệu… Không hiểu hoặc dưới 1.000 đ thì trả 0. */
function docTienK(s){
  s = String(s === null || s === undefined ? '' : s).normalize('NFC').toLowerCase().replace(/\s/g, '')
    .replace(/(vnđ|vnd|đồng|đ)$/, '').replace(/(nghìn|nghin|ngàn|ngan)$/, 'k').replace(/triệu|trieu/, 'tr');
  var so = function(t){   // '1.500' là 1500; '1,5' là 1.5
    return /^\d{1,3}([.,]\d{3})+$/.test(t) ? Number(t.replace(/[.,]/g, '')) : Number(t.replace(',', '.'));
  };
  var v = 0, m;
  if (/^\d+$/.test(s) || /^\d{1,3}([.,]\d{3})+$/.test(s)) v = so(s);
  else if ((m = s.match(/^(\d+(?:[.,]\d+)*)k$/))) v = so(m[1]) * 1e3;
  else if ((m = s.match(/^(\d+(?:[.,]\d+)?)tr$/))) v = Number(m[1].replace(',', '.')) * 1e6;
  else if ((m = s.match(/^(\d+)tr(?:(\d{1,3})|(\d{3})k)$/))) v = m[1] * 1e6 + Number(((m[2] || m[3]) + '00').slice(0, 3)) * 1e3;
  v = Math.round(v);
  return v >= 1000 && v <= 1e10 ? v : 0;
}

/** Diện tích: dấu phẩy thập phân, KHÔNG chấm hàng nghìn (1320,5) — để số hiện ra gõ lại vẫn đúng. */
function dienTichVn(v){
  return num(v).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
}

function heSoVn(v){
  var s = num(v).toFixed(3).replace(/0+$/,'').replace(/\.$/,'');
  return s.replace('.', ',');
}

function shortMoney(v){
  var a = Math.abs(num(v));
  if (a >= 1e9) return (num(v)/1e9).toFixed(1).replace(/\.0$/,'') + ' tỷ';
  if (a >= 1e6) return Math.round(num(v)/1e6) + ' tr';
  if (a >= 1e3) return Math.round(num(v)/1e3) + ' K';
  return String(Math.round(num(v)));
}

function vn(iso){
  if (!iso) return '';
  var s = String(iso).slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return s.slice(8,10) + '/' + s.slice(5,7) + '/' + s.slice(0,4);
}

function addDays(iso, n){
  var d = new Date((iso || TODAY) + 'T00:00:00');
  d.setDate(d.getDate() + n);
  // Lấy ngày theo giờ máy (không dùng toISOString: đổi sang UTC làm lùi 1 ngày ở múi giờ Việt Nam)
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function esc(s){
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}


/* ==================================================== CẦU NỐI SERVER */

/**
 * Gọi 1 chức năng của máy chủ Apps Script. POST dạng text/plain (không phát sinh
 * "preflight" CORS), thân {fn, args, token}; máy chủ trả {ok, data} hoặc {ok:false, error, session}.
 */
function call(fn, args){
  if (!SERVER_ON) return Promise.reject(new Error('Chưa cấu hình máy chủ: dán link /exec vào js/config.js.'));
  var stopBusy = busyStart();
  var ctl = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = setTimeout(function(){ if (ctl) ctl.abort(); }, 60000);
  var body = JSON.stringify({ fn: fn, args: args || [], token: fn === 'apiLogin' ? '' : TOKEN });
  return fetch(APP_URL, { method: 'POST', body: body, signal: ctl ? ctl.signal : undefined })
    .catch(function(){
      throw new Error(navigator.onLine === false ? 'Đang mất mạng. Thử lại khi có mạng.'
                                                 : 'Không kết nối được máy chủ. Thử lại sau.');
    })
    .then(function(res){
      return res.json().catch(function(){
        throw new Error('Máy chủ trả về dữ liệu lạ. Kiểm tra link Web App và quyền "Bất kỳ ai".');
      });
    })
    .then(function(j){
      if (!j.ok){
        var e = new Error(j.error || 'Lỗi máy chủ.');
        if (j.session && String(e.message).indexOf('AUTH:') < 0) e.message = 'AUTH: ' + e.message;
        throw e;
      }
      return j.data;
    })
    .then(function(r){ done(); return r; }, function(e){
      done();
      if (isAuthErr(e)) showLogin(errText(e));
      throw e;
    });
  function done(){ clearTimeout(timer); stopBusy(); }
}

/**
 * Báo "đang chờ máy chủ" cho đỡ sốt ruột:
 *   - thanh chạy trên đầu trang (chạy dần tới ~90%, xong thì chạy hết 100% rồi ẩn);
 *   - nút vừa bấm hiện vòng quay và tạm khóa (khỏi bấm lặp);
 *   - chờ quá 0,8 giây: hiện ô "⏳ Đang xử lý… N giây" ở dưới màn hình.
 */
var BUSY = { n: 0, t0: 0, tick: null, pill: null };
function busyStart(){
  var btn = document.activeElement;
  if (!(btn && (btn.tagName === 'BUTTON' || /btn/.test(btn.className || '')) && !btn.disabled)) btn = null;
  if (btn){ btn.classList.add('loading'); btn.disabled = true; }
  if (BUSY.n++ === 0){
    BUSY.t0 = Date.now();
    var bar = document.getElementById('busy');
    bar.classList.remove('done'); bar.style.width = '0'; void bar.offsetWidth; bar.classList.add('on');
    var w = 8; bar.style.width = w + '%';
    clearInterval(BUSY.grow);
    BUSY.grow = setInterval(function(){ w += (92 - w) * 0.07; bar.style.width = w.toFixed(1) + '%'; }, 300);   // chạy dần tới ~92%
    document.body.classList.add('is-busy');
    BUSY.pill = setTimeout(function(){
      var p = document.getElementById('busyPill'), t = document.getElementById('busyText');
      var upd = function(){
        var s = Math.round((Date.now() - BUSY.t0) / 1000);
        t.textContent = 'Đang xử lý…' + (s >= 2 ? ' ' + s + ' giây' : '') + (s >= 15 ? ' (máy chủ đang làm việc nặng, vui lòng đợi)' : '');
      };
      upd(); p.classList.add('on');
      BUSY.tick = setInterval(upd, 1000);
    }, 800);
  }
  var stopped = false;
  return function(){
    if (stopped) return; stopped = true;
    if (btn){ btn.classList.remove('loading'); btn.disabled = false; }
    if (--BUSY.n > 0) return;
    BUSY.n = 0;
    clearTimeout(BUSY.pill); clearInterval(BUSY.tick);
    document.getElementById('busyPill').classList.remove('on');
    document.body.classList.remove('is-busy');
    var bar = document.getElementById('busy');
    clearInterval(BUSY.grow);
    bar.style.width = '100%';                       // xong: chạy hết 100% rồi mờ đi
    bar.classList.add('done');
    setTimeout(function(){ if (!BUSY.n){ bar.classList.remove('on', 'done'); bar.style.width = '0'; } }, 600);
  };
}

/** Đặt chữ cho nút / nhãn, kèm biểu tượng nét ở trước (tên trong styles.css: .i-…). */
function setLabel(el, icon, text){
  el.textContent = text;
  if (icon){
    var i = document.createElement('i');
    i.className = 'ico i-' + icon;
    el.insertBefore(i, el.firstChild);
  }
}

function errText(e){
  return String(e && e.message ? e.message : e).replace(/^(Error|Exception):\s*/, '')
    .replace(/^AUTH:\s*/, '');
}

function isAuthErr(e){ return String(e && e.message ? e.message : e).indexOf('AUTH:') >= 0; }

function toast(msg, kind){
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'on ' + (kind || '');
  clearTimeout(toast._t);
  toast._t = setTimeout(function(){ t.className = ''; }, kind === 'err' ? 5200 : 2800);
}

function fail(e){
  if (isAuthErr(e)) return;          // đã chuyển về màn hình đăng nhập
  toast(errText(e), 'err');
}

/* ==================================================== ĐĂNG NHẬP / KHỞI ĐỘNG */

window.addEventListener('DOMContentLoaded', function(){
  document.getElementById('splash').classList.add('off');
  if (!SERVER_ON) {
    showLogin('Chưa cấu hình máy chủ: mở js/config.js, dán link /exec của Apps Script.');
    document.getElementById('lg_btn').disabled = true;
  } else if (TOKEN) { boot(); }
  else { showLogin(''); }
  document.getElementById('verLabel').textContent = 'v' + VERSION;

  document.querySelectorAll('.navbtn[data-page]:not([data-kind])').forEach(function(b){
    b.addEventListener('click', function(){ go(b.dataset.page); });
  });
  // KHÔNG đóng hộp thoại khi bấm ra nền mờ: bôi đen chữ trong ô rồi thả chuột ra ngoài cũng
  // sinh sự kiện "bấm vào nền" -> trước đây mất sạch dữ liệu đang gõ. Chỉ đóng bằng ✕ / Hủy / Esc.
  ['dlg','dlg2','dlg3'].forEach(dragDlg);
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Escape') return;
    var z = document.getElementById('gdZoom'); if (z) { z.remove(); return; }
    if (document.querySelector('.mask.on')) closeDlg();
  });
  document.addEventListener('wheel', function(e){
    if (e.target.tagName === 'SELECT' && e.target === document.activeElement) e.target.blur();
  });
  window.addEventListener('resize', function(){
    clearTimeout(renderMonthlyChart._t);
    renderMonthlyChart._t = setTimeout(renderMonthlyChart, 150);
  });
  bindSort('tblPartners', renderPartners);
  bindSort('tblProjects', renderProjects);
  bindSort('tblDebt', renderDebt);
});

function doLogin(ev){
  ev.preventDefault();
  var u = document.getElementById('lg_user').value;
  var p = document.getElementById('lg_pass').value;
  var btn = document.getElementById('lg_btn');
  btn.disabled = true; btn.textContent = 'Đang kiểm tra…';
  call('apiLogin', [u, p]).then(function(r){
    btn.disabled = false; btn.textContent = 'Đăng nhập';
    if (!r.ok){
      document.getElementById('lg_err').textContent = r.locked
        ? 'Sai quá nhiều lần. Thử lại sau 10 phút.' : 'Sai tên đăng nhập hoặc mật khẩu.';
      document.getElementById('lg_pass').value = '';
      document.getElementById('lg_pass').focus();
      return;
    }
    TOKEN = r.token;
    lsSet('remember', document.getElementById('lg_remember').checked ? '1' : '0');
    lsSet('lastUser', u.trim());
    saveToken(TOKEN);
    document.getElementById('lg_pass').value = '';
    document.getElementById('login').classList.remove('on');
    boot(true);
  }).catch(function(e){
    btn.disabled = false; btn.textContent = 'Đăng nhập';
    document.getElementById('lg_err').textContent = errText(e) || 'Lỗi kết nối.';
  });
  return false;
}

function showLogin(msg){
  TOKEN = ''; ME = null;
  saveToken('');
  document.getElementById('lg_remember').checked = lsGet('remember') !== '0';
  var lu = document.getElementById('lg_user');
  if (!lu.value && lsGet('lastUser')) lu.value = lsGet('lastUser');
  document.getElementById('app').classList.remove('ready');
  document.getElementById('splash').classList.add('off');
  ['mask','mask2','mask3'].forEach(function(id){ document.getElementById(id).classList.remove('on'); });
  document.getElementById('lg_err').textContent = msg || '';
  document.getElementById('login').classList.add('on');
  setTimeout(function(){
    var lu = document.getElementById('lg_user');
    (lu.value ? document.getElementById('lg_pass') : lu).focus();
  }, 50);
}

function logout(){
  showLogin('');
}

/** fresh = vừa đăng nhập xong -> đưa về trang mặc định theo quyền. */
function boot(fresh){
  document.getElementById('splash').classList.remove('off');
  reloadAll().then(function(){
    document.getElementById('splash').classList.add('off');
    document.getElementById('app').classList.add('ready');
    if (fresh || !isAdmin()) { if (isAdmin()) go('dashboard'); else openWorkTab(WK_CAT); }
    setTopTitle();
    satCheck(false);
  }).catch(function(e){
    document.getElementById('splash').classList.add('off');
    // Không để trang trắng: quay về màn đăng nhập kèm lời báo lỗi máy chủ
    if (!document.getElementById('app').classList.contains('ready'))
      showLogin('Không tải được dữ liệu: ' + (e && e.message ? e.message : e)
        + ' — nếu vừa cập nhật máy chủ, kiểm tra đã dán đủ Code.gs + CongViec.gs và triển khai Phiên bản mới.');
    fail(e);
  });
}

function reloadAll(){
  return call('apiLoad').then(function(d){
    DB = d;
    ME = d.me;
    TODAY = d.today;
    CLOCK_OFF = d.now ? d.now - Date.now() : 0;   // máy chủ bản cũ chưa gửi giờ: tạm theo đồng hồ máy
    DAY_LOADED = vnDay();
    ARISING_OK = {};
    (d.arisings || []).forEach(function(a){
      if (a.status !== 'approved') return;
      var k = String(a.project_id);
      ARISING_OK[k] = (ARISING_OK[k] || 0) + num(a.approved_amount);
    });
    document.getElementById('verLabel').textContent = 'v' + VERSION;
    document.getElementById('sideName').textContent = ME.name || '';
    document.getElementById('sideRole').textContent = ME.title || '';
    document.getElementById('tbWho').textContent = ME.name || '';
    document.body.classList.toggle('role-staff', !isAdmin());
    document.body.classList.toggle('not-owner', !ME.owner);
    document.getElementById('navSheetLb').textContent = isAdmin() ? 'Chấm công & Tăng ca' : 'Chấm công';
    document.getElementById('navSettingsLb').textContent = isAdmin() ? 'Thiết lập' : 'Tài khoản';
    if (!RANGE) RANGE = defaultRange();
    renderAll();
  });
}

function defaultRange(){
  var y = TODAY.slice(0,4);
  return [y + '-01-01', y + '-12-31'];
}

function renderAll(){
  renderWork();
  renderArea();
  renderSettings();
  renderCashbook();
  renderTodos();
  if (!isAdmin()) return;
  updateRangeBtn();
  renderDashboard();
  renderPartners();
  renderProjects();
  renderDebtPartnerSelect();
  renderDebt();
  renderArisings();
  renderUsers();
  renderHistory();
  if (typeof renderDocs === 'function') renderDocs();
}

function go(page){
  mtClose();
  document.querySelectorAll('.navbtn').forEach(function(b){
    b.classList.toggle('active', b.dataset.page === page
      && (page !== 'work' || b.dataset.cat === WK_CAT)
      && (page !== 'sheet' || isAdmin() || b.dataset.kind === TS.kind)
      || ((page === 'history' || (page === 'guide' && isAdmin())) && b.dataset.page === 'settings'));   // Lịch sử sửa nằm trong Thiết lập
  });
  document.querySelectorAll('.page').forEach(function(s){
    s.classList.toggle('on', s.id === 'page-' + page);
  });
  document.getElementById('main').scrollTop = 0;
  setTopTitle();
  toggleSide(false);
  if (page === 'dashboard') renderMonthlyChart();
  if (page === 'guide') guideGo(GD_NOW);
  if (page === 'cashbook') cashSync(false);
  if (page === 'todos') todoSync(false);
}

/** Tên trang ở thanh trên của điện thoại. */
function setTopTitle(){
  var act = document.querySelector('.navbtn.active .lb'), pg = (document.querySelector('.page.on') || {}).id;
  document.getElementById('tbTitle').textContent = pg === 'page-history' ? 'Lịch sử sửa' : pg === 'page-guide' ? 'Hướng dẫn'
    : !act ? 'Design Office' : pg === 'page-work' ? 'Công việc · ' + act.textContent : act.textContent;
}

/** Menu trượt trên điện thoại / màn hình hẹp. */
function toggleSide(open){
  document.getElementById('app').classList.toggle('side-open', !!open);
}

/* ==================================================== THỐNG KÊ (như bản Python) */

/** Thành tiền = DT × Đơn giá × Hệ số + Xin phép + Phát sinh (QL nhập) + Phát sinh đã duyệt. */
function projectAmount(p){
  return Math.round(projectBase(p) + num(p.permit_fee) + num(p.arising_fee) + approvedArising(p.id));
}

function projectBase(p){
  return num(p.fixed_fee) > 0 ? num(p.fixed_fee) : num(p.area) * num(p.unit_price) * num(p.factor);
}

function noPrice(p){ return projectBase(p) <= 0; }

function noPriceCount(projects){
  return projects.filter(function(p){ return p.folder_state !== 'missing' && noPrice(p); }).length;
}

function noPriceChip(p){
  var missing = [];
  if (num(p.area) <= 0) missing.push('thiếu diện tích');
  if (num(p.unit_price) <= 0) missing.push('thiếu đơn giá');
  if (!missing.length || num(p.factor) <= 0) missing.push('kiểm tra hệ số');
  return '<span class="chip amber" title="' + missing.join(' / ') + '">Chưa có giá</span>';
}

function noPriceNote(n){
  return '<button type="button" class="btn sm warn-btn no-price-note" onclick="openProjectFilter(\'noprice\')">'
    + n + ' công trình chưa có giá — bấm để nhập</button>';
}

function approvedArising(projectId){
  return projectId ? (ARISING_OK[String(projectId)] || 0) : 0;
}

/* ---------- Người phụ trách: '0' = quản lý chính, còn lại là id tài khoản, '' = chưa giao */
function personName(id){
  id = String(id === null || id === undefined ? '' : id);
  if (!id) return '';
  var x = (DB.people || []).filter(function(p){ return p.id === id; })[0];
  return x ? x.name : 'Tài khoản đã xóa';
}

function assigneeSelect(elId, current){
  var cur = String(current === null || current === undefined ? '' : current), seen = !cur;
  var opts = '<option value="">— Chưa giao —</option>' + (DB.people || []).filter(function(p){
    return p.active || p.id === cur;
  }).map(function(p){
    if (p.id === cur) seen = true;
    return '<option value="' + esc(p.id) + '"' + (p.id === cur ? ' selected' : '') + '>' + esc(p.name)
      + (ME && p.id === String(ME.uid) ? ' (tôi)' : '') + '</option>';
  }).join('');
  if (!seen) opts += '<option value="' + esc(cur) + '" selected>' + esc(personName(cur)) + '</option>';
  return '<select id="' + elId + '">' + opts + '</select>';
}

function partnerName(id){
  if (!id) return '';
  for (var i = 0; i < DB.partners.length; i++){
    if (String(DB.partners[i].id) === String(id)) return DB.partners[i].name;
  }
  return '';
}

function advancesOf(projectId){
  return DB.advances.filter(function(a){ return String(a.project_id) === String(projectId); })
    .sort(function(a,b){ return (a.advance_date||'') < (b.advance_date||'') ? -1 : 1; });
}

function floorsOf(projectId){
  return DB.floors.filter(function(f){ return String(f.project_id) === String(projectId); })
    .sort(function(a,b){ return num(a.ord) - num(b.ord); });
}

/** {project_id: {amount, advanced, remain}} — lọc theo Ngày lập nếu truyền khoảng. */
function metricsMap(dfrom, dto){
  var m = {};
  DB.projects.forEach(function(p){
    var c = p.create_date || '';
    if (dfrom && c < dfrom) return;
    if (dto && c > dto) return;
    m[String(p.id)] = { amount: projectAmount(p), advanced: 0, remain: 0 };
  });
  DB.advances.forEach(function(a){
    var k = String(a.project_id);
    if (m[k]) m[k].advanced += num(a.amount);
  });
  Object.keys(m).forEach(function(k){ m[k].remain = m[k].amount - m[k].advanced; });
  return m;
}

/** Phát sinh đã duyệt của một công trình (cũ trước). */
function approvedArisingsOf(projectId){
  return (DB.arisings || []).filter(function(a){
    return a.status === 'approved' && String(a.project_id) === String(projectId);
  }).sort(function(a, b){ return String(a.reviewed_at).localeCompare(String(b.reviewed_at)); });
}

/**
 * Phát sinh chưa thu của công trình. Tiền đã thu coi như trả tiền thiết kế gốc trước,
 * nên phần phát sinh chưa thu = min(còn phải thu, tổng phát sinh đã duyệt).
 */
function unpaidArising(p, remain){
  var list = approvedArisingsOf(p.id);
  var total = list.reduce(function(s, a){ return s + num(a.approved_amount); }, 0);
  return { amount: Math.max(0, Math.min(num(remain), total)),
           text: list.map(function(a){ var k = arisingSeq(p.id).map[a.id]; return (k ? 'Lần ' + k + ': ' : '') + a.content; }).join('; ') };
}

/**
 * Tuổi nợ (ngày): tính từ ngày hoàn thành; công trình xong từ trước khi có ô này thì tạm tính từ ngày nhận.
 * Chưa xong -> -1 (chưa tới lúc đòi).
 */
function debtAge(p){
  if (!isDoneStatus(p.status)) return -1;
  var d = daysSince(p.done_date || p.create_date);
  return d === null ? 0 : Math.max(0, d);
}
var DEBT_BUCKETS = [
  { k: 'wip', lb: 'Chưa xong việc', cls: 'gray', test: function(d){ return d < 0; } },
  { k: 'a30', lb: 'Dưới 30 ngày', cls: 'green', test: function(d){ return d >= 0 && d < 30; } },
  { k: 'a60', lb: '30 – 60 ngày', cls: 'amber', test: function(d){ return d >= 30 && d <= 60; } },
  { k: 'a99', lb: 'Trên 60 ngày', cls: 'red', test: function(d){ return d > 60; } },
];
function debtBucket(age){ return DEBT_BUCKETS.filter(function(b){ return b.test(age); })[0]; }

/** Công trình còn nợ = chưa thu đủ (còn phải thu > 0). Có phát sinh chưa thu thì xếp lên đầu. */
function debtRows(partnerId){
  var m = metricsMap();
  var rows = [];
  DB.projects.forEach(function(p){
    if (partnerId && String(p.partner_id) !== String(partnerId)) return;
    var met = m[String(p.id)];
    if (!met || met.remain <= 0) return;
    var ua = unpaidArising(p, met.remain);
    rows.push({ id: p.id, name: p.name, partner: partnerName(p.partner_id),
                amount: met.amount, advanced: met.advanced, remain: met.remain,
                ps: ua.amount, psText: ua.amount > 0 ? ua.text : '',
                age: debtAge(p), ageBase: p.done_date ? 'done' : 'recv', ageFrom: p.done_date || p.create_date });
  });
  rows.sort(function(a, b){
    if ((a.ps > 0) !== (b.ps > 0)) return a.ps > 0 ? -1 : 1;
    return b.remain - a.remain;
  });
  return rows;
}

/** Chip "PS chưa thu: 450.000 đ" + nội dung phát sinh (dùng ở Công nợ, Công trình, Tổng quan). */
function psChip(ps, text, withText){
  if (!(ps > 0)) return '';
  return ' <span class="chip violet" title="' + esc(text) + '">PS chưa thu: ' + moneyPlain(ps) + ' đ</span>'
    + (withText && text ? '<br><span class="hint" style="margin:0">Phát sinh: ' + esc(text) + '</span>' : '');
}

function monthlyAdvances(year){
  var vals = [0,0,0,0,0,0,0,0,0,0,0,0];
  DB.advances.forEach(function(a){
    var d = String(a.advance_date || '');
    if (d.slice(0,4) === String(year)){
      var mth = parseInt(d.slice(5,7), 10);
      if (mth >= 1 && mth <= 12) vals[mth-1] += num(a.amount);
    }
  });
  return vals;
}

function topPartners(dfrom, dto){
  var totals = {};
  DB.projects.forEach(function(p){
    if (!p.partner_id) return;
    var c = p.create_date || '';
    if (dfrom && c < dfrom) return;
    if (dto && c > dto) return;
    var k = String(p.partner_id);
    totals[k] = (totals[k] || 0) + projectAmount(p);
  });
  return Object.keys(totals)
    .map(function(k){ return { id: k, name: partnerName(k) || '?', value: totals[k] }; })
    .sort(function(a,b){ return b.value - a.value; });
}

/** Đối tác chưa thanh toán xong, sắp theo còn phải thu giảm dần. */
function partnerDebts(dfrom, dto){
  var m = metricsMap(dfrom, dto), agg = {};
  DB.projects.forEach(function(p){
    var met = m[String(p.id)];
    if (!met || met.remain <= 0) return;
    var k = String(p.partner_id || '');
    if (!agg[k]) agg[k] = { id: p.partner_id || null, remain: 0, count: 0, ps: 0,
                            name: partnerName(p.partner_id) || '(Chưa có đối tác)' };
    var d = agg[k];
    d.remain += met.remain;
    d.count += 1;
    if (unpaidArising(p, met.remain).amount > 0) d.ps += 1;
  });
  return Object.keys(agg).map(function(k){ return agg[k]; })
    .sort(function(a,b){ return b.remain - a.remain; });
}

/* ==================================================== BIỂU ĐỒ SVG */

function barChartSvg(values, w, h){
  var pad = { l: 4, r: 4, t: 14, b: 20 }, n = values.length;
  var maxV = Math.max.apply(null, values.concat([1]));
  var bw = Math.max(0, w - pad.l - pad.r) / (n || 1), inner = h - pad.t - pad.b;
  var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" style="display:block">';
  for (var g = 1; g <= 3; g++){
    var gy = pad.t + inner * g / 4;
    s += '<line x1="0" y1="' + gy + '" x2="' + w + '" y2="' + gy
       + '" stroke="#E0E7F0" stroke-width="1"/>';
  }
  values.forEach(function(v, i){
    var bh = maxV > 0 ? Math.max(v > 0 ? 2 : 0, inner * v / maxV) : 0;
    var ww = Math.min(36, bw * 0.56), x = pad.l + i * bw + (bw - ww) / 2, y = pad.t + inner - bh;
    s += '<rect x="' + x + '" y="' + y + '" width="' + ww + '" height="' + bh
       + '" rx="2" fill="#1767D8"><title>Tháng ' + (i+1) + ': ' + money(v) + '</title></rect>';
    if (v > 0){
      s += '<text x="' + (x + ww/2) + '" y="' + Math.max(10, y - 3)
         + '" font-size="12" fill="#5B6B80" text-anchor="middle">' + shortMoney(v) + '</text>';
    }
    s += '<text x="' + (x + ww/2) + '" y="' + (h - 6)
       + '" font-size="12" fill="#5B6B80" text-anchor="middle">' + (i+1) + '</text>';
  });
  return s + '</svg>';
}

/** Thanh ngang so sánh: items = [{name, value, sub, act}] — dài nhất = 100%. */
function hbars(items, color){
  var max = items.reduce(function(m, x){ return Math.max(m, x.value); }, 0) || 1;
  return items.map(function(x){
    return '<li' + (x.act ? ' class="click" onclick="' + x.act + '"' : '') + '><div class="hb-top"><span>' + esc(x.name) + '</span><b>'
      + money(x.value) + '</b></div><div class="hb-track"><i style="width:' + Math.max(1, x.value / max * 100).toFixed(1)
      + '%;background:' + color + '"></i></div>' + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</li>';
  }).join('');
}

/* ==================================================== TRANG TỔNG QUAN */

function updateRangeBtn(){
  var b = document.getElementById('rangeBtn');
  setLabel(b, 'cal', RANGE ? vn(RANGE[0]) + ' → ' + vn(RANGE[1]) : 'Toàn bộ thời gian');
  document.getElementById('rangeQuick').innerHTML = QUICK_RANGES.map(function(ten, i){
    return '<button type="button" aria-pressed="' + (String(quickRange(i)) === String(RANGE)) + '" onclick="setQuickRange(' + i + ')">' + ten + '</button>';
  }).join('');
}

/** Hàng nút chọn nhanh khoảng thời gian (tính theo ngày máy chủ TODAY). */
var QUICK_RANGES = ['Tất cả', 'Tháng này', 'Tháng trước', 'Quý này', 'Quý trước', 'Năm nay', 'Năm trước'];
function quickRange(i){
  if (!i) return null;
  var span = i <= 2 ? 1 : i <= 4 ? 3 : 12;   // số tháng của khoảng
  var month = Number(TODAY.slice(0, 4)) * 12 + Number(TODAY.slice(5, 7)) - 1;   // đếm tháng liên tục qua các năm
  var first = month - month % span - (i % 2 ? 0 : span);
  var start = function(m){ return Math.floor(m / 12) + '-' + ('0' + (m % 12 + 1)).slice(-2) + '-01'; };
  return [start(first), lastDayOfMonth(start(first + span - 1))];
}
function setQuickRange(i){
  RANGE = quickRange(i);
  updateRangeBtn();
  renderDashboard();
  document.querySelectorAll('#rangeQuick button')[i].focus();
}

function renderMonthlyChart(){
  if (!isAdmin() || !document.querySelector('#page-dashboard.on')) return;
  var year = (RANGE ? RANGE[0] : TODAY).slice(0,4);
  document.getElementById('barTitle').textContent = 'Tiền tạm ứng về theo tháng (' + year + ')';
  var box = document.getElementById('barChart');
  box.innerHTML = barChartSvg(monthlyAdvances(year), box.clientWidth || 640, 200);
}

/** Hàng ô "Cần xử lý" đầu trang: bấm là tới đúng danh sách đã lọc. */
function renderTodo(unpriced, remain){
  var live = DB.projects.filter(function(p){ return p.folder_state !== 'missing'; });
  var late = 0, soon = 0;
  live.forEach(function(p){ var d = deliverInfo(p); if (d && d.late) late++; else if (d && d.soon) soon++; });
  var noArea = live.filter(doneNoArea).length;
  var free = live.filter(function(p){ return !p.assignee && !isDoneStatus(p.status); }).length;
  var owe = debtRows().length;
  var tile = function(n, cls, label, sub, act){
    return '<button type="button" class="todo ' + (n ? cls : 'ok') + '" onclick="' + act + '"><b>' + (n || '✓') + '</b><span>'
      + label + '<small>' + sub + '</small></span></button>';
  };
  document.getElementById('todoBox').innerHTML =
      tile(late + soon, late ? 'red' : 'amber', 'Hạn giao bản vẽ', late + soon ? late + ' trễ · ' + soon + ' sắp đến hạn' : 'Không có việc trễ', "openWorkFilter('late')")
    + tile(noArea, 'amber', 'Xong, chưa nhập diện tích', noArea ? 'Chưa tính được tiền' : 'Đã nhập đủ', "openWorkFilter('donenoarea')")
    + tile(unpriced, 'amber', 'Chưa có giá', unpriced ? 'Thiếu đơn giá hoặc diện tích' : 'Đã có giá đủ', "openProjectFilter('noprice')")
    + tile(free, 'amber', 'Chưa giao người', free ? 'Việc chưa có người phụ trách' : 'Đã giao hết', "openWorkFilter('', 'none')")
    + tile(owe, 'red', 'Công trình còn nợ', owe ? money(remain) : (unpriced ? 'Chưa có khoản nợ nào' : 'Đã thu đủ'), "go('debt')");
}

function openWorkFilter(filter, who){
  document.getElementById('wkFilter').value = filter;
  document.getElementById('wkSearch').value = '';
  document.getElementById('wkPartner').value = '';
  WK_WHO = who || '';
  if (who === 'none') document.getElementById('wkFilter').value = 'notdone';
  openWorkTab(WK_ALL);
}

function openProjectFilter(filter){
  document.getElementById('prFilter').value = filter;
  document.getElementById('prSearch').value = '';
  document.getElementById('prPartner').value = '';
  renderProjects();
  go('projects');
}

/** Tiến độ theo người: việc đang giữ (hiện tại) + việc hoàn thành trong khoảng thời gian đang chọn. */
function progressRows(dfrom, dto){
  var m = {}, order = [];
  var row = function(id){
    if (!m[id]){ m[id] = { id: id, name: id ? personName(id) : 'Chưa giao', hold: 0, late: 0, done: 0, withDue: 0, onTime: 0, days: 0, nDays: 0 }; order.push(id); }
    return m[id];
  };
  DB.projects.forEach(function(p){
    var gone = p.folder_state === 'missing', done = isDoneStatus(p.status), dd = p.done_date || '';
    if (!done){
      if (gone) return;
      var r = row(String(p.assignee || '')), di = deliverInfo(p);
      r.hold++; if (di && di.late) r.late++;
      return;
    }
    if (!dd || (dfrom && dd < dfrom) || (dto && dd > dto)) return;
    var x = row(String(p.assignee || ''));
    x.done++;
    if (p.deliver_date){ x.withDue++; if (dd <= p.deliver_date) x.onTime++; }
    var n = daysBetween(p.create_date, dd);
    if (n !== null && n >= 0){ x.days += n; x.nDays++; }
  });
  return order.map(function(k){ return m[k]; }).sort(function(x, y){
    return !!x.id !== !!y.id ? (x.id ? -1 : 1) : (y.hold - x.hold || catCmp(x.name, y.name)); });
}

function renderProgress(dfrom, dto){
  var rows = progressRows(dfrom, dto), panel = document.getElementById('progPanel');
  panel.classList.toggle('hidden', !rows.some(function(r){ return r.id || r.done; }));
  var line = function(r, cls){
    return '<tr' + (cls ? ' class="' + cls + '"' : ' onclick="openWorkFilter(\'notdone\',\'' + (r.id || 'none') + '\')"') + '><td><b>' + esc(r.name) + '</b></td>'
      + '<td class="mid">' + r.hold + '</td><td class="mid">' + (r.late ? '<span class="chip red">' + r.late + '</span>' : '—') + '</td>'
      + '<td class="mid">' + (r.done || '—') + '</td>'
      + '<td class="mid">' + (r.withDue ? Math.round(r.onTime / r.withDue * 100) + '% <span class="hint">(' + r.onTime + '/' + r.withDue + ')</span>' : '—') + '</td>'
      + '<td class="mid">' + (r.nDays ? dienTichVn(Math.round(r.days / r.nDays * 10) / 10) + ' ngày' : '—') + '</td></tr>';
  };
  var sum = { name: 'Cả phòng', hold: 0, late: 0, done: 0, withDue: 0, onTime: 0, days: 0, nDays: 0 };
  rows.forEach(function(r){ Object.keys(sum).forEach(function(k){ if (k !== 'name') sum[k] += r[k]; }); });
  document.querySelector('#tblProg tbody').innerHTML = rows.map(function(r){ return line(r); }).join('') + line(sum, 'sumrow');
}

function renderDashboard(){
  var dfrom = RANGE ? RANGE[0] : null, dto = RANGE ? RANGE[1] : null;
  var m = metricsMap(dfrom, dto), keys = Object.keys(m), all = metricsMap();
  var unpriced = noPriceCount(DB.projects);
  var noDebt = 'Chưa có khoản nợ nào — còn ' + unpriced + ' công trình chưa có giá.';

  var amount = 0, adv = 0, remain = 0;
  keys.forEach(function(k){
    amount += m[k].amount; adv += m[k].advanced;
  });
  Object.keys(all).forEach(function(k){
    remain += Math.max(0, all[k].remain);   // không cho công trình ứng dư bù trừ công trình khác
  });
  renderTodo(unpriced, remain);
  renderProgress(dfrom, dto);
  document.getElementById('c_count').textContent = keys.length;
  document.getElementById('c_amount').textContent = money(amount);
  document.getElementById('c_adv').textContent = money(adv);
  document.getElementById('c_remain').textContent = money(remain);
  [['c_amount', amount], ['c_adv', adv], ['c_remain', remain]].forEach(function(x){
    document.getElementById(x[0]).parentNode.classList.toggle('zero', !Math.round(x[1]));
  });

  // Công trình gần đây
  var recent = DB.projects.slice()
    .sort(function(a,b){
      var ca = a.create_date || '', cb = b.create_date || '';
      if (ca !== cb) return ca < cb ? 1 : -1;
      return num(b.id) - num(a.id);
    }).slice(0, 8);
  var tb = document.querySelector('#tblRecent tbody');
  tb.innerHTML = recent.length ? recent.map(function(p){
    var met = all[String(p.id)], chip = noPrice(p) ? noPriceChip(p) : '';
    return '<tr onclick="openProject(' + p.id + ')">'
      + '<td>' + esc(p.name) + '</td>'
      + '<td class="mid">' + esc(partnerName(p.partner_id)) + '</td>'
      + '<td class="num">' + (met.amount === 0 && chip ? chip : money(met.amount)) + '</td>'
      + '<td class="num">' + (met.remain === 0 && chip ? chip : money(met.remain)) + '</td></tr>';
  }).join('') : '<tr><td colspan="4" class="empty">Chưa có công trình nào.</td></tr>';

  // Tạm ứng theo tháng
  renderMonthlyChart();

  // Đối tác còn nợ / đối tác theo giá trị: thanh ngang, chưa có số liệu thì ẩn cả khung
  var debts = partnerDebts();
  document.getElementById('debtPanel').classList.toggle('hidden', !debts.length);
  document.getElementById('debtBars').innerHTML = hbars(debts.slice(0, 8).map(function(d){
    return { name: d.name, value: d.remain, act: 'openDebtFor(' + (d.id || 'null') + ')',
             sub: d.count + ' công trình' + (d.ps ? ' · ' + d.ps + ' có phát sinh chưa thu' : '') };
  }), '#C2303B');
  var top = topPartners(dfrom, dto).filter(function(t){ return t.value > 0; });
  document.getElementById('topPanel').classList.toggle('hidden', !top.length);
  document.getElementById('topBars').innerHTML = hbars(top.slice(0, 8), '#1767D8');

  // Công trình còn nợ (có phát sinh chưa thu lên đầu)
  var owe = debtRows();
  // Hạn giao bản vẽ: trễ trước (trễ lâu nhất lên đầu), rồi sắp đến hạn
  var dues = DB.projects.map(function(p){ return { p: p, d: deliverInfo(p) }; })
    .filter(function(x){ return x.d && (x.d.late || x.d.soon) && x.p.folder_state !== 'missing'; })
    .sort(function(a, b){ return a.d.days - b.d.days; });
  var dl = document.getElementById('dueList');
  var dw = document.getElementById('duePanelWrap');
  if (dw) dw.classList.toggle('hidden', !dues.length);
  if (dl) dl.innerHTML = dues.length ? dues.slice(0, 12).map(function(x){
      return '<li class="' + (x.d.late ? 'lv2' : 'lv1') + '" onclick="workDlg(' + x.p.id + ')">'
        + '<b>' + esc(x.p.name) + '</b>' + (partnerName(x.p.partner_id) ? ' · ' + esc(partnerName(x.p.partner_id)) : '')
        + ' — hạn ' + vn(x.p.deliver_date) + ' ' + deliverChip(x.p) + ' <span class="hint">' + esc(statusOf(x.p.status)) + '</span></li>';
    }).join('') + (dues.length > 12 ? '<li class="more" onclick="openWorkTab(WK_ALL);document.getElementById(\'wkFilter\').value=\'late\';renderWork()">Xem tất cả '
      + dues.length + ' công trình ›</li>' : '')
    : '<li style="color:#5B6B80;padding:6px">Không có công trình nào trễ hoặc sắp đến hạn giao.</li>';

  document.getElementById('alertList').innerHTML = owe.length ? owe.slice(0, 12).map(function(r){
    return '<li class="' + (r.ps > 0 ? 'ps' : 'lv1') + '" onclick="openProject(' + r.id + ')">'
      + '<b>' + esc(r.name) + '</b>' + (r.partner ? ' · ' + esc(r.partner) : '')
      + ' — còn nợ <b>' + money(r.remain) + '</b>' + psChip(r.ps, r.psText, true) + '</li>';
  }).join('') + (owe.length > 12 ? '<li class="more" onclick="go(\'debt\');renderDebt()">Xem tất cả '
      + owe.length + ' công trình còn nợ ›</li>' : '')
    + (unpriced ? '<li>' + noPriceNote(unpriced) + '</li>' : '')
    : '<li style="color:#5B6B80;padding:6px">' + (unpriced ? noDebt : 'Tất cả công trình đã thu đủ.') + '</li>';
}

function openDebtFor(partnerId){
  var sel = document.getElementById('debtPartner');
  sel.value = partnerId === null ? '' : String(partnerId);
  DEBT_AGE = '';
  go('debt');
  renderDebt();
}

/* ==================================================== KHOẢNG THỜI GIAN */

function openRange(){
  var y = Number(TODAY.slice(0,4));
  var f = RANGE ? RANGE[0] : y + '-01-01';
  var t = RANGE ? RANGE[1] : y + '-12-31';
  var quick = [
    ['Cả năm ' + y, y + '-01-01', y + '-12-31'],
    ['6 tháng đầu ' + y, y + '-01-01', y + '-06-30'],
    ['6 tháng cuối ' + y, y + '-07-01', y + '-12-31'],
    ['Quý I', y + '-01-01', y + '-03-31'], ['Quý II', y + '-04-01', y + '-06-30'],
    ['Quý III', y + '-07-01', y + '-09-30'], ['Quý IV', y + '-10-01', y + '-12-31'],
    ['Tháng này', TODAY.slice(0,7) + '-01', lastDayOfMonth(TODAY)],
    ['12 tháng gần đây', addDays(TODAY, -365), TODAY],
    ['Năm ngoái', (y-1) + '-01-01', (y-1) + '-12-31'],
  ];
  openDlg({
    title: 'Chọn khoảng thời gian',
    body: '<div class="grid2">'
        + '<label class="fld"><span>Từ ngày</span><input type="date" id="rg_f" value="' + f + '"></label>'
        + '<label class="fld"><span>Đến ngày</span><input type="date" id="rg_t" value="' + t + '"></label>'
        + '</div><div class="sect"><h4>Chọn nhanh</h4>'
        + '<div style="display:flex;flex-wrap:wrap;gap:6px">'
        + quick.map(function(q, i){
            return '<button class="btn sm" onclick="rgSet(' + i + ')">' + q[0] + '</button>';
          }).join('')
        + '</div></div>',
    buttons: [
      { label: 'Toàn bộ thời gian', act: function(){ RANGE = null; closeDlg(); updateRangeBtn(); renderDashboard(); } },
      { label: 'Hủy', act: closeDlg },
      { label: 'Áp dụng', cls: 'primary', act: function(){
          var a = document.getElementById('rg_f').value, b = document.getElementById('rg_t').value;
          if (!a || !b) return toast('Hãy chọn đủ hai ngày.', 'err');
          if (a > b) { var tmp = a; a = b; b = tmp; }
          RANGE = [a, b]; closeDlg(); updateRangeBtn(); renderDashboard();
        } },
    ],
  });
  window.rgSet = function(i){
    document.getElementById('rg_f').value = quick[i][1];
    document.getElementById('rg_t').value = quick[i][2];
  };
}

function lastDayOfMonth(iso){
  var d = new Date(iso.slice(0,4), Number(iso.slice(5,7)), 0);
  return d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2);
}

/* ==================================================== BẢNG: CHỌN & SẮP XẾP */

function bindSort(tableId, rerender){
  var ths = document.querySelectorAll('#' + tableId + ' thead th[data-k]');
  ths.forEach(function(th){
    th.addEventListener('click', function(){
      var k = th.dataset.k, cur = SORT[tableId];
      SORT[tableId] = (cur && cur.k === k) ? { k: k, desc: !cur.desc } : { k: k, desc: false };
      rerender();
    });
  });
}

function applySort(tableId, rows){
  var s = SORT[tableId];
  if (!s) return rows;
  var k = s.k;
  // Kiểu cột lấy theo dữ liệu thật, không đoán từ từng ô — cột ngày để trống lẫn
  // với ngày ISO mà đem so kiểu số thì thứ tự sẽ loạn.
  var numeric = rows.some(function(r){ return typeof r[k] === 'number'; });
  var out = rows.slice();
  out.sort(function(a, b){
    var x = a[k], y = b[k];
    var ex = x === null || x === undefined || x === '';
    var ey = y === null || y === undefined || y === '';
    if (ex && ey) return 0;
    if (ex) return 1;            // ô trống luôn nằm cuối, xuôi hay ngược cũng vậy
    if (ey) return -1;
    var c = numeric ? num(x) - num(y) : String(x).localeCompare(String(y), 'vi');
    return s.desc ? -c : c;
  });
  document.querySelectorAll('#' + tableId + ' thead th').forEach(function(th){
    th.classList.toggle('sorted', th.dataset.k === s.k);
    th.classList.toggle('desc', th.dataset.k === s.k && s.desc);
  });
  return out;
}

/** Màn hình điện thoại: bảng hiện thành thẻ, chạm một lần là mở. */
/** Bảng .mcard: điện thoại xếp mỗi dòng thành thẻ, nhãn lấy từ tiêu đề cột; ô trống thì ẩn. */
function cardLabels(t){
  t = typeof t === 'string' ? document.getElementById(t) : t;
  if (!t) return;
  var hd = [].map.call(t.querySelectorAll('thead th'), function(h){ return h.textContent.replace(/\s+/g, ' ').trim(); });
  t.querySelectorAll('tbody tr, tfoot tr').forEach(function(tr){
    if (tr.cells.length !== hd.length) return;
    [].forEach.call(tr.cells, function(td, i){
      if (hd[i] && !td.classList.contains('nm')) td.dataset.l = hd[i];
      if (!td.querySelector('input,button') && /^[—\s]*$/.test(td.textContent)) td.classList.add('nil');
    });
  });
}

function isPhone(){ return window.matchMedia('(max-width:900px)').matches; }

function pick(tableId, id, ev){
  if (ev && !ev.tick && isPhone()){
    if (tableId === 'tblWork'){ workDlg(id); return pick(tableId, id); }
    if (tableId === 'tblProjects'){ openProject(id); return pick(tableId, id); }
    if (tableId === 'tblDebt') return openProject(id);
    if (tableId === 'tblPartners'){ editPartner(id); return pick(tableId, id); }
    if (tableId === 'tblArisings'){ reviewDlg(id, false); return pick(tableId, id); }
    if (tableId === 'tblUsers'){ editUser(id); return pick(tableId, id); }
  }
  if (tableId === 'tblDebt' && ev && (ev.ctrlKey || ev.metaKey)){
    var i = DEBT_SEL.indexOf(String(id));
    if (i >= 0) DEBT_SEL.splice(i, 1); else DEBT_SEL.push(String(id));
    markDebtSel();
    return;
  }
  if (tableId === 'tblDebt'){ DEBT_SEL = [String(id)]; markDebtSel(); return; }
  SEL[tableId] = id;
  document.querySelectorAll('#' + tableId + ' tbody tr').forEach(function(tr){
    tr.classList.toggle('sel', tr.dataset.id === String(id));
  });
}

function markDebtSel(){
  document.querySelectorAll('#tblDebt tbody tr').forEach(function(tr){
    var on = DEBT_SEL.indexOf(tr.dataset.id) >= 0, ck = tr.querySelector('input[type=checkbox]');
    tr.classList.toggle('sel', on);
    if (ck) ck.checked = on;
  });
  var n = document.querySelectorAll('#tblDebt tbody tr[data-id]').length, all = document.getElementById('debtAll');
  all.checked = n > 0 && DEBT_SEL.length === n;
  all.indeterminate = DEBT_SEL.length > 0 && DEBT_SEL.length < n;
  document.getElementById('debtSelInfo').textContent = DEBT_SEL.length ? 'Đã chọn ' + DEBT_SEL.length + ' công trình' : '';
}

function selected(tableId, what){
  var id = SEL[tableId];
  if (!id){ toast('Hãy chọn một dòng trong bảng ' + (what || '') + '.', 'err'); return null; }
  return id;
}

/* ==================================================== TRANG ĐỐI TÁC */

function renderPartners(){
  var kw = (document.getElementById('ptSearch').value || '').trim().toLowerCase();
  var m = metricsMap();
  var rows = DB.partners.map(function(p){
    var count = 0, remain = 0;
    DB.projects.forEach(function(pr){
      if (String(pr.partner_id) !== String(p.id)) return;
      count++;
      var met = m[String(pr.id)];
      if (met && met.remain > 0) remain += met.remain;
    });
    return Object.assign({}, p, { _count: count, _remain: remain });
  });
  if (kw) rows = rows.filter(function(p){
    return [p.name, p.phone, p.address, p.contact, p.note].some(function(v){
      return String(v || '').toLowerCase().indexOf(kw) >= 0;
    });
  });
  rows = applySort('tblPartners', rows);

  var tb = document.querySelector('#tblPartners tbody');
  tb.innerHTML = rows.length ? rows.map(function(p, i){
    return '<tr data-id="' + p.id + '" onclick="pick(\'tblPartners\',' + p.id + ',event)"'
      + ' ondblclick="editPartner(' + p.id + ')">'
      + '<td class="stt">' + (i+1) + '</td>'
      + '<td class="nm"><b>' + esc(p.name) + '</b></td>'
      + '<td class="mid">' + esc(p.phone) + '</td>'
      + '<td class="full">' + esc(p.address) + '</td>'
      + '<td class="mid">' + esc(p.contact) + '</td>'
      + '<td class="num">' + (num(p.unit_price) ? money(p.unit_price) : '—') + '</td>'
      + '<td class="num">' + (num(p.permit_price) ? money(p.permit_price) : '—') + '</td>'
      + '<td class="num">' + p._count + '</td>'
      + '<td class="num">' + (p._remain > 0
          ? '<span class="chip red">' + money(p._remain) + '</span>' : '—') + '</td>'
      + '<td class="full">' + esc(p.note) + '</td></tr>';
  }).join('') : '<tr><td colspan="10" class="empty">Chưa có đối tác nào. Bấm “+ Thêm đối tác”.</td></tr>';
  cardLabels('tblPartners');
  if (SEL.tblPartners) pick('tblPartners', SEL.tblPartners);
}

function addPartner(){ partnerDlg(null); }

function editPartner(id){
  id = id || selected('tblPartners', 'Đối tác');
  if (!id) return;
  partnerDlg(DB.partners.filter(function(p){ return String(p.id) === String(id); })[0]);
}

function partnerDlg(p){
  p = p || {};
  openDlg({
    title: p.id ? 'Sửa đối tác' : 'Thêm đối tác',
    body: '<label class="fld"><span>Tên đối tác *</span>'
        + '<input type="text" id="pt_name" value="' + esc(p.name) + '"></label>'
        + '<div class="grid2">'
        + '<label class="fld"><span>Điện thoại</span><input type="text" id="pt_phone" value="'
        + esc(p.phone) + '"></label>'
        + '<label class="fld"><span>Người liên hệ</span><input type="text" id="pt_contact" value="'
        + esc(p.contact) + '"></label></div>'
        + '<label class="fld"><span>Địa chỉ</span><input type="text" id="pt_address" value="'
        + esc(p.address) + '"></label>'
        + '<label class="fld"><span>Đơn giá thiết kế (đ/m²) — tự điền khi tạo công trình cho đối tác này</span>'
        + '<input type="text" inputmode="decimal" id="pt_price" value="'
        + (num(p.unit_price) ? moneyPlain(p.unit_price) : '') + '"></label>'
        + '<label class="fld"><span>Phí xin phép xây dựng (đ) — tự cộng vào công nợ khi công trình tích “Có xin phép XD”</span>'
        + '<input type="text" inputmode="decimal" id="pt_permit" value="'
        + (num(p.permit_price) ? moneyPlain(p.permit_price) : '') + '"></label>'
        + '<label class="fld"><span>Tên viết tắt trong tên thư mục Drive (cách nhau dấu phẩy) — '
        + 'VD thư mục “Nhà a Khánh (Cong)” thì ghi: Cong</span>'
        + '<input type="text" id="pt_alias" value="' + esc(p.alias) + '"></label>'
        + '<label class="fld"><span>Ghi chú</span><textarea id="pt_note">' + esc(p.note) + '</textarea></label>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu', cls: 'primary', act: function(){
          var rec = {
            id: p.id || null,
            name: document.getElementById('pt_name').value.trim(),
            phone: document.getElementById('pt_phone').value,
            contact: document.getElementById('pt_contact').value,
            address: document.getElementById('pt_address').value,
            unit_price: docTien(document.getElementById('pt_price').value),
            permit_price: docTien(document.getElementById('pt_permit').value),
            alias: document.getElementById('pt_alias').value,
            note: document.getElementById('pt_note').value,
          };
          if (!rec.name) return toast('Tên đối tác không được để trống.', 'err');
          call('apiSavePartner', [rec]).then(function(id){
            closeDlg(); SEL.tblPartners = id;
            return reloadAll();
          }).then(function(){ toast('Đã lưu đối tác.', 'ok'); }).catch(fail);
        } },
    ],
  });
  setTimeout(function(){ document.getElementById('pt_name').focus(); }, 60);
}

function delPartner(){
  var id = selected('tblPartners', 'Đối tác');
  if (!id) return;
  var p = DB.partners.filter(function(x){ return String(x.id) === String(id); })[0];
  confirmDlg('Xóa đối tác', 'Xóa đối tác <b>' + esc(p.name) + '</b>?<br>'
    + '<span class="hint">Không xóa được nếu đối tác đang có công trình.</span>', function(){
      call('apiDeletePartner', [id]).then(function(){
        closeDlg(); SEL.tblPartners = null;
        return reloadAll();
      }).then(function(){ toast('Đã xóa đối tác.', 'ok'); }).catch(fail);
    });
}

/* ==================================================== TRANG CÔNG TRÌNH */

function projectRows(){
  var m = metricsMap();
  return DB.projects.map(function(p){
    var met = m[String(p.id)] || { amount: 0, advanced: 0, remain: 0 };
    return Object.assign({}, p, {
      partner_name: partnerName(p.partner_id),
      _arising: num(p.arising_fee) + approvedArising(p.id),
      _amount: met.amount, _advanced: met.advanced, _remain: met.remain,
      _ps: met.remain > 0 ? unpaidArising(p, met.remain).amount : 0,
    });
  }).sort(function(a,b){
    var ca = a.create_date || '', cb = b.create_date || '';
    if (ca !== cb) return ca < cb ? 1 : -1;
    return num(b.id) - num(a.id);
  });
}

function renderProjects(){
  var kw = (document.getElementById('prSearch').value || '').trim().toLowerCase();
  var pf = fillPartnerFilter('prPartner');
  var rows = projectRows().filter(function(r){ return partnerPass(r, pf); });
  if (kw) rows = rows.filter(function(r){
    return String(r.name || '').toLowerCase().indexOf(kw) >= 0
        || String(r.partner_name || '').toLowerCase().indexOf(kw) >= 0;
  });
  // mặc định theo số thứ tự thư mục; bấm tiêu đề cột thì sắp lại trong từng nhóm
  rows.sort(function(a, b){
    var ao = a.ord === null || a.ord === undefined || a.ord === '';
    var bo = b.ord === null || b.ord === undefined || b.ord === '';
    if (ao !== bo) return ao ? 1 : -1;
    if (!ao && num(a.ord) !== num(b.ord)) return num(a.ord) - num(b.ord);
    return catCmp(a.name, b.name);
  });
  var flt = document.getElementById('prFilter').value;
  if (flt === 'noprice') rows = rows.filter(function(r){ return noPrice(r) && r.folder_state !== 'missing'; });
  if (flt === 'debt') rows = rows.filter(function(r){ return r._remain > 0; });
  rows = applySort('tblProjects', rows);

  // Tách nhóm theo loại việc (1. Thiết kế, 2. Thẩm tra… / Khác) giống trang Công việc · Tất cả
  var groups = {}, keys = [];
  rows.forEach(function(r){
    var k = r.category || '';
    if (!groups[k]) { groups[k] = []; keys.push(k); }
    groups[k].push(r);
  });
  keys.sort(function(a, b){ if (!!a !== !!b) return a ? -1 : 1; return catCmp(a, b); });

  var tb = document.querySelector('#tblProjects tbody');
  var html = '';
  keys.forEach(function(k){
    var g = groups[k];
    var sum = g.reduce(function(s, r){ s.amt += r._amount; s.rem += Math.max(0, r._remain); return s; }, { amt: 0, rem: 0 });
    var unpriced = noPriceCount(g);
    html += '<tr class="grp"><td colspan="11">' + esc(k ? catLabel(k) : 'Khác — thêm tay, không có thư mục Drive')
      + ' · ' + g.length + ' công trình'
      + '<span class="grp-sum">Thành tiền: <b>' + money(sum.amt) + '</b>'
      + (sum.rem ? ' · Còn lại: <b class="red">' + money(sum.rem) + '</b>' : '')
      + (unpriced ? ' · <span class="chip amber">' + unpriced + ' chưa có giá</span>'
          : (sum.rem ? '' : ' · <span class="ok">Đã thu đủ</span>')) + '</span></td></tr>';
    html += g.map(prRowHtml).join('');
  });
  tb.innerHTML = rows.length ? html
    : '<tr><td colspan="11" class="empty">' + (DB.projects.length ? 'Không có công trình nào khớp bộ lọc.'
        : 'Chưa có công trình nào. Bấm “+ Thêm công trình”.') + '</td></tr>';
  if (SEL.tblProjects) pick('tblProjects', SEL.tblProjects);
}

/** Ghi chú trong bảng: tối đa 2 dòng, rê chuột xem đủ. */
function noteCell(t){
  t = String(t || '');
  return '<td class="note' + (t ? '' : ' nil') + '" data-l="Ghi chú"><div title="' + esc(t) + '">' + esc(t) + '</div></td>';
}

function prRowHtml(r, i){
    var cls = r._remain > 0 ? 'warn' : '';
    var chip = noPrice(r) ? noPriceChip(r) : '';
    return '<tr class="' + cls + '" data-id="' + r.id + '"'
      + ' onclick="pick(\'tblProjects\',' + r.id + ',event)"'
      + ' ondblclick="openProject(' + r.id + ')">'
      + '<td class="stt">' + (r.ord === null || r.ord === undefined || r.ord === '' ? i + 1 : r.ord) + '</td>'
      + '<td class="nm"><b>' + esc(r.name) + '</b>' + psChip(r._ps, '', false) + '</td>'
      + '<td class="mid" data-l="Đối tác">' + (esc(r.partner_name) || '—') + '</td>'
      + '<td class="num" data-l="Diện tích (m²)">' + (num(r.area) ? dienTichVn(r.area) : '<span class="z0">0</span>') + '</td>'
      + '<td class="num" data-l="Đơn giá">' + (num(r.fixed_fee) > 0 ? '<span class="chip new" title="Giá tiền nhập thẳng">Giá thẳng</span>'
          : moneyDim(r.unit_price) + (num(r.factor) !== 1 ? ' <span class="chip gray" title="Hệ số">× ' + heSoVn(r.factor) + '</span>' : '')) + '</td>'
      + '<td class="num' + (num(r.permit_fee) ? '' : ' nil') + '" data-l="Xin phép XD">' + (num(r.permit_fee) ? moneyPlain(r.permit_fee) : '—') + '</td>'
      + '<td class="num' + (r._arising ? '' : ' nil') + '" data-l="Phát sinh">' + (r._arising ? moneyPlain(r._arising) : '—') + '</td>'
      + '<td class="num" data-l="Thành tiền"><b>' + moneyDim(r._amount) + '</b></td>'
      + '<td class="num" data-l="Đã tạm ứng">' + moneyDim(r._advanced) + '</td>'
      + '<td class="num" data-l="Còn lại">' + (r._remain > 0
          ? '<b style="color:#C2303B">' + moneyPlain(r._remain) + '</b>' + (chip ? '<br>' + chip : '')
          : (chip || '<span class="chip green">Đã thu đủ</span>')) + '</td>'
      + noteCell(r.note) + '</tr>';
}

function addProject(){ projectDlg(null); }

function editProject(){
  var id = selected('tblProjects', 'Công trình');
  if (id) openProject(id);
}

function openProject(id){
  go('projects');
  SEL.tblProjects = id;
  var p = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
  if (p) projectDlg(p);
}

/** Không truyền pid: xóa dòng đang chọn ở trang Công trình. Có pid: nút 🗑 Xóa ở trang Công việc. */
function delProject(pid){
  if (!isAdmin()) return;
  var id = pid || selected('tblProjects', 'Công trình');
  if (!id) return;
  var p = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!p) return;
  var adv = advancesOf(id), nAdv = adv.length;
  var m = metricsMap()[String(id)] || { remain: 0 };
  var paid = adv.reduce(function(s, a){ return s + num(a.amount); }, 0);
  var money = [];
  if (paid) money.push('đã thu <b>' + moneyPlain(paid) + ' đ</b>');
  if (m.remain > 0) money.push('còn phải thu <b>' + moneyPlain(m.remain) + ' đ</b>');
  confirmDlg('Xóa công trình', 'Xóa công trình <b>' + esc(p.name) + '</b>?<br>'
    + '<span class="hint">Xóa luôn ' + nAdv + ' lần tạm ứng, các phát sinh và bảng tính diện tích của công trình này. '
    + 'Không hoàn tác được.'
    + (money.length ? '<br><b style="color:var(--red)"><i class="ico i-warn"></i>Công trình này có tiền:</b> ' + money.join(', ')
        + ' — xóa thì các số này mất khỏi Công nợ và khoản thu.' : '')
    + (p.drive_id && p.folder_state !== 'missing'
        ? '<br><b>Thư mục Drive của công trình vẫn còn — lần đồng bộ sau sẽ tạo lại công trình (trống). '
          + 'Muốn bỏ hẳn thì xóa thư mục trên Drive.</b>' : '')
    + '</span>', function(){
      call('apiDeleteProject', [id]).then(function(){
        closeDlg(); SEL.tblProjects = null;
        if (String(SEL.tblWork) === String(id)) SEL.tblWork = null;
        return reloadAll();
      }).then(function(){ toast('Đã xóa công trình.', 'ok'); }).catch(fail);
    });
}

function dupProject(){
  var id = selected('tblProjects', 'Công trình');
  if (!id) return;
  var p = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
  openDlg({
    title: 'Nhân bản công trình',
    body: '<p class="hint" style="margin-top:0">Chép mọi thông số của <b>' + esc(p.name)
        + '</b> (đối tác, đơn giá, hệ số, bảng tầng) sang công trình mới. '
        + 'Các lần tạm ứng KHÔNG được chép.</p>'
        + '<label class="fld"><span>Tên công trình mới *</span>'
        + '<input type="text" id="dup_name" value="' + esc(p.name + ' (bản sao)') + '"></label>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Nhân bản', cls: 'primary', act: function(){
          var nm = document.getElementById('dup_name').value.trim();
          if (!nm) return toast('Hãy nhập tên công trình mới.', 'err');
          call('apiDuplicateProject', [id, nm]).then(function(newId){
            closeDlg(); SEL.tblProjects = newId;
            return reloadAll();
          }).then(function(){ toast('Đã nhân bản công trình.', 'ok'); }).catch(fail);
        } },
    ],
  });
  setTimeout(function(){
    var el = document.getElementById('dup_name'); el.focus(); el.select();
  }, 60);
}

/* --------------------------------------------- Hộp thoại công trình */

var PD = null;   // trạng thái công trình đang mở trong hộp thoại

/** Chụp số liệu lúc mở để máy chủ đối chiếu khi lưu. */
function projectBaseSnapshot(p, fields){
  var base = {};
  fields.forEach(function(k){ base[k] = p[k] === undefined ? null : p[k]; });
  base.floors = PD.floors;
  if (PD.reports) base.reports = PD.reports;
  return base;
}

function projectSaveError(e, pd, reopen){
  var msg = errText(e);
  if (msg.indexOf('CONFLICT: ') !== 0 || PD !== pd || !document.getElementById('mask').classList.contains('on')){
    return fail(e);
  }
  openDlg({
    nested: topLevel() === 2 ? 3 : true,
    title: 'Công trình vừa được sửa',
    body: '<p style="margin:0">' + esc(msg.slice('CONFLICT: '.length)) + '</p>',
    buttons: [
      { label: 'Để tôi xem lại', act: closeDlg },
      { label: 'Mở bản mới', cls: 'primary', act: function(){
          while (document.querySelector('.mask.on')) closeDlg();
          reloadAll().then(function(){ reopen(pd.id); }).catch(fail);
        } },
    ],
  });
}

function projectDlg(p){
  var isNew = !p;
  p = p || { create_date: TODAY, factor: 1 };
  PD = {
    id: p.id || null,
    floors: p.id ? floorsOf(p.id).map(function(f){
              return { name: f.name, length: num(f.length), width: num(f.width), area: num(f.area) };
            }) : [],
    advances: p.id ? advancesOf(p.id).map(function(a){
              return { id: a.id, advance_date: a.advance_date, amount: num(a.amount), note: a.note };
            }) : [],
  };
  if (p.id){
    var base = projectBaseSnapshot(p, ['name', 'partner_id', 'create_date', 'deliver_date', 'area', 'unit_price',
      'factor', 'permit_fee', 'arising_fee', 'fixed_fee', 'note', 'request', 'category', 'permit', 'status', 'assignee', 'done_date']);
    base.advances = PD.advances;
    PD.base = JSON.parse(JSON.stringify(base));
  }

  var opts = '<option value="">— Chưa có đối tác —</option>' + DB.partners.map(function(x){
    return '<option value="' + x.id + '"' + (String(x.id) === String(p.partner_id) ? ' selected' : '')
      + ' data-price="' + num(x.unit_price) + '" data-permit="' + num(x.permit_price) + '">' + esc(x.name) + '</option>';
  }).join('');

  var fromDrive = !!p.drive_id;
  var cats = workCategories();

  openDlg({
    wide: true,
    title: isNew ? 'Thêm công trình' : 'Sửa công trình',
    body:
      '<div class="grid2">'
      + '<label class="fld"><span>Tên công trình *' + (fromDrive ? ' — lấy theo tên thư mục Drive' : '')
      + '</span><input type="text" id="pj_name" value="' + esc(p.name) + '"' + (fromDrive ? ' readonly' : '')
      + (isNew ? ' oninput="pjFolderPreview()"' : '')
      + '></label>'
      + '<label class="fld"><span>Đối tác' + (p.partner_hint && !p.partner_id
          ? ' — gợi ý từ tên thư mục: <b>' + esc(p.partner_hint) + '</b>' : '') + '</span>'
      + '<select id="pj_partner" onchange="pjPartnerChanged()">' + opts + '</select></label>'
      + '</div>'
      + '<div class="grid2">'
      + (isNew
        ? '<label class="fld"><span>Loại việc (thư mục trên Drive)</span><select id="pj_cat" onchange="pjFolderPreview();pjRecalc()">'
          + newProjectCats().map(function(c){
              return '<option value="' + esc(c) + '"' + (c === WK_CAT ? ' selected' : '') + '>' + esc(catLabel(c)) + '</option>';
            }).join('')
          + '<option value="">Khác — không tạo thư mục</option></select></label>'
        : '<label class="fld"><span>Loại việc</span><input type="text" id="pj_cat" list="pj_catList" oninput="pjRecalc()" value="'
          + esc(p.category) + '"' + (fromDrive ? ' readonly' : '') + '>'
          + '<datalist id="pj_catList">' + cats.map(function(c){ return '<option value="' + esc(c) + '">'; }).join('')
          + '</datalist></label>')
      + '<label class="fld"><span>Tình trạng</span>' + statusSelect('pj_status', p.status) + '</label>'
      + '</div>'
      + '<div class="grid2">'
      + '<label class="fld"><span>Ngày nhận (đối tác gửi)</span>'
      + '<input type="date" id="pj_create" value="' + (p.create_date || '') + '"></label>'
      + '<label class="fld"><span><i class="ico i-alarm"></i>Hạn giao bản vẽ</span>'
      + '<input type="date" id="pj_deliver" value="' + esc(p.deliver_date || '') + '"></label>'
      + '<label class="fld"><span><i class="ico i-user"></i>Người phụ trách</span>' + assigneeSelect('pj_assignee', p.assignee) + '</label>'
      + doneField('pj', p) + '</div>'
      + (isNew ? '<p class="folderprev" id="pj_folderPrev"></p>'
          : (!p.drive_id && /thi[eế]t k[eế]|th[aẩ]m tra/i.test(catName(p.category || '') + ' ' + (p.category || ''))
             ? '<p class="folderprev">Công trình này chưa có thư mục trên Drive. '
               + '<button type="button" class="btn sm primary" onclick="pjMakeFolder(' + p.id + ')"><i class="ico i-folder"></i>Tạo thư mục trên Drive</button></p>'
             : ''))

      + '<div class="sect"><h4>Tính tiền</h4>'
      + '<div class="grid3">'
      + '<label class="fld"><span>Diện tích (m²)</span>'
      + '<input type="text" inputmode="decimal" id="pj_area" oninput="pjRecalc()" value="'
      + (num(p.area) ? dienTichVn(p.area) : '') + '"></label>'
      + '<label class="fld"><span>Đơn giá (đ/m²)</span>'
      + '<input type="text" inputmode="decimal" id="pj_price" oninput="pjRecalc()" value="'
      + (num(p.unit_price) ? moneyPlain(p.unit_price) : '') + '"></label>'
      + '<label class="fld"><span>Hệ số</span>'
      + '<input type="text" inputmode="decimal" id="pj_factor" oninput="pjRecalc()" value="'
      + heSoVn(num(p.factor) || 1) + '"></label>'
      + '</div>'
      + '<div class="fixedbox" id="pj_fixedWrap"><label class="fld" style="margin:0"><span>Hoặc nhập thẳng giá tiền (đ) — '
      + 'có số ở đây thì không tính Diện tích × Đơn giá</span>'
      + '<input type="text" inputmode="decimal" id="pj_fixed" oninput="pjRecalc()" placeholder="VD: 15.000.000" value="'
      + (num(p.fixed_fee) ? moneyPlain(p.fixed_fee) : '') + '"></label></div>'
      + '<div class="grid2">'
      + '<div class="fld" id="pj_permitWrap"><label class="chk"><input type="checkbox" id="pj_permit_on" onchange="pjPermitToggle()"'
      + (p.permit === '1' || num(p.permit_fee) ? ' checked' : '') + '> Có xin phép xây dựng — số tiền (đ)</label>'
      + '<input type="text" inputmode="decimal" id="pj_permit" oninput="pjRecalc()" placeholder="Theo phí của đối tác" value="'
      + (num(p.permit_fee) ? moneyPlain(p.permit_fee) : '') + '"></div>'
      + '<label class="fld"><span>Phát sinh khác (đ) — ngoài các phát sinh đã duyệt</span>'
      + '<input type="text" inputmode="decimal" id="pj_arising" oninput="pjRecalc()" value="'
      + (num(p.arising_fee) ? moneyPlain(p.arising_fee) : '') + '"></label>'
      + '</div>'
      + '<button class="btn sm primary" onclick="pjOpenFloors()" id="pj_floorBtn"><i class="ico i-layers"></i>Tính diện tích theo tầng</button>'
      + '<div class="sumline"><span>Thành tiền:</span> <b id="pj_amount" style="color:#1767D8">0 đ</b>'
      + '<span id="pj_formula" class="hint" style="margin:0"></span></div>'
      + '</div>'

      + '<div class="sect"><h4>Tạm ứng / thu tiền</h4><div id="pj_advBox"></div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
      + '<button class="btn sm primary" onclick="pjAddAdv()">+ Thêm lần tạm ứng</button>'
      + '<button class="btn sm success" onclick="pjPayFull()"><i class="ico i-check"></i>Thu nốt phần còn lại</button></div>'
      + '<div class="sumline"><span>Đã tạm ứng:</span> <b id="pj_adv" style="color:#0F7A47">0 đ</b>'
      + '<span>Còn lại:</span> <b id="pj_remain" style="color:#C2303B">0 đ</b></div></div>'

      + (p.id ? '<div class="sect"><h4>Phát sinh</h4><div id="ar_box"></div>'
          + '<button class="btn sm primary" style="margin-top:10px" onclick="arisingDlg(PD.id)">± Thêm phát sinh</button></div>'
        : '<p class="hint">Lưu công trình trước, sau đó mở lại để thêm phát sinh.</p>')

      + '<label class="fld" style="margin-top:14px"><span><i class="ico i-clip"></i>Yêu cầu của đối tác</span>'
      + '<textarea id="pj_request" rows="3">' + esc(p.request || '') + '</textarea></label>'
      + '<label class="fld" style="margin-top:14px"><span><i class="ico i-note"></i>Ghi chú phát sinh (báo khách)</span>'
      + '<textarea id="pj_note">' + esc(p.note) + '</textarea></label>'
      + (p.id ? historyBox(p.id) : ''),
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu công trình', cls: 'primary', act: pjSave },
    ],
  });
  pjRenderAdv();
  renderArBox();
  pjRecalc();
  pjFolderPreview();
  setTimeout(function(){ document.getElementById('pj_name').focus(); }, 60);
}

function pjRead(){
  return {
    id: PD.id,
    area: docSo(document.getElementById('pj_area').value),
    unit_price: docTien(document.getElementById('pj_price').value),
    factor: docSo(document.getElementById('pj_factor').value) || 1,
    permit_fee: docTien(document.getElementById('pj_permit').value),
    arising_fee: docTien(document.getElementById('pj_arising').value),
    fixed_fee: document.getElementById('pj_fixed') ? docTien(document.getElementById('pj_fixed').value) : 0,
  };
}

/** Loại việc đang chọn trong hộp thoại công trình có phải Thẩm tra không. */
function pjIsThamTra(){
  var c = document.getElementById('pj_cat');
  var v = c ? c.value : '';
  return !!v && /th[aẩ]m tra/i.test(catName(v) + ' ' + v);
}

/** Dùng chung cho hộp thoại công trình (quản lý) và hộp thoại công việc (nhân viên). */
function pjRecalc(){
  var fb = document.getElementById('pj_floorBtn');
  if (fb) fb.innerHTML = PD.floors.length
    ? '<i class="ico i-layers"></i>Bảng tầng (' + PD.floors.length + ' tầng — ' + dienTichVn(pjFloorTotal()) + ' m²)'
    : '<i class="ico i-layers"></i>Tính diện tích theo tầng';
  if (!document.getElementById('pj_amount')) return;   // hộp thoại công việc: không có tiền

  var tt = pjIsThamTra();
  var fw = document.getElementById('pj_fixedWrap'), pw = document.getElementById('pj_permitWrap');
  if (fw) fw.style.display = tt || num(docTien(document.getElementById('pj_fixed').value)) ? '' : 'none';
  if (pw) pw.style.visibility = tt ? 'hidden' : '';
  var v = pjRead();
  var amount = projectAmount(v);
  var adv = PD.advances.reduce(function(s, a){ return s + num(a.amount); }, 0);
  document.getElementById('pj_amount').textContent = money(amount);
  document.getElementById('pj_adv').textContent = money(adv);
  document.getElementById('pj_remain').textContent = money(amount - adv);
  var f = v.fixed_fee > 0 ? 'Giá nhập thẳng ' + moneyPlain(v.fixed_fee)
        : dienTichVn(v.area) + ' × ' + moneyPlain(v.unit_price) + ' × ' + heSoVn(v.factor);
  if (v.permit_fee) f += ' + ' + moneyPlain(v.permit_fee);
  if (v.arising_fee) f += ' + ' + moneyPlain(v.arising_fee);
  if (approvedArising(v.id)) f += ' + ' + moneyPlain(approvedArising(v.id)) + ' (PS đã duyệt)';
  document.getElementById('pj_formula').textContent = '( ' + f + ' )';
}

function pjFloorTotal(){
  return PD.floors.reduce(function(s, f){ return s + num(f.area); }, 0);
}

function pjPartnerChanged(){
  pjFolderPreview();
  var sel = document.getElementById('pj_partner');
  var price = num(sel.options[sel.selectedIndex].dataset.price);
  var cur = docTien(document.getElementById('pj_price').value);
  if (price && !cur) document.getElementById('pj_price').value = moneyPlain(price);
  // Đang tích xin phép mà chưa có số tiền -> lấy phí xin phép của đối tác mới chọn
  if (document.getElementById('pj_permit_on').checked && !docTien(document.getElementById('pj_permit').value)){
    var pp = num(sel.options[sel.selectedIndex].dataset.permit);
    if (pp) document.getElementById('pj_permit').value = moneyPlain(pp);
  }
  pjRecalc();
}

/** Tích "Có xin phép XD": điền phí của đối tác (nếu ô đang trống); bỏ tích: xóa số tiền. */
function pjPermitToggle(){
  var on = document.getElementById('pj_permit_on').checked, box = document.getElementById('pj_permit');
  if (on && !docSo(box.value)){
    var sel = document.getElementById('pj_partner');
    var pp = num(sel.options[sel.selectedIndex].dataset.permit);
    if (pp) box.value = moneyPlain(pp);
    else toast('Đối tác này chưa có phí xin phép — nhập số tiền vào ô bên dưới, hoặc vào trang Đối tác để đặt phí.', 'err');
  }
  if (!on) box.value = '';
  pjRecalc();
}

function pjRenderAdv(){
  var box = document.getElementById('pj_advBox');
  if (!PD.advances.length){
    box.innerHTML = '<p class="hint" style="margin:0">Chưa có lần tạm ứng nào.</p>';
    return;
  }
  box.innerHTML = '<div class="tablewrap" style="box-shadow:none;max-height:200px"><table class="mcard advcard">'
    + '<thead><tr><th class="stt">#</th><th class="mid">Ngày</th><th class="num">Số tiền</th>'
    + '<th>Ghi chú</th><th style="width:88px"></th></tr></thead><tbody>'
    + PD.advances.map(function(a, i){
        return '<tr><td class="stt">' + (i+1) + '</td>'
          + '<td class="mid">' + vn(a.advance_date) + '</td>'
          + '<td class="num"><b>' + money(a.amount) + '</b></td>'
          + '<td>' + esc(a.note) + '</td>'
          + '<td class="mid"><button class="btn ghost sm" onclick="pjEditAdv(' + i + ')">Sửa</button>'
          + '<button class="btn ghost sm" style="color:#C2303B" onclick="pjDelAdv(' + i + ')"><i class="ico i-x"></i></button></td></tr>';
      }).join('')
    + '</tbody></table></div>';
  cardLabels(box.querySelector('table'));
}

function pjAddAdv(){ advDlg(null); }
function pjEditAdv(i){ advDlg(i); }

function pjDelAdv(i){
  PD.advances.splice(i, 1);
  pjRenderAdv(); pjRecalc();
}

function pjPayFull(){
  var amount = projectAmount(pjRead());
  var adv = PD.advances.reduce(function(s, a){ return s + num(a.amount); }, 0);
  var remain = amount - adv;
  if (remain <= 0) return toast('Công trình này đã thu đủ.', 'ok');
  PD.advances.push({ advance_date: TODAY, amount: remain, note: 'Thanh toán hết' });
  pjRenderAdv(); pjRecalc();
  toast('Đã thêm khoản thu ' + money(remain) + '. Nhớ bấm “Lưu công trình”.', 'ok');
}

function advDlg(i){
  var a = i === null ? { advance_date: TODAY, amount: '', note: '' } : PD.advances[i];
  openDlg({
    nested: true,
    title: i === null ? 'Thêm lần tạm ứng' : 'Sửa lần tạm ứng',
    body: '<div class="grid2">'
        + '<label class="fld"><span>Ngày tạm ứng</span>'
        + '<input type="date" id="ad_date" value="' + (a.advance_date || TODAY) + '"></label>'
        + '<label class="fld"><span>Số tiền (đ)</span>'
        + '<input type="text" inputmode="decimal" id="ad_amount" value="'
        + (num(a.amount) ? moneyPlain(a.amount) : '') + '"></label></div>'
        + '<label class="fld"><span>Ghi chú</span>'
        + '<input type="text" id="ad_note" value="' + esc(a.note) + '"></label>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Xong', cls: 'primary', act: function(){
          var rec = {
            id: a.id || null,
            advance_date: document.getElementById('ad_date').value || TODAY,
            amount: docTien(document.getElementById('ad_amount').value),
            note: document.getElementById('ad_note').value,
          };
          if (rec.amount <= 0) return toast('Số tiền phải lớn hơn 0.', 'err');
          if (i === null) PD.advances.push(rec); else PD.advances[i] = rec;
          closeDlg(); pjRenderAdv(); pjRecalc();
        } },
    ],
  });
  setTimeout(function(){
    var el = document.getElementById('ad_amount'); el.focus(); el.select();
  }, 60);
}

/** Xuất bảng tầng đang mở ra file Excel (cùng kiểu file công nợ) để gửi khách hàng. */
function flExport(work){
  if (!PD || !PD.id) return toast('Lưu công trình trước rồi mới xuất được.', 'err');
  var rows = work.filter(function(f){ return num(f.area) > 0 || String(f.name || '').trim(); });
  if (!rows.length) return toast('Bảng tầng đang trống.', 'err');
  var ps = document.getElementById('wk_partner') || document.getElementById('pj_partner');   // đối tác đang chọn (có thể chưa lưu)
  call('apiExportFloors', [PD.id, rows, ps ? { partner_id: ps.value || '' } : {}]).then(function(r){
    document.getElementById('fl_export').innerHTML = '<div class="fl-exp"><i class="ico i-check"></i>Đã tạo file <b>' + esc(r.name) + '</b> ('
      + r.count + ' tầng) trên Google Drive của bạn. '
      + '<a class="btn sm" href="' + esc(r.xlsxUrl) + '" target="_blank" rel="noopener"><i class="ico i-down"></i>Tải bản .xlsx</a> '
      + '<a class="btn sm primary" href="' + esc(r.url) + '" target="_blank" rel="noopener">Mở trên Google Sheets</a></div>';
  }).catch(fail);
}

function pjOpenFloors(){
  var pd = PD;
  var reopen = document.getElementById('wk_status') ? workDlg : openProject;
  var work = PD.floors.map(function(f){ return Object.assign({}, f); });
  if (!work.length) work.push(newFloor(1));
  openDlg({
    nested: true,
    wide: true,
    title: 'Tính diện tích theo tầng',
    body: '<div id="fl_box"></div>'
        + '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm primary" '
        + 'onclick="flAdd()">+ Thêm tầng</button>'
        + '<button class="btn sm" onclick="mtToggle()"><i class="ico i-calc"></i>Máy tính</button></div>'
        + '<div class="sumline"><span>Tổng diện tích:</span> <b id="fl_total">0</b> <span>m²</span></div>'
        + '<div id="fl_export"></div>',
    buttons: [
      { icon: 'down', label: 'Xuất Excel gửi khách', act: function(){ flExport(work); } },
      { label: 'Hủy', act: closeDlg },
      { icon: 'save', label: 'Lưu & dùng tổng diện tích', cls: 'primary', act: function(){
          var list = work.filter(function(f){ return num(f.area) > 0 || String(f.name || '').trim(); });
          var apply = function(){
            PD.floors = list;
            var ar = document.getElementById('pj_area');
            if (ar) ar.value = dienTichVn(pjFloorTotal());
            closeDlg(); pjRecalc();
          };
          // Công trình mới (chưa có mã) thì lưu cùng nút "Lưu" của cửa sổ ngoài như cũ
          if (!PD.id) { apply(); return toast('Bấm "Lưu" công trình để ghi bảng tầng.', 'ok'); }
          var base = { area: pd.base.area, floors: pd.base.floors };
          call('apiSaveFloors', [pd.id, list, base]).then(function(r){
            pd.base.area = r.area;
            pd.base.floors = JSON.parse(JSON.stringify(list));
            pd.floors = list;
            if (PD === pd && document.getElementById('mask').classList.contains('on')){
              var ar = document.getElementById('pj_area');
              if (ar) ar.value = dienTichVn(r.area);
              if (topLevel() === 2 && document.getElementById('fl_box')) closeDlg();
              pjRecalc();
            }
            DB.floors = DB.floors.filter(function(f){ return String(f.project_id) !== String(pd.id); })
              .concat(list.map(function(f, i){ return Object.assign({}, f, { project_id: pd.id, ord: i + 1 }); }));
            var pr = DB.projects.filter(function(x){ return String(x.id) === String(pd.id); })[0];
            if (pr) pr.area = r.area;
            toast('Đã lưu bảng tầng (' + list.length + ' tầng — ' + dienTichVn(r.area) + ' m²).', 'ok');
           renderAll();
          }).catch(function(e){ projectSaveError(e, pd, reopen); });
        } },
    ],
  });
  window.flAdd = function(){ work.push(newFloor(work.length + 1)); flRender(); };
  window.flDel = function(i){ work.splice(i, 1); flRender(); };
  window.flEdit = function(i, key, val){
    work[i][key] = key === 'name' ? val : docSo(val);
    if (key === 'length' || key === 'width') work[i].area = work[i].length * work[i].width;
    flRender();
  };
  flRender();

  function flRender(){
    document.getElementById('fl_box').innerHTML =
      '<div class="tablewrap" style="box-shadow:none;max-height:320px"><table class="mcard flcard">'
      + '<thead><tr><th class="stt">#</th><th>Tên tầng</th><th class="num">Dài (m)</th>'
      + '<th class="num">Rộng (m)</th><th class="num">Diện tích (m²)</th><th style="width:44px"></th></tr></thead><tbody>'
      + work.map(function(f, i){
          return '<tr><td class="stt">' + (i+1) + '</td>'
            + '<td><input type="text" value="' + esc(f.name) + '" onchange="flEdit(' + i + ',\'name\',this.value)"></td>'
            + '<td><input type="text" inputmode="decimal" style="text-align:right" value="'
            + (num(f.length) ? dienTichVn(f.length) : '') + '" onchange="flEdit(' + i + ',\'length\',this.value)"></td>'
            + '<td><input type="text" inputmode="decimal" style="text-align:right" value="'
            + (num(f.width) ? dienTichVn(f.width) : '') + '" onchange="flEdit(' + i + ',\'width\',this.value)"></td>'
            + '<td><input type="text" inputmode="decimal" style="text-align:right" value="'
            + (num(f.area) ? dienTichVn(f.area) : '') + '" onchange="flEdit(' + i + ',\'area\',this.value)"></td>'
            + '<td class="mid"><button class="btn ghost sm" style="color:#C2303B" onclick="flDel(' + i + ')"><i class="ico i-x"></i></button></td></tr>';
        }).join('')
      + '</tbody></table></div>';
    cardLabels(document.querySelector('#fl_box table'));
    document.getElementById('fl_total').textContent =
      dienTichVn(work.reduce(function(s, f){ return s + num(f.area); }, 0));
  }
}

function newFloor(n){
  return { name: n === 1 ? 'Tầng trệt' : 'Tầng ' + (n-1), length: 0, width: 0, area: 0 };
}

/** Loại việc có thư mục trên Drive (Thiết kế, Thẩm tra) để chọn khi thêm công trình. */
function newProjectCats(){
  return workCategories().filter(function(c){ return /thi[eế]t k[eế]|th[aẩ]m tra/i.test(catName(c) + ' ' + c); });
}

/** Xem trước tên thư mục sẽ tạo: số tiếp theo + tên + (đối tác). Máy chủ tính lại số theo Drive khi lưu. */
function pjFolderPreview(){
  var box = document.getElementById('pj_folderPrev');
  var catEl = document.getElementById('pj_cat');
  if (!box || !catEl || PD.id) return;
  var cat = catEl.value;
  if (!cat || !(DB.settings || {}).drive_root_id){
    box.innerHTML = cat ? '<i class="ico i-warn"></i>Chưa liên kết thư mục Google Drive — công trình chỉ lưu trong app.'
                        : 'Không tạo thư mục trên Drive.';
    return;
  }
  var max = 0, pad = 2;
  DB.projects.forEach(function(p){
    if (p.category !== cat) return;
    var m = /^(\d{1,4})/.exec(String(p.folder_name || ''));
    if (m){ max = Math.max(max, Number(m[1])); pad = Math.max(pad, m[1].length); }
    else if (num(p.ord)) max = Math.max(max, num(p.ord));
  });
  var nm = document.getElementById('pj_name').value.trim() || 'Tên công trình';
  var ps = document.getElementById('pj_partner');
  var pt = ps.value ? DB.partners.filter(function(x){ return String(x.id) === ps.value; })[0] : null;
  var hint = pt ? String(pt.name || '').trim() : '';
  if (/\([^()]+\)\s*$/.test(nm)) hint = '';
  var no = ('0000' + (max + 1)).slice(-pad);
  box.innerHTML = '<i class="ico i-folder"></i>Sẽ tạo thư mục: <b>' + esc(catLabel(cat)) + ' › ' + esc(no + '. ' + nm + (hint ? ' (' + hint + ')' : '')) + '</b>';
}

function pjMakeFolder(id){
  call('apiCreateProjectFolder', [id]).then(function(name){
    closeDlg();
    return reloadAll().then(function(){ toast('Đã tạo thư mục “' + name + '” trên Drive.', 'ok'); });
  }).catch(fail);
}

function pjSave(){
  var pd = PD;
  var v = pjRead();
  var rec = {
    id: PD.id,
    name: document.getElementById('pj_name').value.trim(),
    partner_id: document.getElementById('pj_partner').value || null,
    create_date: document.getElementById('pj_create').value,
    deliver_date: document.getElementById('pj_deliver').value,
    assignee: document.getElementById('pj_assignee').value,
    done_date: document.getElementById('pj_done').value,
    area: v.area, unit_price: v.unit_price, factor: v.factor,
    permit_fee: v.permit_fee, arising_fee: v.arising_fee, fixed_fee: v.fixed_fee,
    note: document.getElementById('pj_note').value,
    request: document.getElementById('pj_request').value,
    category: document.getElementById('pj_cat').value,
    permit: document.getElementById('pj_permit_on').checked,
    status: document.getElementById('pj_status').value,
    floors: PD.floors,
    advances: PD.advances,
    base: PD.base,
  };
  if (!rec.name) return toast('Tên công trình không được để trống.', 'err');
  var wasNew = !PD.id;
  call('apiSaveProject', [rec]).then(function(id){
    closeDlg(); SEL.tblProjects = id;
    return reloadAll().then(function(){ return id; });
  }).then(function(id){
    var np = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
    toast(wasNew && np && np.drive_id ? 'Đã lưu và tạo thư mục “' + np.folder_name + '” trên Drive.' : 'Đã lưu công trình.', 'ok');
  }).catch(function(e){ projectSaveError(e, pd, openProject); });
}

/* ==================================================== TRANG CÔNG NỢ */

/** Ô chọn đối tác để lọc (trang Công việc, Công trình). Giữ lựa chọn cũ khi vẽ lại. */
function fillPartnerFilter(id){
  var sel = document.getElementById(id), cur = sel.value;
  sel.innerHTML = '<option value="">Tất cả đối tác</option>'
    + DB.partners.slice().sort(function(a, b){ return String(a.name).localeCompare(String(b.name), 'vi'); })
      .map(function(p){ return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('')
    + '<option value="none">— Chưa gán đối tác —</option>';
  sel.value = cur;
  if (sel.value !== cur) sel.value = '';
  sel.classList.toggle('on', !!sel.value);
  return sel.value;
}
function partnerPass(r, pf){
  if (!pf) return true;
  return pf === 'none' ? !r.partner_id : String(r.partner_id) === pf;
}

function renderDebtPartnerSelect(){
  var sel = document.getElementById('debtPartner');
  var cur = sel.value;
  sel.innerHTML = '<option value="">(Tất cả đối tác)</option>' + DB.partners.map(function(p){
    return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
  }).join('');
  sel.value = cur;
}

function renderDebt(){
  var pid = document.getElementById('debtPartner').value || null;
  var all = debtRows(pid);
  var unpriced = noPriceCount(DB.projects);
  document.getElementById('debtNoPrice').innerHTML = unpriced ? noPriceNote(unpriced) : '';
  var tot = all.reduce(function(t, r){ return t + r.remain; }, 0);
  var psN = all.filter(function(r){ return r.ps > 0; }), psTot = psN.reduce(function(t, r){ return t + r.ps; }, 0);
  document.getElementById('agingCards').innerHTML =
      '<div class="' + cardTone('red', tot) + '"><div class="t">Tổng còn phải thu</div><div class="v">' + money(tot) + '</div>'
    + '<div class="s">' + all.length + ' công trình chưa thu đủ</div></div>'
    + '<div class="' + cardTone('violet', psTot) + '"><div class="t">Trong đó: phát sinh chưa thu</div><div class="v">' + money(psTot) + '</div>'
    + '<div class="s">' + psN.length + ' công trình có phát sinh chưa thu</div></div>';

  document.getElementById('debtAges').innerHTML = all.length ? '<span class="hint">Tuổi nợ:</span>' + DEBT_BUCKETS.map(function(b){
    var g = all.filter(function(r){ return b.test(r.age); });
    return '<button type="button" class="whochip age-' + b.cls + (DEBT_AGE === b.k ? ' on' : '') + '" onclick="debtSetAge(\'' + b.k + '\')"' + (g.length || DEBT_AGE === b.k ? '' : ' disabled') + '>'
      + b.lb + ' <b>' + g.length + '</b> · ' + money(g.reduce(function(t, r){ return t + r.remain; }, 0)) + '</button>';
  }).join('') : '';

  var rows = applySort('tblDebt', DEBT_AGE ? all.filter(function(r){ return debtBucket(r.age).k === DEBT_AGE; }) : all);
  // Dòng không còn hiện (đổi đối tác / tuổi nợ, đã thu đủ) thì bỏ chọn, tránh ghi nhận nhầm
  DEBT_SEL = DEBT_SEL.filter(function(id){ return rows.some(function(r){ return String(r.id) === id; }); });
  var tb = document.querySelector('#tblDebt tbody');
  tb.innerHTML = rows.length ? rows.map(function(r){
    var b = debtBucket(r.age);
    var tip = r.age < 0 ? 'Chưa hoàn thành' : (r.ageBase === 'done' ? 'Tính từ ngày hoàn thành ' : 'Chưa ghi ngày hoàn thành — tạm tính từ ngày nhận ') + vn(r.ageFrom);
    return '<tr class="' + (r.ps > 0 ? 'ps' : '') + '" data-id="' + r.id + '"'
      + ' onclick="pick(\'tblDebt\',' + r.id + ',event)" ondblclick="openProject(' + r.id + ')">'
      + '<td class="ck" onclick="event.stopPropagation()" ondblclick="event.stopPropagation()"><label><input type="checkbox" onchange="debtTick(' + r.id + ')" aria-label="Chọn ' + esc(r.name) + '"></label></td>'
      + '<td class="nm"><b>' + esc(r.name) + '</b>' + psChip(r.ps, r.psText, true) + '</td>'
      + '<td class="mid" data-l="Đối tác">' + (esc(r.partner) || '—') + '</td>'
      + '<td class="mid" data-l="Tuổi nợ"><span class="chip ' + b.cls + '" title="' + esc(tip) + '">' + (r.age < 0 ? 'Chưa xong' : (r.ageBase === 'done' ? '' : '≈ ') + r.age + ' ngày') + '</span></td>'
      + '<td class="num" data-l="Thành tiền">' + money(r.amount) + '</td>'
      + '<td class="num" data-l="Đã thu">' + money(r.advanced) + '</td>'
      + '<td class="num" data-l="Còn phải thu"><b style="color:#C2303B">' + money(r.remain) + '</b></td></tr>';
  }).join('') : '<tr><td colspan="7" class="empty">' + (all.length ? 'Không có khoản nợ nào ở nhóm này.' : unpriced ? 'Chưa có khoản nợ nào.' : 'Không còn công nợ nào.') + '</td></tr>';
  markDebtSel();
}

var DEBT_AGE = '';   // nhóm tuổi nợ đang lọc
function debtSetAge(k){ DEBT_AGE = DEBT_AGE === k ? '' : k; renderDebt(); }
function debtTick(id){ pick('tblDebt', id, { ctrlKey: true, tick: true }); }

function debtSelectAll(on){
  DEBT_SEL = [];
  if (on !== false) document.querySelectorAll('#tblDebt tbody tr[data-id]').forEach(function(tr){ DEBT_SEL.push(tr.dataset.id); });
  markDebtSel();
}

/* ---------- Tin nhắn nhắc nợ: soạn sẵn, sửa được trước khi chép dán vào Zalo */
function debtMsgText(rows, partner, tk){
  var total = rows.reduce(function(t, r){ return t + r.remain; }, 0);
  return 'Kính gửi ' + partner + ',\n'
    + ((DB.settings || {}).export_org || 'Bên em') + ' xin gửi công nợ thiết kế đến ngày ' + vn(TODAY) + ':\n'
    + rows.map(function(r, i){
        return (i + 1) + '. ' + r.name + ': ' + money(r.remain) + (r.advanced > 0 ? ' (tổng ' + money(r.amount) + ', đã nhận ' + money(r.advanced) + ')' : '');
      }).join('\n')
    + '\nTổng cộng: ' + money(total)
    + (tk ? '\nTài khoản nhận: ' + tk : '')
    + '\nNhờ anh/chị kiểm tra và thanh toán giúp. Xin cảm ơn!';
}
var DEBT_MSG = null;
function debtMsgDlg(){
  var shown = [];
  document.querySelectorAll('#tblDebt tbody tr[data-id]').forEach(function(tr){ shown.push(tr.dataset.id); });
  var rows = debtRows().filter(function(r){ return shown.indexOf(String(r.id)) >= 0; }), skip = 0;
  if (DEBT_SEL.length) rows = rows.filter(function(r){ return DEBT_SEL.indexOf(String(r.id)) >= 0; });
  else {   // không chọn dòng nào: chỉ nhắc công trình đã xong
    var done = rows.filter(function(r){ return r.age >= 0; });
    skip = rows.length - done.length; rows = done;
  }
  if (!rows.length) return toast(skip ? 'Các công trình này chưa hoàn thành. Muốn vẫn nhắc thì tích chọn công trình.' : 'Không có công nợ để nhắc.', 'err');
  if (rows.some(function(r){ return r.partner !== rows[0].partner; })) return toast('Hãy chọn một đối tác (hoặc tích các công trình của cùng một đối tác).', 'err');
  if (!rows[0].partner) return toast('Công trình chưa gán đối tác.', 'err');
  var c = dqCfg();
  DEBT_MSG = { rows: rows, partner: rows[0].partner, tk: [c.cty.tk || '', c.cty.tk_cty || ''] };
  openDlg({
    title: '<i class="ico i-clip"></i>Tin nhắn nhắc nợ — ' + esc(rows[0].partner),
    body: '<label class="fld"><span>Tài khoản nhận tiền</span><select id="dm_tk" onchange="debtMsgFill()">'
      + '<option value="0">Tài khoản cá nhân</option><option value="1">Tài khoản công ty</option><option value="">Không ghi tài khoản</option></select></label>'
      + '<label class="fld"><span>Nội dung (sửa được trước khi chép)</span><textarea id="dm_text" rows="12"></textarea></label>'
      + (skip ? '<p class="hint">Đã bỏ qua ' + skip + ' công trình chưa hoàn thành. Muốn nhắc cả thì tích chọn công trình trong bảng.</p>' : ''),
    buttons: [{ label: 'Đóng', act: closeDlg },
      { icon: 'clip', label: 'Chép tin nhắn', cls: 'primary', act: function(){ copyText(document.getElementById('dm_text').value, 'Đã chép — dán vào Zalo để gửi.'); } }],
  });
  debtMsgFill();
}
function debtMsgFill(){
  var k = document.getElementById('dm_tk').value;
  document.getElementById('dm_text').value = debtMsgText(DEBT_MSG.rows, DEBT_MSG.partner, k === '' ? '' : DEBT_MSG.tk[Number(k)]);
}

function debtMarkPaid(){
  if (!DEBT_SEL.length){
    return toast('Hãy tích chọn ít nhất một công trình.', 'err');
  }
  var m = metricsMap(), total = 0;
  DEBT_SEL.forEach(function(id){
    var met = m[String(id)];
    if (met && met.remain > 0) total += met.remain;
  });
  confirmDlg('Ghi nhận thu đủ',
    'Ghi nhận thu đủ cho <b>' + DEBT_SEL.length + ' công trình</b>, tổng <b>' + money(total) + '</b>?<br>'
    + '<span class="hint">Mỗi công trình được thêm một lần tạm ứng đúng bằng số còn phải thu, '
    + 'ghi ngày hôm nay.</span>',
    function(){
      call('apiMarkPaidFull', [DEBT_SEL, 'Thanh toán hết']).then(function(n){
        closeDlg(); DEBT_SEL = [];
        return reloadAll().then(function(){ toast('Đã ghi nhận thu đủ ' + n + ' công trình.', 'ok'); });
      }).catch(fail);
    }, 'success');
}

/* ==================================================== TRANG CÔNG VIỆC (mọi tài khoản)

   Giống sheet Excel "Công việc cần làm": nhóm theo loại việc (thư mục cấp 1 trên Drive),
   trong nhóm xếp theo số thứ tự đầu tên thư mục. Không có cột tiền nào ở đây — nhân viên
   cũng không nhận được dữ liệu tiền từ server.                                          */

/** Tình trạng trống (công trình cũ, chưa đồng bộ lại) coi như "Mới nhận". */
var DEFAULT_STATUS = 'Mới nhận';
/** "Đã gửi bản vẽ" coi như "Hoàn thành" (bỏ mục này khỏi danh sách). */
function statusOf(s){
  s = String(s || '').trim();
  if (/^đ[ãa] g[ửu]i b[ảa]n v[ẽe]$/i.test(s)) return 'Hoàn thành';
  return s || DEFAULT_STATUS;
}
function statusChip(s){
  s = statusOf(s);
  var cls = isDoneStatus(s) ? 'green' : /^m[ớo]i nh[ậa]n$/i.test(s) ? 'fresh' : /^(ch[ưu]a xong|ch[ờo] )/i.test(s) ? 'amber' : 'blue';
  return '<span class="chip ' + cls + '">' + esc(s) + '</span>';
}
var STATUS_LIST = ['Mới nhận', 'Đang làm', 'Chờ thông tin', 'Đang chỉnh sửa', 'Hoàn thành'];

/** Giữ nguyên tình trạng cũ nếu công trình có chữ riêng ngoài danh sách. */
function statusSelect(id, current){
  var key = statusOf(current).toLowerCase(), found = false;
  var opts = STATUS_LIST.map(function(s){
    var selected = s.toLowerCase() === key;
    if (selected) found = true;
    return '<option value="' + esc(s) + '"' + (selected ? ' selected' : '') + '>' + esc(s) + '</option>';
  }).join('');
  if (!found) opts += '<option value="' + esc(current) + '" selected>' + esc(current) + '</option>';
  return '<select id="' + id + '" onchange="doneToggle(\'' + id.slice(0, 2) + '\')">' + opts + '</select>';
}

function catCmp(a, b){ return String(a).localeCompare(String(b), 'vi', { numeric: true }); }

/* --------------------------------------------- Loại việc (thư mục cấp 1) — tên hiển thị có dấu
   Thư mục trên máy để không dấu cho dễ đọc ("1. Thiet ke"), giao diện hiện "1. Thiết kế". */

var CAT_VI = {
  'thiet ke': 'Thiết kế', 'tham tra': 'Thẩm tra', 'tham dinh': 'Thẩm định', 'giam sat': 'Giám sát',
  'thi cong': 'Thi công', 'du toan': 'Dự toán', 'khao sat': 'Khảo sát', 'quyet toan': 'Quyết toán',
  'tu van': 'Tư vấn', 'xin phep': 'Xin phép', 'hoan cong': 'Hoàn công', 'cai tao': 'Cải tạo',
  'ket cau': 'Kết cấu', 'kien truc': 'Kiến trúc', 'dien nuoc': 'Điện nước', 'noi that': 'Nội thất',
};
var CAT_ICON = { 'thiet ke': 'edit', 'tham tra': 'search', 'giam sat': 'helmet', 'thi cong': 'layers', 'du toan': 'calc' };

function viKey(s){
  // Bỏ dấu: tách chữ và dấu (NFD) rồi xóa khối dấu kết hợp U+0300–U+036F
  return String(s || '').normalize('NFD').replace(new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g'), '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "1. Thiet ke" -> { pre: "1. ", name: "Thiết kế", key: "thiet ke" } */
function catParts(c){
  var m = String(c || '').match(/^(\s*\d+\s*[.\-_)]?\s*)(.*)$/);
  var pre = m && m[2] ? m[1] : '', raw = m && m[2] ? m[2] : String(c || '');
  var key = viKey(raw);
  return { pre: pre, name: CAT_VI[key] || raw, key: key };
}
function catName(c){ return catParts(c).name; }                 // "Thiết kế"
function catLabel(c){ var p = catParts(c); return p.pre + p.name; }  // "1. Thiết kế"

var WK_ALL = '__all', WK_NONE = '__none';
var WK_CAT = '';   // loại việc đang xem (tab bên trái)

/** Tab bên trái: một tab mỗi loại việc + "Khác" (nếu có) + "Tất cả". */
function renderWorkNav(){
  var cats = workCategories();
  var cnt = {}, none = 0;
  DB.projects.forEach(function(p){ if (p.category) cnt[p.category] = (cnt[p.category] || 0) + 1; else none++; });
  var tabs = cats.map(function(c){ return { cat: c, label: catName(c), n: cnt[c], ic: CAT_ICON[catParts(c).key] || 'folder' }; });
  if (none) tabs.push({ cat: WK_NONE, label: 'Khác', n: none, ic: 'folder' });
  tabs.push({ cat: WK_ALL, label: 'Tất cả', n: DB.projects.length, ic: 'list' });
  if (!WK_CAT || !tabs.some(function(t){ return t.cat === WK_CAT; })) WK_CAT = tabs[0].cat;
  var onWork = document.getElementById('page-work').classList.contains('on');
  document.getElementById('navWork').innerHTML = tabs.map(function(t){
    return '<button class="navbtn sub' + (onWork && t.cat === WK_CAT ? ' active' : '') + '" data-page="work"'
      + ' data-cat="' + esc(t.cat) + '" onclick="openWorkTab(this.dataset.cat)">'
      + '<i class="ic i-' + t.ic + '"></i><span class="lb">' + esc(t.label) + '</span>'
      + '<span class="navcount">' + t.n + '</span></button>';
  }).join('');
}

function openWorkTab(cat){
  WK_CAT = cat;
  SEL.tblWork = null;
  go('work');
  renderWork();
}

function workCategories(){
  var m = {};
  DB.projects.forEach(function(p){ if (p.category) m[p.category] = 1; });
  return Object.keys(m).sort(catCmp);
}

function arisingsOf(projectId){
  return (DB.arisings || []).filter(function(a){ return String(a.project_id) === String(projectId); })
    .sort(function(a, b){
      var c = arisingDate(a).localeCompare(arisingDate(b));
      return c || String(a.created_at).localeCompare(String(b.created_at));
    });
}

function fmtStamp(s){
  s = String(s || '');
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? vn(s.slice(0,10)) + s.slice(10) : s;
}

function folderUrl(id){ return 'https://drive.google.com/drive/folders/' + encodeURIComponent(id); }

/* --------------------------------------------- Thư mục đồng bộ trên máy tính này
   Trình duyệt không cho trang web mở thẳng ổ cứng. Hai cách:
   - "copy": chép đường dẫn, người dùng dán vào thanh địa chỉ Explorer.
   - "open": máy đã cài bộ "Mở 1 chạm" (mo-thu-muc/) -> liên kết qlct-open: mở Explorer.
   Đường dẫn gốc mỗi máy một khác nên lưu trong localStorage của máy đó. */

function localRoot(){ return lsGet('local_root'); }
function localMode(){ return lsGet('local_mode') || 'copy'; }

/** <gốc trên máy>\<thư mục loại việc>\<thư mục công trình> — dùng / nếu gốc là đường dẫn kiểu Mac. */
function localPath(p){
  var root = localRoot();
  if (!root || !p.drive_id) return '';
  var sep = root.indexOf('\\') < 0 && root.indexOf('/') >= 0 ? '/' : '\\';
  return [root.replace(/[\\\/]+$/, ''), p.category, p.folder_name || p.name].filter(String).join(sep);
}

function localBtn(p){
  var tip = localRoot() ? (localMode() === 'open' ? 'Mở thư mục trên máy' : 'Chép đường dẫn thư mục trên máy')
                        : 'Chưa khai báo thư mục trên máy này';
  return '<button class="btn ghost sm" title="' + tip + '" onclick="event.stopPropagation();openLocal(' + p.id + ')"><i class="ico i-monitor"></i></button>';
}

function openLocal(id){
  var p = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!p) return;
  if (!localRoot()){
    toast('Khai báo đường dẫn thư mục gốc trên máy này trước.', 'err');
    go('settings');
    setTimeout(function(){ document.getElementById('lc_root').focus(); }, 80);
    return;
  }
  var path = localPath(p);
  if (!p.folder_name) toast('Bấm “Đồng bộ Drive” một lần để lấy đúng tên thư mục.', 'err');
  if (localMode() === 'open'){
    // Máy chưa cài "Mở 1 chạm" thì trình duyệt im lặng không làm gì -> chép sẵn đường dẫn làm dự phòng.
    var a = document.createElement('a');
    a.href = 'qlct-open:' + encodeURIComponent(path);
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    copyText(path, 'Đang mở thư mục… Không thấy Explorer mở ra thì máy chưa cài “Mở 1 chạm” — đường dẫn đã chép sẵn, dán vào Explorer (Win+E, Ctrl+L, Ctrl+V).');
    return;
  }
  copyText(path, 'Đã chép đường dẫn. Mở Explorer (Win+E), bấm Ctrl+L, dán Ctrl+V, Enter.');
}

/** Dán nhầm đường dẫn sâu hơn (…\Work 2027\1. Thiet ke\01. Nhà A) -> cắt về thư mục gốc. */
function trimLocalRoot(v){
  v = String(v || '').trim().replace(/^"+|"+$/g, '').trim();
  var cats = {};
  ((DB && DB.projects) || []).forEach(function(p){ if (p.category) cats[String(p.category).toLowerCase()] = true; });
  var parts = v.split(/([\\\/])/);          // giữ cả dấu phân cách để ghép lại y nguyên
  for (var i = 2; i < parts.length; i += 2){
    if (cats[parts[i].trim().toLowerCase()]){ v = parts.slice(0, i - 1).join(''); break; }
  }
  return v.length > 3 ? v.replace(/[\\\/]+$/, '') : v;
}
/** Dòng tình trạng + gợi ý đường dẫn theo tên thư mục gốc đang dùng trên Drive. */
function renderLocalState(){
  var root = localRoot(), name = (DB.settings || {}).drive_root_name || '';
  document.getElementById('lc_root').value = root;
  document.getElementById('lc_mode').value = localMode();
  document.getElementById('lc_root').placeholder = 'VD: G:\\My Drive\\' + (name || 'Cong trinh 2026');
  document.getElementById('lc_state').innerHTML = root
    ? '<span class="chip green"><i class="ico i-check"></i>Đã lưu trên máy này</span>'
    : '<span class="chip amber"><i class="ico i-warn"></i>Máy này chưa lưu đường dẫn</span>'
      + (name ? '<span class="hint">Chọn đúng ổ Google Drive trên máy:</span>'
          + ['G', 'H', 'I'].map(function(d){
              var p = d + ':\\My Drive\\' + name;
              return '<button type="button" class="btn sm" data-p="' + esc(p) + '" onclick="pickLocal(this.dataset.p)">' + esc(p) + '</button>';
            }).join('') : '');
}
function pickLocal(p){ document.getElementById('lc_root').value = p; saveLocal(); }

function saveLocal(){
  var root = trimLocalRoot(document.getElementById('lc_root').value);
  var mode = document.getElementById('lc_mode').value;
  if (root === localRoot() && mode === localMode() && root) { renderLocalState(); return toast('Đã lưu thư mục cho máy này.', 'ok'); }
  lsSet('local_root', root);
  lsSet('local_mode', mode);
  if (localRoot() !== root) return toast('Trình duyệt trên máy này đang chặn lưu dữ liệu nên không nhớ được đường dẫn.', 'err');
  renderLocalState();
  renderWork();
  toast(root ? 'Đã lưu thư mục cho máy này.' : 'Đã xóa thư mục của máy này.', 'ok');
}

function localHelp(){
  openDlg({
    title: 'Lấy đường dẫn thư mục gốc trên máy',
    body: '<ol style="margin:0;padding-left:20px;line-height:1.8">'
        + '<li>Mở <b>File Explorer</b> (Win+E) › vào ổ <b>Google Drive</b> (thường là <b>G:</b>).</li>'
        + '<li>Mở tới thư mục gốc chứa <b>1. THIẾT KẾ</b>, <b>2. THẨM TRA</b>.</li>'
        + '<li>Bấm vào <b>thanh địa chỉ</b> phía trên, đường dẫn hiện ra dạng <code>G:\\My Drive\\…</code> › Ctrl+C.</li>'
        + '<li>Quay lại đây dán vào ô <b>Đường dẫn thư mục gốc</b> › <b>Lưu cho máy này</b>.</li></ol>'
        + '<div class="sect"><h4>Mở 1 chạm (Windows)</h4>'
        + '<p style="margin:0">Tải <b>bộ cài “Mở 1 chạm”</b> › chạy file vừa tải (Windows hỏi thì bấm <i>Thêm thông tin › Vẫn chạy</i>) › '
        + 'chọn “Mở thẳng thư mục” › Lưu. Lần đầu bấm <i class="ico i-monitor"></i>trình duyệt hỏi cho phép mở ứng dụng: tích '
        + '<i>Luôn cho phép</i> › Mở. Bộ cài không cần quyền quản trị, chỉ mở được thư mục có thật, không chạy file nào.</p></div>',
    buttons: [{ label: 'Đóng', cls: 'primary', act: closeDlg }],
  });
}

function workRows(){
  return DB.projects.map(function(p){
    var pend = 0, ok = 0;
    arisingsOf(p.id).forEach(function(a){
      if (a.status === 'pending') pend++;
      else if (a.status === 'approved') ok++;
    });
    return Object.assign({}, p, { partner_name: partnerName(p.partner_id), _pending: pend, _ok: ok });
  }).sort(function(a, b){
    if (!!a.category !== !!b.category) return a.category ? -1 : 1;   // không có loại việc -> cuối
    var c = catCmp(a.category || '', b.category || '');
    if (c) return c;
    var ao = a.ord === null || a.ord === undefined || a.ord === '';
    var bo = b.ord === null || b.ord === undefined || b.ord === '';
    if (ao !== bo) return ao ? 1 : -1;
    if (!ao && num(a.ord) !== num(b.ord)) return num(a.ord) - num(b.ord);
    return catCmp(a.name, b.name);
  });
}

var WK_WHO = '';   // lọc người phụ trách: '' tất cả | 'me' | 'none' | id
function whoPass(r, who){
  var a = String(r.assignee || '');
  return !who || (who === 'none' ? !a : a === (who === 'me' ? String(ME.uid) : who));
}
function wkSetWho(w){ WK_WHO = WK_WHO === w ? '' : w; renderWork(); }

/** Ô lọc người phụ trách + hàng nhãn "ai đang giữ bao nhiêu việc" (chỉ đếm việc chưa xong của tab đang xem). */
function renderWho(list){
  var sel = document.getElementById('wkWho'), cnt = {}, late = {};
  list.forEach(function(r){
    if (isDoneStatus(r.status) || r.folder_state === 'missing') return;
    var k = String(r.assignee || '') || 'none', d = deliverInfo(r);
    cnt[k] = (cnt[k] || 0) + 1;
    if (d && d.late) late[k] = (late[k] || 0) + 1;
  });
  var used = {};
  DB.projects.forEach(function(p){ if (p.assignee) used[String(p.assignee)] = 1; });
  var ids = (DB.people || []).filter(function(p){ return p.active || used[p.id]; }).map(function(p){ return p.id; });
  Object.keys(used).forEach(function(id){ if (ids.indexOf(id) < 0) ids.push(id); });
  sel.innerHTML = '<option value="">Mọi người phụ trách</option><option value="me">Việc của tôi</option><option value="none">Chưa giao</option>'
    + ids.map(function(id){ return '<option value="' + esc(id) + '">' + esc(personName(id)) + '</option>'; }).join('');
  sel.value = WK_WHO;
  if (sel.value !== WK_WHO){ WK_WHO = ''; sel.value = ''; }
  sel.classList.toggle('on', !!WK_WHO);
  var chips = ids.filter(function(id){ return cnt[id]; }).sort(function(x, y){ return cnt[y] - cnt[x]; });
  if (cnt.none) chips.push('none');
  document.getElementById('wkLoad').innerHTML = chips.length ? '<span class="hint">Đang giữ:</span>' + chips.map(function(id){
    return '<button type="button" class="whochip' + (WK_WHO === id ? ' on' : '') + (id === 'none' ? ' none' : '') + '" onclick="wkSetWho(\'' + esc(id) + '\')">'
      + (id === 'none' ? 'Chưa giao' : esc(personName(id))) + ' <b>' + cnt[id] + '</b>' + (late[id] ? ' <i>' + late[id] + ' trễ</i>' : '') + '</button>';
  }).join('') : '';
}

function renderWork(){
  var s = DB.settings || {};
  var fl = document.getElementById('wkFolder');
  fl.classList.toggle('hidden', !s.drive_root_id);
  if (s.drive_root_id) fl.href = folderUrl(s.drive_root_id);
  document.getElementById('wkSync').textContent = s.last_sync
    || (s.drive_root_id ? 'Chưa đồng bộ lần nào.' : 'Chưa liên kết thư mục Google Drive.');

  renderWorkNav();
  var all = WK_CAT === WK_ALL;
  document.getElementById('wkTitle').textContent = all ? 'Công việc · Tất cả'
    : 'Công việc · ' + (WK_CAT === WK_NONE ? 'Khác' : catName(WK_CAT));

  var kw = (document.getElementById('wkSearch').value || '').trim().toLowerCase();
  var flt = document.getElementById('wkFilter').value;
  var pf = fillPartnerFilter('wkPartner');
  renderWho(DB.projects.filter(function(r){ return all || (r.category || WK_NONE) === WK_CAT; }));
  var rows = workRows().filter(function(r){
    if (!whoPass(r, WK_WHO)) return false;
    if (!all && (r.category || WK_NONE) !== WK_CAT) return false;
    if (!partnerPass(r, pf)) return false;
    if (flt === 'notdone' && isDoneStatus(r.status)) return false;   // còn đang làm / mới nhận…
    if (flt === 'noarea' && num(r.area) > 0) return false;
    if (flt === 'donenoarea' && !doneNoArea(r)) return false;
    if (flt === 'late'){ var di = deliverInfo(r); if (!di || !(di.late || di.soon)) return false; }
    if (flt === 'pending' && !r._pending) return false;
    if (flt === 'nopartner' && r.partner_id) return false;
    if (flt === 'missing' && r.folder_state !== 'missing') return false;
    if (!kw) return true;
    return [r.name, r.partner_name, r.partner_hint, r.note, r.request, statusOf(r.status), personName(r.assignee)].some(function(v){
      return String(v || '').toLowerCase().indexOf(kw) >= 0;
    });
  });

  // Cảnh báo: công trình đã xong mà chưa có diện tích (tính theo loại việc đang xem, không theo ô lọc)
  var miss = workRows().filter(function(r){
    return doneNoArea(r) && (all || (r.category || WK_NONE) === WK_CAT) && r.folder_state !== 'missing';
  });
  // Cảnh báo hạn giao bản vẽ: trễ (đỏ) / còn ≤ 3 ngày (vàng)
  var lateL = [], soonL = [];
  workRows().forEach(function(r){
    if (!(all || (r.category || WK_NONE) === WK_CAT) || r.folder_state === 'missing') return;
    var di = deliverInfo(r);
    if (di && di.late) lateL.push(r); else if (di && di.soon) soonL.push(r);
  });
  var lb = document.getElementById('wkLate');
  if (lb){
    var lst = lateL.concat(soonL);
    lb.classList.toggle('hidden', !lst.length);
    lb.classList.toggle('soon', !lateL.length);
    lb.innerHTML = lst.length ? '<i class="ico i-alarm"></i><b>' + (lateL.length ? lateL.length + ' công trình trễ hạn giao bản vẽ' : '')
      + (lateL.length && soonL.length ? ', ' : '') + (soonL.length ? soonL.length + ' công trình sắp đến hạn' : '') + '</b> — '
      + lst.slice(0, 4).map(function(r){ return esc(r.name) + ' (' + deliverInfo(r).txt.toLowerCase() + ')'; }).join(', ')
      + (lst.length > 4 ? '…' : '')
      + ' <span class="warnbar-act">' + (flt === 'late' ? 'Đang lọc ✓' : 'Bấm để lọc ›') + '</span>' : '';
  }

  var wb = document.getElementById('wkWarn');
  wb.classList.toggle('hidden', !miss.length);
  wb.innerHTML = miss.length ? '<i class="ico i-warn"></i><b>' + miss.length + ' công trình đã xong nhưng chưa nhập diện tích</b> — '
    + miss.slice(0, 4).map(function(r){ return esc(r.name); }).join(', ') + (miss.length > 4 ? '…' : '')
    + ' <span class="warnbar-act">' + (flt === 'donenoarea' ? 'Đang lọc ✓' : 'Bấm để lọc ›') + '</span>' : '';

  var counts = {};
  rows.forEach(function(r){ var k = r.category || ''; counts[k] = (counts[k] || 0) + 1; });
  var html = '', last = null;
  rows.forEach(function(r){
    var c = r.category || '';
    if (all && c !== last){   // tab một loại việc thì không cần dòng nhóm
      html += '<tr class="grp"><td colspan="10">' + esc(c ? catLabel(c) : 'Khác — thêm tay, không có thư mục Drive')
        + ' · ' + counts[c] + ' công trình</td></tr>';
      last = c;
    }
    var gone = r.folder_state === 'missing';
    var partner = r.partner_name ? esc(r.partner_name)
      : (r.partner_hint ? '<span class="chip amber" title="Chưa gán đối tác — gợi ý từ tên thư mục">'
                          + esc(r.partner_hint) + '?</span>' : '—');
    var st = statusChip(r.status);
    var ps = '';
    if (r._pending) ps += '<span class="chip amber">' + r._pending + ' chờ duyệt</span> ';
    if (r._ok) ps += isAdmin() ? '<span class="chip green">+' + moneyPlain(approvedArising(r.id)) + '</span>'
                               : '<span class="chip green">' + r._ok + ' phát sinh</span>';
    html += '<tr class="' + (gone ? 'gone' : '') + '" data-id="' + r.id + '"'
      + ' onclick="pick(\'tblWork\',' + r.id + ',event)" ondblclick="workDlg(' + r.id + ')">'
      + '<td class="stt">' + (r.ord === null || r.ord === undefined ? '' : r.ord) + '</td>'
      + '<td class="nm"><b>' + esc(r.name) + '</b>' + (r.request ? ' <span title="Yêu cầu của đối tác: ' + esc(r.request) + '"><i class="ico i-clip"></i></span>' : '') + (r.permit === '1' ? ' <span class="chip blue" title="Có xin phép xây dựng">XPXD</span>' : '')
      + (gone ? ' <span class="chip red">thư mục đã xóa</span>'
          + (isAdmin() ? ' <button class="btn sm danger" title="Xóa hẳn công trình này khỏi phần mềm"'
              + ' onclick="event.stopPropagation();delProject(' + r.id + ')" ondblclick="event.stopPropagation()"><i class="ico i-trash"></i>Xóa</button>' : '')
        : '') + '</td>'
      + '<td class="mid" data-l="Đối tác">' + partner + '</td>'
      + '<td class="mid" data-l="Đã nhận / Hạn">' + recvCell(r) + '</td>'
      + '<td class="num" data-l="Diện tích (m²)">' + (num(r.area) ? '<b>' + dienTichVn(r.area) + '</b>'
                                          : (doneNoArea(r) ? '<span class="chip amber" title="Công trình đã xong — nhập diện tích để tính tiền"><i class="ico i-warn"></i>Xong · chưa nhập</span>'
                                                           : '<span class="chip amber">chưa nhập</span>')) + '</td>'
      + '<td class="mid" data-l="Tình trạng">' + st + (r.updated_at ? '<br><span class="hint upd" title="Lần cập nhật gần nhất">' + esc(r.updated_by || '')
          + '<br>' + fmtStamp(r.updated_at) + '</span>' : '') + '</td>'
      + '<td class="mid" data-l="Phụ trách">' + (r.assignee ? '<b>' + esc(personName(r.assignee)) + '</b>' : '<span class="hint">Chưa giao</span>') + '</td>'
      + '<td class="mid' + (ps ? '' : ' nil') + '" data-l="Phát sinh">' + (ps || '—') + '</td>'
      + noteCell(r.note)
      + '<td class="mid' + (r.drive_id ? '' : ' nil') + '" data-l="Thư mục">' + (r.drive_id ? '<a href="' + folderUrl(r.drive_id) + '" target="_blank" rel="noopener"'
          + ' onclick="event.stopPropagation()" title="Mở thư mục trên Drive"><i class="ico i-folder"></i></a> ' + localBtn(r) : '') + '</td></tr>';
  });
  document.querySelector('#tblWork tbody').innerHTML = html
    || '<tr><td colspan="10" class="empty">' + (DB.projects.length ? 'Không có công trình nào khớp bộ lọc.'
       : 'Chưa có công trình. ' + (isAdmin() ? 'Vào Thiết lập → Thư mục Google Drive để liên kết thư mục.'
                                             : 'Bấm “Đồng bộ Drive” để lấy danh sách.')) + '</td></tr>';
  if (SEL.tblWork) pick('tblWork', SEL.tblWork);
}

/** Số ngày từ lúc đối tác gửi (ngày tạo thư mục công trình / ngày nhận) đến hôm nay. */
function daysSince(iso){ return daysBetween(iso, TODAY); }
function daysBetween(from, to){
  if (!from || !to) return null;
  var a = new Date(String(from).slice(0, 10) + 'T00:00:00'), b = new Date(String(to).slice(0, 10) + 'T00:00:00');
  if (isNaN(a) || isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}
/** Công trình đã xong / đã gửi bản vẽ thì không cần đếm ngày gấp nữa. */
/** Đã xong (theo tình trạng) mà chưa có diện tích -> cần nhắc nhân viên nhập để tính tiền. */
function doneNoArea(r){ return isDoneStatus(r.status) && !(num(r.area) > 0); }
/* ---------- Sáng thứ 7: mở phần mềm là tự hiện danh sách công trình chưa nhập diện tích */
var SAT_SHOWN = '';    // ngày đã hiện (mỗi lần mở phần mềm hiện một lần)
var SAT_BACK = null;   // công trình mở từ danh sách nhắc -> lưu xong quay lại danh sách
/** Bây giờ theo giờ Việt Nam lấy từ máy chủ — đọc bằng các hàm getUTC… để không dính múi giờ của máy. */
function vnNow(){ return new Date(Date.now() + CLOCK_OFF + 7 * 3600000); }
function vnDay(){ return vnNow().toISOString().slice(0, 10); }
function satMorning(d){ return d.getUTCDay() === 6 && d.getUTCHours() < 12; }
function noAreaList(){
  return workRows().filter(function(r){ return !(num(r.area) > 0) && r.folder_state !== 'missing'; })
    .sort(function(a, b){   // đã xong mà chưa nhập lên đầu, rồi tới hồ sơ nhận lâu nhất
      var x = doneNoArea(a) ? 0 : 1, y = doneNoArea(b) ? 0 : 1;
      return x - y || (daysSince(b.create_date) || 0) - (daysSince(a.create_date) || 0);
    });
}
/** again = phần mềm đang mở sẵn từ trước, vừa quay lại cửa sổ -> tải số liệu mới rồi mới nhắc. */
function satCheck(again){
  var now = vnNow(), key = vnDay();
  if (!satMorning(now) || SAT_SHOWN === key || !ME) return;
  if (document.querySelector('.mask.on')) return;          // đang mở cửa sổ nhập: không chen ngang
  SAT_SHOWN = key;
  if (!again) return satDlg();
  reloadAll().then(function(){
    if (!document.querySelector('.mask.on')) satDlg(); else SAT_SHOWN = '';
  }).catch(function(){ SAT_SHOWN = ''; });                 // mất mạng: lần sau nhắc lại
}
/** Phần mềm mở qua đêm: sang ngày mới thì tải lại để "Hôm nay" đúng. Đang nhập dở thì đợi lượt sau. Trả về true nếu đã tải lại. */
function dayCheck(){
  var a = document.activeElement;
  if (document.hidden || !ME || !document.getElementById('app').classList.contains('ready') || vnDay() === DAY_LOADED
      || BUSY.n > 0 || document.querySelector('.mask.on') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))
    return Promise.resolve(false);
  var m0 = TODAY.slice(0, 7);
  if (RANGE && RANGE.join() === defaultRange().join()) RANGE = null;   // đang xem "năm nay" thì sang năm mới theo luôn
  return reloadAll().then(function(){
    var m1 = TODAY.slice(0, 7), on = function(p){ return document.getElementById('page-' + p).classList.contains('on'); };
    if (TS.month === m0) TS.month = m1;                    // đang xem tháng này thì sang tháng mới theo luôn
    if (PR.month === m0) PR.month = m1;
    if (on('sheet')) loadSheet();
    if (on('payroll')) loadPayroll();
    return true;
  }).catch(function(){ if (!RANGE) RANGE = defaultRange(); return false; });   // mất mạng: phút sau thử lại
}
setInterval(dayCheck, 60000);
document.addEventListener('visibilitychange', function(){
  if (document.hidden || !document.getElementById('app').classList.contains('ready')) return;
  dayCheck().then(function(done){ satCheck(!done); });
});
function satDlg(){
  var list = noAreaList();
  if (!list.length) return;
  openDlg({
    title: '<i class="ico i-ruler"></i>Thứ 7 — kiểm tra diện tích',
    body: '<p style="margin:0 0 10px">Còn <b>' + list.length + ' công trình chưa nhập diện tích</b>. Bấm vào từng dòng để nhập:</p>'
      + '<div class="satlist">' + list.map(function(r){
          var sub = [r.partner_name || (r.partner_hint ? r.partner_hint + '?' : ''), r.category ? catName(r.category) : '',
                     r.create_date ? 'nhận ' + vn(r.create_date) : ''].filter(String).map(esc).join(' · ');
          return '<button type="button" class="satrow" onclick="satOpen(' + r.id + ')"><span class="satname"><b>' + esc(r.name) + '</b>'
            + '<small>' + sub + '</small></span>'
            + (doneNoArea(r) ? '<span class="chip amber"><i class="ico i-warn"></i>Đã xong</span>' : statusChip(r.status)) + '</button>';
        }).join('') + '</div>',
    buttons: [{ label: 'Để sau', act: closeDlg }],
  });
}
function satOpen(id){ closeDlg(); SAT_BACK = id; workDlg(id); }

function wkShowDoneNoArea(){
  var f = document.getElementById('wkFilter');
  f.value = f.value === 'donenoarea' ? '' : 'donenoarea';
  renderWork();
}

/* ---------- Hạn giao bản vẽ (deliver_date): quản trị đặt, nhân viên xem */
var DUE_SOON = 3;   // còn ≤ 3 ngày thì báo vàng
/** null nếu chưa đặt hạn; còn lại {days, late, soon, cls, txt}. Đã xong thì không cảnh báo. */
function deliverInfo(r){
  if (!r.deliver_date) return null;
  var since = daysSince(r.deliver_date);
  if (since === null) return null;
  var left = -since, done = isDoneStatus(r.status);
  var dm = vn(r.deliver_date).slice(0, 5);
  if (done) return { days: left, late: false, soon: false, cls: 'gray', txt: 'Hạn ' + dm };
  if (left < 0) return { days: left, late: true, soon: false, cls: 'red', txt: 'Trễ ' + (-left) + ' ngày' };
  if (left <= DUE_SOON) return { days: left, late: false, soon: true, cls: 'amber',
    txt: left === 0 ? 'Hạn hôm nay' : 'Còn ' + left + ' ngày' };
  return { days: left, late: false, soon: false, cls: 'blue', txt: 'Hạn ' + dm };
}
function deliverChip(r){
  var d = deliverInfo(r);
  return d ? '<span class="chip days ' + d.cls + '" title="Hạn giao bản vẽ: ' + vn(r.deliver_date) + '"><i class="ico i-alarm"></i>' + d.txt + '</span>' : '';
}
function wkShowLate(){
  var f = document.getElementById('wkFilter');
  f.value = f.value === 'late' ? '' : 'late';
  renderWork();
}

/** Ô ngày hoàn thành chỉ hiện khi đã xong; vừa chọn xong thì điền sẵn hôm nay. */
function doneField(prefix, p){
  return '<label class="fld' + (isDoneStatus(p.status) ? '' : ' hidden') + '" id="' + prefix + '_doneWrap"><span><i class="ico i-check"></i>Ngày hoàn thành</span>'
    + '<input type="date" id="' + prefix + '_done" value="' + esc(p.done_date || '') + '"></label>';
}
function doneToggle(prefix){
  var on = isDoneStatus(document.getElementById(prefix + '_status').value), el = document.getElementById(prefix + '_done');
  var wrap = document.getElementById(prefix + '_doneWrap');
  if (on && wrap.classList.contains('hidden') && !el.value) el.value = TODAY;
  wrap.classList.toggle('hidden', !on);
}

function isDoneStatus(st){ return /^(da )?(hoan thanh|xong|gui)( |$)|^ok$/.test(viKey(st)); }
function recvCell(r){
  var d = daysSince(r.create_date);
  if (d === null) return deliverChip(r) || '<span class="hint">—</span>';
  var done = isDoneStatus(r.status);
  var cls = done ? 'gray' : d <= 3 ? 'green' : d <= 7 ? 'amber' : 'red';
  // đã xong / đã gửi bản vẽ: không đếm ngày nữa, ghi rõ "✓ Xong" để khỏi lẫn với nhãn đang chờ
  var txt = done ? '✓ Xong' : d <= 0 ? 'Hôm nay' : d + ' ngày';
  if (done && r.done_date) return '<span class="chip days gray" title="Nhận ' + vn(r.create_date) + ', hoàn thành ' + vn(r.done_date) + '">✓ Xong</span>'
    + '<br><span class="hint" style="font-size:12px">' + vn(r.done_date) + '</span>';
  var dc = deliverChip(r);
  return '<span class="chip days ' + cls + '" title="Nhận hồ sơ ngày ' + vn(r.create_date) + '">' + txt + '</span>'
    + '<br>' + (dc ? '<span style="display:inline-block;margin-top:3px">' + dc + '</span>'
                   : '<span class="hint" style="font-size:12px">' + vn(r.create_date) + '</span>');
}

function editWork(){
  var id = selected('tblWork', 'Công việc');
  if (id) workDlg(id);
}

/* --------------------------------------------- Hộp thoại nhập diện tích / phát sinh */

function workDlg(id){
  var p = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!p) return;
  SEL.tblWork = id;
  PD = {
    id: p.id,
    floors: floorsOf(p.id).map(function(f){
      return { name: f.name, length: num(f.length), width: num(f.width), area: num(f.area) };
    }),
    advances: [],
    reports: isThamTra(p) ? reportsOf(p.id).map(function(r){ return { number: r.number, report_date: r.report_date }; }) : null,
  };
  var fields = ['partner_id', 'area', 'status', 'create_date', 'deliver_date', 'assignee', 'done_date'];
  if (!PD.reports) fields = fields.concat(['permit', 'note', 'request']);
  PD.base = JSON.parse(JSON.stringify(projectBaseSnapshot(p, fields)));
  if (PD.reports && !PD.reports.length) PD.reports.push({ number: '', report_date: '' });
  var info = [p.category ? catLabel(p.category) : '', partnerName(p.partner_id) || (p.partner_hint ? p.partner_hint + '?' : '')]
    .filter(String).map(esc).join(' · ');
  var buttons = [{ label: 'Hủy', act: closeDlg }];
  if (isAdmin()) buttons.push({ icon: 'wallet', label: 'Đơn giá / tạm ứng', act: function(){ closeDlg(); openProject(p.id); } });
  buttons.push({ label: 'Lưu', cls: 'primary', act: wkSave });

  openDlg({
    wide: true,
    title: esc(p.name),
    body:
      '<p class="hint" style="margin-top:0">' + info
      + (p.drive_id ? ' · <a href="' + folderUrl(p.drive_id) + '" target="_blank" rel="noopener"><i class="ico i-folder"></i>Mở thư mục</a>' : '')
      + (p.updated_by ? ' · Cập nhật: ' + esc(p.updated_by) + ' ' + fmtStamp(p.updated_at) : '') + '</p>'
      + '<div class="sect form-sect"><h4>Thông tin công trình</h4>'
      + '<div class="grid3 wk-row">'
      + '<label class="fld"><span>Đối tác' + (p.partner_hint && !p.partner_id
          ? ' <em class="hint-inline">(thư mục ghi: ' + esc(p.partner_hint) + ')</em>' : '') + '</span>'
      + '<select id="wk_partner">' + partnerOptions(p.partner_id) + '</select></label>'
      + '<div><label class="fld"><span>Tổng diện tích sàn (m²)</span>'
      + '<input type="text" inputmode="decimal" id="pj_area" value="' + (num(p.area) ? dienTichVn(p.area) : '') + '"></label>'
      + '<button class="btn sm primary" onclick="pjOpenFloors()" id="pj_floorBtn" style="margin:-4px 0 6px"></button></div>'
      + '<label class="fld"><span>Tình trạng</span>' + statusSelect('wk_status', p.status) + '</label>'
      + '</div>'
      + '<div class="grid3 wk-row"><label class="fld"><span><i class="ico i-inbox"></i>Ngày nhận hồ sơ</span>'
      + '<input type="date" id="wk_recv" value="' + esc(p.create_date || '') + '"'
      + ' title="Mặc định là ngày tạo thư mục. Khách gửi đủ thông tin muộn hơn thì sửa lại."></label>'
      + '<label class="fld"><span><i class="ico i-alarm"></i>Hạn giao bản vẽ ' + deliverChip(p) + '</span>'
      + '<input type="date" id="wk_deliver" value="' + esc(p.deliver_date || '') + '"></label>'
      + '<label class="fld"><span><i class="ico i-user"></i>Người phụ trách</span>' + assigneeSelect('wk_assignee', p.assignee) + '</label>'
      + doneField('wk', p) + '</div>'
      + '<p class="hint" style="margin:-6px 0 8px">Ngày nhận hồ sơ mặc định là ngày tạo thư mục — khách gửi đủ thông tin muộn hơn thì sửa lại cho đúng.</p>'
      + (PD.reports ? '</div>' : '<label class="chk chk-box"><input type="checkbox" id="wk_permit"' + (p.permit === '1' ? ' checked' : '') + '>'
      + ' <span><b>Có xin phép xây dựng</b><small>' + (isAdmin()
          ? 'Tự cộng phí xin phép của đối tác vào công nợ' + (partnerPermit(p.partner_id) ? ' (' + money(partnerPermit(p.partner_id)) + ')' : '')
          : 'Tích nếu công trình có làm hồ sơ xin phép xây dựng') + '</small></span></label>'
      + '<label class="fld" style="margin:4px 0 0"><span><i class="ico i-clip"></i>Yêu cầu của đối tác</span>'
      + '<textarea id="wk_request" rows="3" placeholder="VD: Móng băng 2 phương; bên trái là nhà 3 tầng; tầng 1 để ô tô…">'
      + esc(p.request || '') + '</textarea></label>'
      + '<label class="fld" style="margin:4px 0 0"><span><i class="ico i-note"></i>Ghi chú phát sinh (báo khách)</span>'
      + '<textarea id="wk_note" placeholder="VD: Cải tạo (tính 40% diện tích), nâng thêm 2 tầng…">'
      + esc(p.note) + '</textarea></label></div>')
      + (PD.reports ? '<div class="sect rp-sect"><h4>Số báo cáo thẩm tra</h4><div id="rp_box"></div>'
          + '<button class="btn sm primary" style="margin-top:10px" onclick="rpAdd()" id="rp_addBtn"></button></div>' : '')
      + '<div class="sect"><h4>Phát sinh</h4><div id="ar_box"></div>'
      + '<button class="btn sm primary" style="margin-top:10px" onclick="arisingDlg(PD.id)">± Thêm phát sinh</button>'
      + '<p class="hint">Phát sinh nhập vào được tính luôn vào công nợ, quản lý xem lại trong lịch sử.</p></div>'
      + historyBox(p.id),
    buttons: buttons,
  });
  renderArBox();
  renderRpBox();
  pjRecalc();
  setTimeout(function(){ var el = document.getElementById('pj_area'); el.focus(); el.select(); }, 60);
}

/* ---------- Số báo cáo thẩm tra (lần 1, lần 2…) */
function isThamTra(p){ return /th[aẩ]m tra/i.test(catName(p.category || '') + ' ' + (p.category || '')); }
function reportsOf(pid){
  return (DB.reports || []).filter(function(r){ return String(r.project_id) === String(pid); })
    .sort(function(a, b){ return num(a.ord) - num(b.ord); });
}
function renderRpBox(){
  var box = document.getElementById('rp_box');
  if (!box || !PD || !PD.reports) return;
  box.innerHTML = '<div class="rp-head"><span>Lần</span><span>Số báo cáo</span><span>Ngày báo cáo</span><span></span></div>'
    + PD.reports.map(function(r, i){
      return '<div class="rp-row"><div class="rp-no">Lần ' + (i + 1) + '</div>'
        + '<input type="text" placeholder="VD: 442026(A)/BCTT-SBFC" value="' + esc(r.number) + '" oninput="PD.reports[' + i + '].number=this.value">'
        + '<input type="date" value="' + esc(r.report_date || '') + '" oninput="PD.reports[' + i + '].report_date=this.value">'
        + '<button type="button" class="btn ghost sm" style="color:#C2303B" title="Xóa lần ' + (i + 1) + '" onclick="rpDel(' + i + ')"><i class="ico i-x"></i></button></div>';
    }).join('');
  document.getElementById('rp_addBtn').textContent = '+ Thêm lần ' + (PD.reports.length + 1);
}
function rpAdd(){
  PD.reports.push({ number: '', report_date: TODAY });
  renderRpBox();
  var ins = document.querySelectorAll('#rp_box .rp-row input[type=text]');
  if (ins.length) ins[ins.length - 1].focus();
}
function rpDel(i){
  PD.reports.splice(i, 1);
  if (!PD.reports.length) PD.reports.push({ number: '', report_date: '' });
  renderRpBox();
}

/** Danh sách đối tác xếp theo tên (tiếng Việt) cho ô chọn. */
function partnerOptions(selectedId){
  var list = DB.partners.slice().sort(function(a, b){ return catCmp(a.name, b.name); });
  return '<option value="">— Chọn đối tác —</option>' + list.map(function(x){
    return '<option value="' + x.id + '"' + (String(x.id) === String(selectedId) ? ' selected' : '') + '>'
      + esc(x.name) + '</option>';
  }).join('');
}

function partnerPermit(pid){
  var x = DB.partners.filter(function(p){ return String(p.id) === String(pid); })[0];
  return x ? num(x.permit_price) : 0;
}

function arisingDate(a){ return a.arising_date || String(a.created_at || '').slice(0, 10); }

/** Đánh số lần phát sinh theo ngày (không tính khoản bị từ chối). */
function arisingSeq(projectId){
  var map = {}, n = 0;
  arisingsOf(projectId).forEach(function(a){ if (a.status !== 'rejected') map[a.id] = ++n; });
  return { map: map, next: n + 1 };
}

/** Danh sách phát sinh trong hộp thoại đang mở (ô #ar_box). */
function renderArBox(){
  var box = document.getElementById('ar_box');
  if (!box || !PD || !PD.id) return;
  var list = arisingsOf(PD.id), seq = arisingSeq(PD.id).map;
  box.innerHTML = list.length ? list.map(function(a){
    var st = a.status === 'approved'
      ? (a.approved_amount !== undefined && num(a.approved_amount) !== num(a.amount) ? '<span class="chip green" title="Quản lý đã sửa số tính vào công nợ">QL sửa ' + moneyPlain(a.approved_amount) + '</span>' : '')
      : (a.status === 'rejected' ? '<span class="chip red">Từ chối</span>' : '<span class="chip amber">Chờ duyệt</span>');
    var acts = '';
    if (isAdmin() || a.created_uid === ME.username){
      acts += '<button class="btn ghost sm" title="Sửa phát sinh này" onclick="arisingDlg(PD.id,' + a.id + ')"><i class="ico i-edit"></i></button>';
    }
    if (isAdmin() && a.status === 'pending') acts += '<button class="btn ghost sm" onclick="reviewDlg(' + a.id + ',true)">Duyệt…</button>';
    if (isAdmin() || a.created_uid === ME.username){
      acts += '<button class="btn ghost sm" style="color:#C2303B" onclick="wkDelArising(' + a.id + ')"><i class="ico i-x"></i></button>';
    }
    return '<div class="ar-item"><div class="ar-no">' + (seq[a.id] ? 'Lần ' + seq[a.id] : '—') + '</div>'
      + '<div class="tx"><b>' + esc(a.content) + '</b><small>' + vn(arisingDate(a)) + ' · ' + esc(a.created_by)
      + (a.review_note ? ' · QL ghi: ' + esc(a.review_note) : '') + '</small></div>'
      + '<div class="amt">' + (num(a.amount) ? money(a.amount) : '—') + '</div>'
      + '<div>' + st + '</div><div style="white-space:nowrap">' + acts + '</div></div>';
  }).join('') : '<p class="hint" style="margin:0">Chưa có phát sinh nào. Bấm “± Thêm phát sinh” để nhập lần 1.</p>';
}
function wkRenderArisings(){ renderArBox(); }   // tên cũ, giữ cho các chỗ gọi cũ

/** Cửa sổ nhập một lần phát sinh: Lần N (tự đánh số), ngày, số tiền, nội dung. */
function arisingDlg(projectId, editId){
  var p = DB.projects.filter(function(x){ return String(x.id) === String(projectId); })[0];
  if (!p) return toast('Hãy chọn một công trình.', 'err');
  var ed = editId ? (DB.arisings || []).filter(function(x){ return String(x.id) === String(editId); })[0] : null;
  if (ed) return arisingEditDlg(p, ed);
  var lan = arisingSeq(p.id).next;
  openDlg({
    nested: document.getElementById('mask').classList.contains('on'),
    title: 'Phát sinh lần ' + lan + ' — ' + esc(p.name),
    body: '<div class="grid2">'
        + '<label class="fld"><span>Ngày phát sinh</span><input type="date" id="ps_date" value="' + TODAY + '"></label>'
        + '<label class="fld"><span>Số tiền (đ)</span><input type="text" inputmode="decimal" id="ps_amt" placeholder="VD: 2.500.000"></label>'
        + '</div>'
        + '<label class="fld"><span>Nội dung / ghi chú</span>'
        + '<textarea id="ps_text" placeholder="VD: Hồ sơ phát sinh lần ' + lan + ' — điều chỉnh mái, thêm tầng tum…"></textarea></label>'
        + '<p class="hint" style="margin:0">Lưu xong được cộng ngay vào công nợ của công trình (không cần chờ duyệt).</p>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu phát sinh', cls: 'primary', act: function(){
          var rec = { project_id: p.id, date: document.getElementById('ps_date').value || TODAY,
                      amount: docTien(document.getElementById('ps_amt').value),
                      content: document.getElementById('ps_text').value.trim() };
          if (!rec.content) return toast('Hãy ghi nội dung phát sinh.', 'err');
          if (!(rec.amount > 0)) return toast('Hãy nhập số tiền phát sinh.', 'err');
          var before = isAdmin() ? metricsMap()[String(p.id)] : null;
          var wasPaid = !!before && before.amount > 0 && before.remain <= 0;
          call('apiAddArising', [rec]).then(function(){
            closeDlg();
            return reloadAll();
          }).then(function(){
            renderArBox();
            if (document.getElementById('pj_amount')) pjRecalc();
            toast(wasPaid ? 'Đã thêm phát sinh lần ' + lan + ': ' + money(rec.amount) + '. Công trình đã thu đủ trước đó — khoản này vào Công nợ (PS chưa thu).'
                  : 'Đã thêm phát sinh lần ' + lan + ': ' + money(rec.amount) + '.', 'ok');
          }).catch(fail);
        } },
    ],
  });
  setTimeout(function(){ document.getElementById('ps_amt').focus(); }, 60);
}

/** Sửa một phát sinh đã nhập (✏️). */
function arisingEditDlg(p, a){
  var lan = arisingSeq(p.id).map[a.id];
  openDlg({
    nested: document.getElementById('mask').classList.contains('on'),
    title: '<i class="ico i-edit"></i>Sửa phát sinh' + (lan ? ' lần ' + lan : '') + ' — ' + esc(p.name),
    body: '<div class="grid2">'
        + '<label class="fld"><span>Ngày phát sinh</span><input type="date" id="ps_date" value="' + esc(arisingDate(a)) + '"></label>'
        + '<label class="fld"><span>Số tiền (đ)</span><input type="text" inputmode="decimal" id="ps_amt" value="'
        + (num(a.amount) ? moneyPlain(a.amount) : '') + '"></label>'
        + '</div>'
        + '<label class="fld"><span>Nội dung / ghi chú</span><textarea id="ps_text">' + esc(a.content) + '</textarea></label>'
        + '<p class="hint" style="margin:0">Số tiền mới được tính ngay vào công nợ; lần sửa ghi vào Lịch sử sửa.</p>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu thay đổi', cls: 'primary', act: function(){
          var rec = { date: document.getElementById('ps_date').value,
                      amount: docTien(document.getElementById('ps_amt').value),
                      content: document.getElementById('ps_text').value.trim() };
          if (!rec.content) return toast('Hãy ghi nội dung phát sinh.', 'err');
          if (!(rec.amount > 0)) return toast('Hãy nhập số tiền phát sinh.', 'err');
          call('apiEditArising', [a.id, rec]).then(function(r){
            closeDlg();
            return reloadAll().then(function(){ return r; });
          }).then(function(r){
            renderArBox();
            if (document.getElementById('pj_amount')) pjRecalc();
            toast('Đã sửa phát sinh.', 'ok');
          }).catch(fail);
        } },
    ],
  });
  setTimeout(function(){ document.getElementById('ps_amt').focus(); }, 60);
}

function wkDelArising(aid){
  confirmDlg('Xóa phát sinh', 'Xóa phát sinh này?', function(){
    call('apiDeleteArising', [aid]).then(function(){
      closeDlg();
      return reloadAll();
    }).then(function(){ renderArBox(); if (document.getElementById('pj_amount')) pjRecalc(); toast('Đã xóa phát sinh.', 'ok'); }).catch(fail);
  }, 'danger', true);
}

function wkSave(){
  var pd = PD;
  var rec = {
    id: PD.id,
    partner_id: document.getElementById('wk_partner').value || '',
    area: docSo(document.getElementById('pj_area').value),
    status: document.getElementById('wk_status').value,
    assignee: document.getElementById('wk_assignee').value,
    done_date: document.getElementById('wk_done').value,
    floors: PD.floors,
    base: PD.base,
  };
  var pm = document.getElementById('wk_permit'), nt = document.getElementById('wk_note');
  if (pm) rec.permit = pm.checked;      // Thẩm tra không có 2 ô này
  if (nt) rec.note = nt.value;
  var rq = document.getElementById('wk_request');
  if (rq) rec.request = rq.value;
  if (PD.reports) rec.reports = PD.reports;
  var dv = document.getElementById('wk_deliver');
  if (dv) rec.deliver_date = dv.value;
  var rv = document.getElementById('wk_recv');
  if (rv && rv.value) rec.create_date = rv.value;
  call('apiSaveWork', [rec]).then(function(){
    closeDlg();
    return reloadAll();
  }).then(function(){
    toast('Đã lưu.', 'ok');
    var back = SAT_BACK !== null && String(SAT_BACK) === String(rec.id);
    SAT_BACK = null;
    if (back && !document.querySelector('.mask.on')) satDlg();   // mở từ danh sách nhắc thứ 7: hiện tiếp các nhà còn lại
  }).catch(function(e){ projectSaveError(e, pd, workDlg); });
}

/* ==================================================== LỊCH SỬ SỬA */

function historyOf(pid){
  return (DB.history || []).filter(function(h){ return String(h.project_id) === String(pid); });
}

/** Một dòng lịch sử: các thay đổi xuống dòng cho dễ đọc; phần tiền (quản trị) tô tím. */
function historyText(h){
  var parts = String(h.detail || '').split('; ').filter(String).map(function(s){ return '<div>' + esc(s) + '</div>'; });
  if (h.detail_money) parts = parts.concat(String(h.detail_money).split('; ').map(function(s){
    return '<div class="hs-money"><i class="ico i-wallet"></i>' + esc(s) + '</div>';
  }));
  return parts.join('') || '<span class="hint">—</span>';
}

/** Mục "Lịch sử sửa" (thu gọn) trong cửa sổ công trình. */
function historyBox(pid){
  var list = historyOf(pid);
  return '<details class="sect hs-sect"><summary><h4>Lịch sử sửa <span class="hs-count">' + list.length + '</span></h4></summary>'
    + (list.length ? '<div class="hs-list">' + list.slice(0, 50).map(function(h){
        return '<div class="hs-item"><div class="hs-when"><b>' + esc(h.user) + '</b><small>' + fmtStamp(h.at) + '</small></div>'
          + '<div class="hs-what"><span class="chip ' + hsChip(h.action) + '">' + esc(h.action) + '</span>' + historyText(h) + '</div></div>';
      }).join('') + '</div>'
      : '<p class="hint" style="margin:8px 0 0">Chưa có lần sửa nào được ghi lại.</p>')
    + '</details>';
}

function hsChip(action){
  if (/Xóa|Từ chối/.test(action)) return 'red';
  if (/Thêm|Duyệt|Nhân bản/.test(action)) return 'green';
  if (/Gửi/.test(action)) return 'amber';
  return 'blue';
}

function renderHistory(){
  var tb = document.querySelector('#tblHistory tbody');
  if (!tb) return;
  var all = DB.history || [];
  var us = document.getElementById('hsUser'), cur = us.value;
  var names = [];
  all.forEach(function(h){ if (h.user && names.indexOf(h.user) < 0) names.push(h.user); });
  names.sort(catCmp);
  us.innerHTML = '<option value="">Mọi người</option>' + names.map(function(n){
    return '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>';
  }).join('');
  var kw = (document.getElementById('hsSearch').value || '').trim().toLowerCase();
  var days = Number(document.getElementById('hsDays').value);
  var from = '';
  if (days){
    var d = new Date(TODAY + 'T00:00:00'); d.setDate(d.getDate() - days + 1);
    from = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  var rows = all.filter(function(h){
    if (cur && h.user !== cur) return false;
    if (from && String(h.at).slice(0, 10) < from) return false;
    if (!kw) return true;
    return [h.project_name, h.detail, h.detail_money, h.action, h.user].some(function(v){
      return String(v || '').toLowerCase().indexOf(kw) >= 0;
    });
  });
  tb.innerHTML = rows.length ? rows.slice(0, 500).map(function(h){
    return '<tr' + (h.project_id ? ' ondblclick="workDlg(' + h.project_id + ')" onclick="if(isPhone())workDlg(' + h.project_id + ')"' : '') + '>'
      + '<td class="mid" style="font-size:12px">' + fmtStamp(h.at) + '</td>'
      + '<td class="mid"><b>' + esc(h.user) + '</b></td>'
      + '<td class="nm"><b>' + esc(h.project_name) + '</b></td>'
      + '<td class="mid"><span class="chip ' + hsChip(h.action) + '">' + esc(h.action) + '</span></td>'
      + '<td class="hs-cell full">' + historyText(h) + '</td></tr>';
  }).join('') : '<tr><td colspan="5" class="empty">Không có lần sửa nào trong khoảng này.</td></tr>';
  cardLabels('tblHistory');
}

/* ==================================================== TRANG GHI CHÚ (mọi tài khoản) */

var TD_TAB = 'chung', TD_SHOW = true;   // ngăn đang xem; có mở phần Đã hoàn thành không
var TD_WAIT = 0;                        // số lệnh đang gửi: chỉ nhận sổ mới khi đã gửi hết, tránh dấu tick nhảy lùi

function todoOwn(t){ return String(t.created_uid).toLowerCase() === String(ME.username).toLowerCase(); }

/** Hạn dạng dễ đọc: quá hạn đỏ, hôm nay vàng, còn lại xám. */
function todoDue(iso){
  if (!iso) return '';
  var n = Math.round((new Date(iso + 'T00:00:00Z') - new Date(vnDay() + 'T00:00:00Z')) / 864e5), a = -n;
  var s = !n ? 'Hôm nay' : n === 1 ? 'Ngày mai' : n > 1 ? vn(iso) : a === 1 ? 'Hôm qua'
        : a < 7 ? a + ' ngày trước' : a < 60 ? Math.floor(a / 7) + ' tuần trước' : Math.floor(a / 30) + ' tháng trước';
  return '<span class="chip ' + (n < 0 ? 'red' : n ? 'gray' : 'amber') + '" title="Hạn ' + vn(iso) + '"><i class="ico i-clock"></i>' + s + '</span>';
}

function renderTodos(){
  var old = !DB.todos, all = DB.todos || [];
  ['tdNew', 'tdDue', 'tdBtn'].forEach(function(k){ document.getElementById(k).disabled = old; });
  document.querySelectorAll('#tdTabs button').forEach(function(b){
    var on = b.dataset.k === TD_TAB, n = all.filter(function(t){ return t.scope === b.dataset.k && !t.done_at; }).length;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.textContent = (b.dataset.k === 'chung' ? 'Việc chung' : 'Của tôi') + (n ? ' (' + n + ')' : '');
  });
  var n = all.filter(function(t){ return !t.done_at; }).length;
  document.getElementById('tdBadge').textContent = n || '';

  var rows = all.filter(function(t){ return t.scope === TD_TAB; });
  var open = rows.filter(function(t){ return !t.done_at; }).sort(function(a, b){      // có hạn lên trước, gần nhất trên đầu
    return String(a.due || '9999').localeCompare(String(b.due || '9999')) || num(b.id) - num(a.id);
  });
  var done = rows.filter(function(t){ return t.done_at; }).sort(function(a, b){
    return String(b.done_at).localeCompare(String(a.done_at)) || num(b.id) - num(a.id);
  });
  var item = function(t){
    var id = Number(t.id), can = isAdmin() || todoOwn(t), chung = t.scope === 'chung';
    var info = t.done_at ? 'Xong ' + fmtStamp(t.done_at) + (chung ? ' · ' + esc(t.done_by) : '') : chung ? esc(t.created_by) : '';
    return '<li class="' + (t.done_at ? 'done' : '') + '">'
      + '<button type="button" class="td-tick" role="checkbox" aria-checked="' + !!t.done_at + '" aria-label="' + esc(t.content) + '"'
      + ' title="' + (t.done_at ? 'Bỏ đánh dấu xong' : 'Đánh dấu đã xong') + '" onclick="todoTick(' + id + ')">' + (t.done_at ? '<i class="ico i-check"></i>' : '<span></span>') + '</button>'
      + '<div class="td-tx"><span>' + esc(t.content) + '</span><small>' + (t.done_at ? '' : todoDue(t.due)) + info + '</small></div>'
      + (can ? '<button type="button" class="btn ghost sm" title="Sửa" aria-label="Sửa" onclick="todoDlg(' + id + ')"><i class="ico i-edit"></i></button>' : '')
      + '</li>';
  };
  document.getElementById('tdOpen').innerHTML = open.length ? open.map(item).join('')
    : '<li class="td-none">' + (old ? 'Máy chủ chưa cập nhật chức năng Ghi chú.' : done.length ? 'Đã xong hết việc.' : 'Chưa có việc nào. Gõ vào ô trên rồi bấm Enter.') + '</li>';
  var more = document.getElementById('tdMore');
  more.classList.toggle('hidden', !done.length);
  more.setAttribute('aria-expanded', TD_SHOW);
  setLabel(more, 'right', 'Đã hoàn thành (' + done.length + ')');
  document.getElementById('tdDone').innerHTML = TD_SHOW ? done.map(item).join('') : '';
  document.getElementById('tdHint').textContent = TD_TAB === 'chung'
    ? 'Cả nhóm đều thấy, ai làm xong người đó tick. Người tạo và quản lý sửa, xóa được.'
    : 'Chỉ hiện trong tài khoản của bạn.';
}

/** Gửi lệnh rồi nhận danh sách mới. Lỗi thì tải lại để màn hình đúng với máy chủ. */
function todoCall(fn, args){
  TD_WAIT++;
  return call(fn, args).then(function(d){
    if (!--TD_WAIT){ DB.todos = d; renderTodos(); }
  }, function(e){
    TD_WAIT--;
    fail(e);
    if (!isAuthErr(e)) todoSync(false);
    throw e;
  });
}

function todoSync(say){
  if (!DB.todos) return say ? reloadAll().catch(fail) : undefined;
  call('apiTodos').then(function(d){
    if (!TD_WAIT){ DB.todos = d; renderTodos(); }
    if (say) toast('Đã cập nhật ghi chú.', 'ok');
  }).catch(function(e){ if (say) fail(e); });
}

function todoAdd(){
  var box = document.getElementById('tdNew'), due = document.getElementById('tdDue'), btn = document.getElementById('tdBtn');
  var s = box.value.trim();
  if (!s){ box.focus(); return false; }
  if (btn.disabled) return false;       // đang gửi: bấm Enter hai lần không thành hai việc
  btn.disabled = true;
  todoCall('apiSaveTodo', [{ content: s, due: due.value, scope: TD_TAB }]).then(function(){
    if (box.value.trim() === s){ box.value = ''; due.value = ''; }
    btn.disabled = false;
    box.focus();
  }, function(){ btn.disabled = false; });
  return false;
}

/** Tick là đổi ngay trên màn hình, không bắt chờ máy chủ. */
function todoTick(id){
  var t = DB.todos.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!t) return;
  var done = !t.done_at;
  t.done_at = done ? vnNow().toISOString().slice(0, 16).replace('T', ' ') : '';
  t.done_by = done ? ME.name : '';
  renderTodos();
  todoCall('apiTickTodo', [id, done]).catch(function(){});
}

function todoDlg(id){
  var t = DB.todos.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!t) return;
  openDlg({
    title: 'Sửa việc',
    body: '<label class="fld"><span>Việc cần làm *</span><textarea id="td_text" maxlength="500">' + esc(t.content) + '</textarea></label>'
        + '<label class="fld"><span>Hạn (không bắt buộc)</span><input type="date" id="td_due" value="' + esc(t.due) + '"></label>',
    buttons: [
      { icon: 'trash', label: 'Xóa', cls: 'danger', act: function(){
          confirmDlg('Xóa việc', 'Xóa hẳn “' + esc(t.content) + '”?', function(){
            todoCall('apiDeleteTodo', [id]).then(function(){ closeDlg(); closeDlg(); toast('Đã xóa.', 'ok'); }, function(){});
          }, 'danger', true);
        } },
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu', cls: 'primary', act: function(){
          var s = document.getElementById('td_text').value.trim();
          if (!s) return toast('Hãy ghi việc cần làm.', 'err');
          todoCall('apiSaveTodo', [{ id: id, content: s, due: document.getElementById('td_due').value }])
            .then(function(){ closeDlg(); toast('Đã lưu.', 'ok'); }, function(){});
        } },
    ],
  });
}

/* ==================================================== TRANG THU - CHI (mọi tài khoản) */

var CB_MONTH = null;      // 'yyyy-mm' đang xem, '' = tất cả; null = chưa chọn (tháng này)

function cashSum(rows, kind){
  return rows.reduce(function(t, c){ return t + (c.kind === kind ? num(c.amount) : 0); }, 0);
}
function cashMine(c){ return isAdmin() || String(c.created_uid).toLowerCase() === String(ME.username).toLowerCase(); }
function signMoney(v){ return (v < 0 ? '−' : '') + money(Math.abs(v)); }

function renderCashbook(){
  var tb = document.querySelector('#tblCash tbody'), all = DB.cashbook, old = !all;
  document.querySelectorAll('.cash-add').forEach(function(b){ b.disabled = old; });
  all = all || [];
  var cur = vnDay().slice(0, 7);
  if (CB_MONTH === null) CB_MONTH = cur;
  var months = [cur, CB_MONTH].concat(all.map(function(c){ return String(c.date).slice(0, 7); }))
    .filter(function(m, i, a){ return m && a.indexOf(m) === i; }).sort().reverse();
  var name = function(m){ return m ? 'Tháng ' + m.slice(5) + '/' + m.slice(0, 4) : 'Tất cả thời gian'; };
  var sel = document.getElementById('cbMonth');
  sel.innerHTML = months.map(function(m){ return '<option value="' + m + '">' + (m === cur ? 'Tháng này' : name(m)) + '</option>'; }).join('')
    + '<option value="">Tất cả</option>';
  sel.value = CB_MONTH;

  // Thẻ số liệu: quỹ hiện còn tính trên TOÀN BỘ sổ, không theo tháng đang xem
  var left = cashSum(all, 'thu') - cashSum(all, 'chi');
  var rows = all.filter(function(c){ return !CB_MONTH || String(c.date).slice(0, 7) === CB_MONTH; });
  var before = CB_MONTH ? all.filter(function(c){ return String(c.date).slice(0, 7) < CB_MONTH; }) : [];
  var card = function(cls, t, v, s){
    return '<div class="' + cls + '"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
  };
  var thu = cashSum(rows, 'thu'), chi = cashSum(rows, 'chi');
  document.getElementById('cashCards').innerHTML =
      card(cardTone(left < 0 ? 'red' : 'green', left) + ' cash-left', 'Quỹ hiện còn', signMoney(left),
           '<b>' + (left > 0 ? 'Đang dương' : left < 0 ? 'Đang âm: đã chi quá số thu' : 'Bằng 0') + '</b>')
    + card(cardTone('', thu), 'Tổng thu', money(thu), name(CB_MONTH))
    + card(cardTone('', chi), 'Tổng chi', money(chi), name(CB_MONTH))
    + (before.length ? card('card zero', 'Tồn đầu tháng', signMoney(cashSum(before, 'thu') - cashSum(before, 'chi')), 'Từ các tháng trước') : '');

  var kind = document.getElementById('cbKind').value;
  var q = document.getElementById('cbSearch').value.trim().toLowerCase();
  rows = rows.filter(function(c){
    return (!kind || c.kind === kind) && (!q || (c.content + ' ' + c.created_by).toLowerCase().indexOf(q) >= 0);
  }).sort(function(a, b){ return String(b.date).localeCompare(String(a.date)) || num(b.id) - num(a.id); });
  tb.innerHTML = rows.length ? rows.map(function(c, i){
    var mine = cashMine(c), id = Number(c.id), v = moneyPlain(c.amount);
    return '<tr' + (mine ? ' ondblclick="cashDlg(null,' + id + ')" onclick="if(isPhone()&&!event.target.closest(\'button\'))cashDlg(null,' + id + ')"' : '') + '>'
      + '<td class="stt">' + (i + 1) + '</td><td class="mid">' + vn(c.date) + '</td>'
      + '<td class="nm">' + esc(c.content || 'Nhận tiền') + '</td>'
      + '<td class="num cash-in">' + (c.kind === 'thu' ? v : '') + '</td>'
      + '<td class="num cash-out">' + (c.kind === 'chi' ? v : '') + '</td>'
      + '<td class="mid">' + esc(c.created_by) + (c.updated_by && c.updated_by !== c.created_by ? '<br><span class="hint">' + esc(c.updated_by) + ' đã sửa</span>' : '') + '</td>'
      + '<td class="mid cash-act">' + (mine ? '<button class="btn ghost sm" title="Sửa" aria-label="Sửa" onclick="cashDlg(null,' + id + ')"><i class="ico i-edit"></i></button>'
          + '<button class="btn ghost sm" title="Xóa" aria-label="Xóa" onclick="cashDelete(' + id + ')"><i class="ico i-trash"></i></button>' : '') + '</td></tr>';
  }).join('') : '<tr><td colspan="7" class="empty">' + (old ? 'Máy chủ chưa cập nhật chức năng Thu - Chi.'
      : q || kind ? 'Không có khoản nào khớp.' : 'Chưa có khoản nào. Bấm “Nhập thu” khi nhận tiền, “Nhập chi” khi chi tiền.') + '</td></tr>';
  cardLabels('tblCash');
  document.getElementById('cbHint').textContent = isAdmin() ? 'Bấm đúp vào một dòng (điện thoại: chạm một lần) để sửa.'
    : 'Bạn sửa, xóa được các khoản do mình nhập.';
}

/** Lấy khoản người khác vừa nhập. Mở trang thì làm ngầm, bấm Làm mới thì báo. */
function cashSync(say){
  if (!DB.cashbook) return say ? reloadAll().catch(fail) : undefined;
  call('apiCashbook').then(function(d){
    DB.cashbook = d;
    renderCashbook();
    if (say) toast('Đã cập nhật sổ thu chi.', 'ok');
  }).catch(function(e){ if (say) fail(e); });
}

function cashDlg(kind, id){
  var c = id ? DB.cashbook.filter(function(x){ return String(x.id) === String(id); })[0] : null;
  if (id && !c) return;
  kind = c ? c.kind : kind;
  openDlg({
    title: c ? 'Sửa khoản ' + kind : 'Nhập thu - chi',
    body: '<div class="segtabs cash-kind"><button type="button" data-k="thu" onclick="cashKind(\'thu\')">Thu (nhận tiền)</button>'
        + '<button type="button" data-k="chi" onclick="cashKind(\'chi\')">Chi</button></div>'
        + '<label class="fld"><span>Số tiền *</span><input type="text" id="cb_amt" autocomplete="off" autocapitalize="none" placeholder="VD: 500k hoặc 500000"'
        + ' oninput="cashRead()" value="' + (c ? moneyPlain(c.amount) : '') + '"></label>'
        + '<p class="hint cash-read" id="cb_read" aria-live="polite"></p>'
        + '<label class="fld"><span id="cb_lb"></span><input type="text" id="cb_text" maxlength="300" autocomplete="off" value="' + esc(c ? c.content : '') + '"></label>'
        + '<label class="fld"><span>Ngày</span><input type="date" id="cb_date" value="' + esc(c ? c.date : vnDay()) + '"></label>',
    buttons: [{ label: 'Hủy', act: closeDlg }, { label: 'Lưu', cls: 'primary', act: save }],
  });
  cashKind(kind);
  cashRead();
  ['cb_amt', 'cb_text'].forEach(function(k){
    document.getElementById(k).onkeydown = function(e){ if (e.key === 'Enter' && !e.isComposing){ e.preventDefault(); save(); } };
  });
  setTimeout(function(){ document.getElementById('cb_amt').focus(); }, 60);

  var saving = false;     // Enter hai lần không được ghi thành hai khoản
  function save(){
    if (saving) return;
    var rec = { id: c ? c.id : '', kind: document.querySelector('.cash-kind .on').dataset.k, amount: docTienK(document.getElementById('cb_amt').value),
                content: document.getElementById('cb_text').value.trim(), date: document.getElementById('cb_date').value || vnDay() };
    if (!rec.amount){ document.getElementById('cb_amt').focus(); return toast('Chưa hiểu số tiền. Ví dụ: 500k, 500000, 1tr5.', 'err'); }
    if (rec.kind === 'chi' && !rec.content){ document.getElementById('cb_text').focus(); return toast('Hãy ghi nội dung chi.', 'err'); }
    saving = true;
    call('apiSaveCash', [rec]).then(function(d){
      DB.cashbook = d;
      if (CB_MONTH) CB_MONTH = rec.date.slice(0, 7);   // để thấy ngay khoản vừa nhập
      closeDlg();
      renderCashbook();
      toast('Đã lưu khoản ' + rec.kind + ' ' + money(rec.amount) + '.', 'ok');
    }).catch(function(e){ saving = false; fail(e); });
  }
}

function cashKind(k){
  document.querySelectorAll('.cash-kind button').forEach(function(b){
    b.classList.toggle('on', b.dataset.k === k);
    b.setAttribute('aria-pressed', b.dataset.k === k);
  });
  document.getElementById('cb_lb').textContent = k === 'chi' ? 'Nội dung chi *' : 'Nội dung thu (không bắt buộc)';
  document.getElementById('cb_text').placeholder = k === 'chi' ? 'VD: Mua nước, in bản vẽ…' : 'VD: Anh An đưa quỹ';
}

/** Hiện ngay số tiền máy hiểu được để người nhập soát lại. */
function cashRead(){
  var s = document.getElementById('cb_amt').value.trim(), v = docTienK(s), el = document.getElementById('cb_read');
  el.classList.toggle('bad', !!s && !v);
  el.textContent = v ? '= ' + money(v) : !s ? 'Gõ 500k, 500000 hoặc 1tr5 đều được.'
    : /^[1-9]\d{0,2}$/.test(s) ? s + ' đ là quá nhỏ. Ý bạn là ' + s + 'k?' : 'Chưa hiểu số tiền. Ví dụ: 500k, 500000, 1tr5.';
}

function cashDelete(id){
  var c = DB.cashbook.filter(function(x){ return String(x.id) === String(id); })[0];
  if (!c) return;
  confirmDlg('Xóa khoản ' + c.kind, 'Xóa khoản ' + c.kind + ' <b>' + money(c.amount) + '</b> ngày ' + vn(c.date)
    + (c.content ? ' (' + esc(c.content) + ')' : '') + '?', function(){
    call('apiDeleteCash', [id]).then(function(d){
      DB.cashbook = d;
      closeDlg(); renderCashbook(); toast('Đã xóa.', 'ok');
    }).catch(fail);
  });
}

/* ==================================================== TRANG PHÁT SINH (quản lý) */

function projectNameOf(id){
  var p = DB.projects.filter(function(x){ return String(x.id) === String(id); })[0];
  return p ? p.name : '(công trình đã xóa)';
}

var AR_STATUS = {
  pending: '<span class="chip amber">Chờ duyệt</span>',
  approved: '<span class="chip green">Đã duyệt</span>',
  rejected: '<span class="chip red">Từ chối</span>',
};

function renderArisings(){
  var all = DB.arisings || [];
  var nPend = all.filter(function(a){ return a.status === 'pending'; }).length;
  document.getElementById('arBadge').textContent = nPend ? String(nPend) : '';

  var f = document.getElementById('arFilter').value;
  var q = (document.getElementById('arSearch') || {}).value || '';
  q = q.trim().toLowerCase();
  var rows = all.filter(function(a){
    if (f ? a.status !== f : a.status === 'rejected') return false;   // "Tất cả" = không gồm khoản từ chối
    if (!q) return true;
    return (projectNameOf(a.project_id) + ' ' + a.content + ' ' + a.created_by).toLowerCase().indexOf(q) >= 0;
  }).sort(function(a, b){
    return String(arisingDate(b)).localeCompare(String(arisingDate(a)))
        || String(b.created_at).localeCompare(String(a.created_at));
  });
  var sum = 0;
  document.querySelector('#tblArisings tbody').innerHTML = rows.length ? rows.map(function(a, i){
    var amt = a.status === 'approved' ? num(a.approved_amount) : num(a.amount);
    if (a.status === 'approved') sum += amt;   // chỉ khoản đã tính vào công nợ
    var lan = arisingSeq(a.project_id).map[a.id];
    return '<tr data-id="' + a.id + '" onclick="pick(\'tblArisings\',' + a.id + ',event)"'
      + ' ondblclick="reviewDlg(' + a.id + ',false)">'
      + '<td class="stt">' + (i+1) + '</td>'
      + '<td class="mid" style="font-size:12px">' + (lan ? '<b>Lần ' + lan + '</b><br>' : '') + vn(arisingDate(a)) + '</td>'
      + '<td class="nm"><b>' + esc(projectNameOf(a.project_id)) + '</b></td>'
      + '<td class="full">' + esc(a.content) + (a.status !== 'approved' ? ' ' + (AR_STATUS[a.status] || '') : '')
      + (a.review_note ? '<br><span class="hint">QL ghi: ' + esc(a.review_note) + '</span>' : '') + '</td>'
      + '<td class="num"><b>' + (amt ? money(amt) : '—') + '</b>'
      + (a.status === 'approved' && num(a.approved_amount) !== num(a.amount)
          ? '<br><span class="hint">nhập ' + money(a.amount) + '</span>' : '') + '</td>'
      + '<td class="mid">' + esc(a.created_by) + '</td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty">Không có phát sinh nào.</td></tr>';
  cardLabels('tblArisings');
  var sm = document.getElementById('arSum');
  if (sm) sm.innerHTML = rows.length ? rows.length + ' khoản · tổng tính vào công nợ <b>' + money(sum) + '</b>' : '';
  if (SEL.tblArisings) pick('tblArisings', SEL.tblArisings);
}

function arReview(){
  var id = selected('tblArisings', 'Phát sinh');
  if (id) reviewDlg(id, false);
}

function arDelete(){
  var id = selected('tblArisings', 'Phát sinh');
  if (!id) return;
  confirmDlg('Xóa phát sinh', 'Xóa hẳn phát sinh này? Nếu chỉ không đồng ý thì nên bấm “Từ chối”.', function(){
    call('apiDeleteArising', [id]).then(function(){
      closeDlg(); SEL.tblArisings = null;
      return reloadAll();
    }).then(function(){ toast('Đã xóa phát sinh.', 'ok'); }).catch(fail);
  });
}

/** nested = true khi mở từ trong hộp thoại công việc. */
function reviewDlg(aid, nested){
  var a = (DB.arisings || []).filter(function(x){ return String(x.id) === String(aid); })[0];
  if (!a) return;
  var buttons = [{ label: 'Hủy', act: closeDlg }];
  buttons.push({ icon: 'x', label: 'Từ chối', cls: 'danger', act: function(){ go2('rejected'); } });
  buttons.push({ icon: 'check', label: a.status === 'approved' ? 'Lưu' : 'Tính vào công nợ', cls: 'primary', act: function(){ go2('approved'); } });
  openDlg({
    nested: !!nested,
    title: 'Sửa phát sinh',
    body: '<p style="margin-top:0"><b>' + esc(projectNameOf(a.project_id)) + '</b><br>' + esc(a.content) + '</p>'
        + '<p class="hint">Nhập bởi ' + esc(a.created_by) + ' lúc ' + fmtStamp(a.created_at)
        + ' — số nhập <b>' + money(a.amount) + '</b>' + (a.status !== 'approved' ? '. Hiện tại: ' + (AR_STATUS[a.status] || '') : '') + '</p>'
        + '<label class="fld"><span>Số tiền tính vào công nợ (đ)</span>'
        + '<input type="text" inputmode="decimal" id="rv_amt" value="'
        + moneyPlain(a.status === 'approved' ? a.approved_amount : a.amount) + '"></label>'
        + '<label class="fld"><span>Ghi chú gửi nhân viên (tùy chọn)</span>'
        + '<input type="text" id="rv_note" value="' + esc(a.review_note) + '"></label>',
    buttons: buttons,
  });
  setTimeout(function(){ var el = document.getElementById('rv_amt'); el.focus(); el.select(); }, 60);

  function go2(decision){
    var amt = docTien(document.getElementById('rv_amt').value);
    var note = document.getElementById('rv_note').value;
    // Công trình đã thu đủ trước khi duyệt? -> báo rõ khoản này vào lại Công nợ
    var before = metricsMap()[String(a.project_id)];
    var wasPaid = !!before && before.amount > 0 && before.remain <= 0 && a.status !== 'approved';
    call('apiReviewArising', [aid, decision, amt, note]).then(function(){
      closeDlg();
      return reloadAll();
    }).then(function(){
      if (nested) wkRenderArisings();
      if (decision === 'approved' && wasPaid && amt > 0){
        openDlg({
          nested: !!nested,
          title: 'Phát sinh sau thanh toán',
          body: '<p style="margin-top:0"><b>' + esc(projectNameOf(a.project_id)) + '</b> đã thu đủ trước đó.</p>'
              + '<p>Khoản phát sinh <b>' + money(amt) + '</b> (' + esc(a.content) + ') đã được đưa vào <b>Công nợ</b> '
              + 'với nhãn <b>PS chưa thu</b>.</p>'
              + '<p class="hint">Thu tiền: trang Công nợ › chọn công trình › “Đã thanh toán hết”, '
              + 'hoặc mở công trình › “Thu nốt phần còn lại”.</p>',
          buttons: [{ label: 'Đóng', act: closeDlg },
                    { label: 'Xem Công nợ', cls: 'primary', act: function(){ closeDlg(); if (nested) closeDlg(); go('debt'); renderDebt(); } }],
        });
        return;
      }
      toast({ approved: 'Đã lưu ' + money(amt) + '.', rejected: 'Đã từ chối phát sinh.',
              pending: 'Đã đưa về chờ duyệt.' }[decision], 'ok');
    }).catch(fail);
  }
}

/* ==================================================== CHẤM CÔNG / TĂNG CA
   Lịch tháng, mỗi ngày có các ô buổi: OFF = Sáng / Chiều, Tăng ca = Sáng / Chiều / Tối.
   Bấm ô để chấm / bỏ chấm. Nhân viên chấm cho mình; quản lý chọn nhân viên để chấm / sửa. */

var TS = { kind: 'off', month: '', uid: null, data: null };
var TS_SESS = { off: ['sang', 'chieu'], ot: ['sang', 'chieu', 'toi'] };
var SESS_LB = { sang: 'Sáng', chieu: 'Chiều', toi: 'Tối' };
var SESS_SHORT = { sang: 'S', chieu: 'C', toi: 'T' };
var WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
/** Ngày nghỉ thường lệ (chiều T7, CN) chỉ tô nhạt để dễ nhìn — vẫn bấm chấm bình thường (làm bù).
 *  Lương không tính theo số ngày công, chỉ trừ số buổi OFF. */
function isRestSlot(wd, s){ return wd === 6 || (wd === 5 && s === 'chieu'); }

function monthLabel(m){ return 'Tháng ' + Number(m.slice(5, 7)) + '/' + m.slice(0, 4); }
function monthAdd(m, n){
  var d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
}

function openSheet(kind){
  TS.kind = kind;
  if (!TS.month) TS.month = TODAY.slice(0, 7);
  go('sheet');
  loadSheet();
}

function tsMonth(n){ TS.month = n ? monthAdd(TS.month, n) : TODAY.slice(0, 7); loadSheet(); }

function loadSheet(){
  document.getElementById('tsMonthLb').textContent = monthLabel(TS.month);
  return call('apiTimesheetLoad', [TS.month]).then(function(d){
    TS.data = d;
    if (!isAdmin()){
      var mine = d.staff.map(function(u){ return String(u.id); });
      if (TS.uid === null || mine.indexOf(String(TS.uid)) < 0) TS.uid = d.myUid;
    } else {
      var ids = d.staff.map(function(u){ return String(u.id); });
      if (TS.uid === null || ids.indexOf(String(TS.uid)) < 0) TS.uid = d.staff.length ? d.staff[0].id : null;
    }
    renderSheet();
  }).catch(fail);
}

function tsPickUser(uid){ TS.uid = uid ? Number(uid) : null; renderSheet(); }

function tsEntries(uid){
  return (TS.data ? TS.data.entries : []).filter(function(r){
    return r.kind === TS.kind && String(r.uid) === String(uid);
  });
}

function renderSheet(){
  var off = TS.kind === 'off', d = TS.data;
  if (!d) return;
  document.getElementById('tsTitle').textContent = off ? 'Chấm công' : 'Tăng ca';
  document.querySelectorAll('#tsTabs button').forEach(function(b){ b.classList.toggle('on', b.dataset.kind === TS.kind); });
  document.getElementById('tsSub').textContent = off
    ? 'Nghỉ buổi nào thì bấm vào ô buổi đó để chấm OFF (ngày nào trong tháng cũng chấm được). Lương chỉ trừ số buổi OFF.'
    : 'Bấm ô Sáng / Chiều / Tối vào buổi đã tăng ca. Mỗi ô là một buổi.';
  var others = !isAdmin() && d.staff.length > 1;          // nhân viên được xem đồng nghiệp
  var viewOnly = !isAdmin() && String(TS.uid) !== String(d.myUid);
  document.getElementById('tsSumTitle').textContent = isAdmin() || others
    ? (off ? 'Số buổi OFF trong tháng' : 'Số buổi tăng ca trong tháng') : 'Tháng này của bạn';
  document.getElementById('tsLegend').innerHTML = off
    ? '<b class="slot off on mini">×</b> OFF (nghỉ)'
    : TS_SESS[TS.kind].map(function(s){
    return '<b class="slot ' + (off ? 'off' : 'ot') + ' on mini">' + SESS_SHORT[s] + '</b> ' + SESS_LB[s];
  }).join(' &nbsp; ');
  document.getElementById('tsLock').innerHTML = d.locked
    ? '<span class="chip red"><i class="ico i-lock"></i>Đã chốt lương — không sửa được</span>' : '';

  // chọn nhân viên (quản lý; nhân viên thì xem được đồng nghiệp nếu quản lý cho phép)
  var sel = document.getElementById('tsUser');
  var showSel = isAdmin() || others;
  sel.style.display = showSel ? '' : 'none';
  document.getElementById('tsUserLb').style.display = showSel ? '' : 'none';
  document.getElementById('tsWho').style.display = showSel ? 'none' : '';
  if (showSel){
    sel.innerHTML = d.staff.length ? d.staff.map(function(u){
      return '<option value="' + u.id + '"' + (String(u.id) === String(TS.uid) ? ' selected' : '') + '>'
        + esc(u.name) + (String(u.id) === String(d.myUid) ? ' (bạn)' : '') + (u.active ? '' : ' (đã khóa)') + '</option>';
    }).join('') : '<option value="">— Chưa có tài khoản nhân viên —</option>';
  } else {
    setLabel(document.getElementById('tsWho'), 'user', ME.name);
  }
  var tv = document.getElementById('tsView');
  tv.classList.toggle('hidden', !viewOnly);
  setLabel(tv, viewOnly ? 'eye' : '', viewOnly ? 'Đang xem — chỉ xem, không sửa được' : '');

  // lịch tháng
  var y = Number(TS.month.slice(0, 4)), m = Number(TS.month.slice(5, 7));
  var days = new Date(y, m, 0).getDate();
  var lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;     // thứ 2 đầu tuần
  var mine = {};
  tsEntries(TS.uid).forEach(function(r){ mine[r.date + '|' + r.session] = 1; });
  var can = TS.uid !== null && !d.locked && !viewOnly;
  var h = '<div class="tsgrid">' + WD.map(function(w, i){
    return '<div class="tshead' + (i === 6 ? ' sun' : i === 5 ? ' sat' : '') + '">' + w + '</div>';
  }).join('');
  for (var i = 0; i < lead; i++) h += '<div class="tsday blank"></div>';
  for (var dd = 1; dd <= days; dd++){
    var iso = TS.month + '-' + ('0' + dd).slice(-2);
    var wd = (lead + dd - 1) % 7;
    var ses = TS_SESS[TS.kind];
    var cnt = ses.filter(function(s){ return mine[iso + '|' + s]; }).length;
    h += '<div class="tsday' + (wd === 6 ? ' sun' : wd === 5 ? ' sat' : '') + (iso === TODAY ? ' today' : '') + (cnt ? ' has' : '')
 + '">'
      + '<div class="dn">' + dd + '</div><div class="slots">'
      + ses.map(function(s){
          var on = !!mine[iso + '|' + s];
          return '<button class="slot ' + (off ? 'off wide' : 'ot') + (on ? ' on' : '')
            + (off && !on && isRestSlot(wd, s) ? ' restday' : '') + '"'
            + (can ? ' onclick="tsToggle(\'' + iso + '\',\'' + s + '\')"' : ' disabled')
            + ' title="' + SESS_LB[s] + ' ' + vn(iso) + (on ? (off ? ' — nghỉ (OFF)' : ' — tăng ca') : (off ? ' — bấm để chấm OFF' : '')) + '">'
            + (off ? (on ? 'OFF' : SESS_LB[s]) : SESS_SHORT[s]) + '</button>';
        }).join('')
      + '</div></div>';
  }
  document.getElementById('tsCal').innerHTML = h + '</div>';

  // tổng hợp
  var sum = document.getElementById('tsSum');
  if (isAdmin() || others){
    var rows = d.staff.map(function(u){ return { u: u, n: tsEntries(u.id).length }; });
    var sel2 = tsEntries(TS.uid).sort(function(a, b){ return (a.date + a.session).localeCompare(b.date + b.session); });
    sum.innerHTML = rows.length ? '<table class="tssum"><tbody>' + rows.map(function(r){
      return '<tr class="' + (String(r.u.id) === String(TS.uid) ? 'sel' : '') + '" onclick="tsPickUser(' + r.u.id + ')">'
        + '<td>' + esc(r.u.name) + (!isAdmin() && String(r.u.id) === String(d.myUid) ? ' <span class="chip blue">bạn</span>' : '') + '</td>'
        + '<td class="num"><b>' + r.n + '</b> buổi</td></tr>';
    }).join('') + '</tbody></table>'
      + '<p class="hint">' + (isAdmin() ? 'Bấm tên để xem / chấm cho người đó.' : 'Bấm tên để xem của đồng nghiệp (chỉ xem). Bạn chỉ chấm được cho mình.') + '</p>'
      + (!isAdmin() && sel2.length ? '<ul class="tslist">' + sel2.map(function(r){
          return '<li>' + vn(r.date) + ' — ' + SESS_LB[r.session] + '</li>';
        }).join('') + '</ul>' : '')
      : '<p class="hint">Chưa có tài khoản nhân viên. Tạo ở Thiết lập › Tài khoản nhân viên.</p>';
  } else {
    var list = tsEntries(TS.uid).sort(function(a, b){ return (a.date + a.session).localeCompare(b.date + b.session); });
    sum.innerHTML = '<div class="tsbig ' + (off ? 'off' : 'ot') + '"><b>' + list.length + '</b><span>buổi '
      + (off ? 'OFF' : 'tăng ca') + '</span></div>'
      + (list.length ? '<ul class="tslist">' + list.map(function(r){
          return '<li>' + vn(r.date) + ' — ' + SESS_LB[r.session] + '</li>';
        }).join('') + '</ul>' : '<p class="hint">Chưa chấm buổi nào trong tháng.</p>');
  }
}

function tsToggle(date, session){
  if (TS.uid === null) return;
  call('apiTimesheetToggle', [{ uid: TS.uid, date: date, kind: TS.kind, session: session }]).then(function(list){
    // thay các dòng của người này trong tháng bằng danh sách mới từ máy chủ
    TS.data.entries = TS.data.entries.filter(function(r){ return String(r.uid) !== String(TS.uid); }).concat(list);
    renderSheet();
  }).catch(fail);
}

/* ==================================================== BẢNG LƯƠNG (quản trị) */

var PR = { month: '', data: null, cf: {} };   // cf = bộ nhớ tổng chi nhiều tháng theo khoảng

function openPayroll(){
  if (!PR.month) PR.month = TODAY.slice(0, 7);
  PR.cf = {};   // chấm công / lương có thể vừa đổi ở trang khác
  go('payroll');
  loadPayroll();
}

function prMonth(n){ PR.month = n ? monthAdd(PR.month, n) : TODAY.slice(0, 7); loadPayroll(); }

function loadPayroll(){
  document.getElementById('prMonthLb').textContent = monthLabel(PR.month);
  return call('apiPayroll', [PR.month]).then(function(d){ PR.data = d; renderPayroll(); }).catch(fail);
}

/** Mức tự động: 1 buổi OFF = lương cơ bản / 26 / 2; tăng ca = 1 buổi × 1,5 (giống autoRates_ ở máy chủ). */
function autoRates(base){
  var ceilK = function(x){ return Math.ceil(Math.round(x) / 1000) * 1000; };   // làm tròn lên nghìn
  var off = ceilK(num(base) / 26 / 2);
  return { off: off, ot: ceilK(off * 1.5) };
}

function prRow(r){
  var ot = num(r.ot_count) * num(r.ot_rate), off = num(r.off_count) * num(r.off_rate);
  var total = Math.round(num(r.base_salary) + ot - off);
  var xf = num(r.transfer), ins = num(r.insurance);
  // Tổng chi = Thực nhận + Bảo hiểm: số tiền thực sự phải trả cho người đó trong tháng
  return { ot: ot, off: off, total: total, xfer: xf, back: xf ? xf - total : 0, ins: ins, cost: total + ins };
}

/** Gõ "Bảo hiểm" rồi Enter / rời ô: lưu ngay. Xoá trắng = lấy lại theo tháng trước. */
function prSaveIns(uid, el){
  var r = PR.data.rows.filter(function(x){ return String(x.uid) === String(uid); })[0];
  if (!r) return;
  var raw = el.value.trim(), v = raw === '' ? '' : docTien(raw);
  if (raw !== '' && !r.ins_auto && num(v) === num(r.insurance)) { el.value = moneyPlain(v); return; }
  el.disabled = true;
  call('apiSavePayTransfer', [PR.month, uid, raw === '' ? '' : String(num(v)), 'insurance']).then(function(){
    PR.cf = {};
    return loadPayroll();
  }).then(function(){
    toast(raw === '' ? 'Đã bỏ số bảo hiểm tháng này của ' + r.name + '.' : 'Đã lưu bảo hiểm cho ' + r.name + '.', 'ok');
  }).catch(function(e){ el.disabled = false; fail(e); });
}

/** Ô "Gửi lại" = Tiền chuyển − Thực nhận (âm = chuyển còn thiếu). */
function prBackCell(c){
  if (!c.xfer) return '—';
  if (!c.back) return '<span class="chip green">Đủ</span>';
  return c.back > 0 ? '<b class="back-pos">' + moneyPlain(c.back) + '</b>'
                    : '<b class="back-neg" title="Chuyển còn thiếu">−' + moneyPlain(-c.back) + '</b>';
}

/** Gõ "Tiền chuyển" rồi Enter / rời ô: lưu ngay. */
function prSaveXfer(uid, el){
  var r = PR.data.rows.filter(function(x){ return String(x.uid) === String(uid); })[0];
  if (!r) return;
  var v = docTien(el.value);
  if (num(v) === num(r.transfer)) { el.value = num(v) ? moneyPlain(v) : ''; return; }
  el.disabled = true;
  call('apiSavePayTransfer', [PR.month, uid, v]).then(function(){
    r.transfer = num(v) || '';
    renderPayroll();
    toast(num(v) ? 'Đã lưu tiền chuyển cho ' + r.name + '.' : 'Đã xóa tiền chuyển của ' + r.name + '.', 'ok');
  }).catch(function(e){ el.disabled = false; fail(e); });
}

function renderPayroll(){
  var d = PR.data;
  if (!d) return;
  document.getElementById('prStatus').innerHTML = d.locked
    ? '<span class="chip red"><i class="ico i-lock"></i>Đã chốt ' + esc(fmtStamp(d.lockedAt)) + (d.lockedBy ? ' bởi ' + esc(d.lockedBy) : '') + '</span>'
    : '<span class="chip amber">Chưa chốt — số liệu theo chấm công hiện tại</span>';
  var btn = document.getElementById('prLockBtn');
  setLabel(btn, d.locked ? 'unlock' : 'lock', d.locked ? 'Mở chốt' : 'Chốt lương tháng');
  btn.className = 'btn ' + (d.locked ? '' : 'primary');
  var T = { base: 0, otn: 0, ot: 0, offn: 0, off: 0, total: 0, xfer: 0, back: 0, ins: 0, cost: 0 };
  document.querySelector('#tblPayroll tbody').innerHTML = d.rows.length ? d.rows.map(function(r, i){
    var c = prRow(r);
    T.base += num(r.base_salary); T.otn += num(r.ot_count); T.ot += c.ot;
    T.offn += num(r.off_count); T.off += c.off; T.total += c.total; T.xfer += c.xfer; T.back += c.back;
    T.ins += c.ins; T.cost += c.cost;
    return '<tr><td class="stt">' + (i + 1) + '</td><td class="nm"><b>' + esc(r.name) + '</b></td>'
      + '<td class="num">' + moneyPlain(r.base_salary) + '</td>'
      + '<td class="num">' + (num(r.ot_count) || '—') + '</td>'
      + '<td class="num' + (r.ot_manual ? ' rate-manual' : '') + (num(r.ot_count) ? '' : ' nil') + '"' + (r.ot_manual ? ' title="Mức nhập tay"' : '') + '>'
      + (num(r.ot_rate) ? moneyPlain(r.ot_rate) : '—') + '</td>'
      + '<td class="num" style="color:#0F7A47">' + (c.ot ? '+' + moneyPlain(c.ot) : '—') + '</td>'
      + '<td class="num">' + (num(r.off_count) || '—') + '</td>'
      + '<td class="num' + (r.off_manual ? ' rate-manual' : '') + (num(r.off_count) ? '' : ' nil') + '"' + (r.off_manual ? ' title="Mức nhập tay"' : '') + '>'
      + (num(r.off_rate) ? moneyPlain(r.off_rate) : '—') + '</td>'
      + '<td class="num" style="color:#C2303B">' + (c.off ? '−' + moneyPlain(c.off) : '—') + '</td>'
      + '<td class="num"><b style="font-size:14px">' + money(c.total) + '</b></td>'
      + '<td class="num xfer"><input type="text" inputmode="decimal" class="xferin" placeholder="Nhập…" value="'
      + (c.xfer ? moneyPlain(c.xfer) : '') + '" onchange="prSaveXfer(' + r.uid + ', this)"'
      + ' onkeydown="if(event.key===\'Enter\')this.blur()"></td>'
      + '<td class="num">' + prBackCell(c) + '</td>'
      + '<td class="num ins"><input type="text" inputmode="decimal" class="xferin insin' + (r.ins_auto ? ' auto' : '') + '" placeholder="Nhập…"'
      + (r.ins_auto ? ' title="Lấy theo tháng trước — gõ số khác nếu tháng này đổi"' : '') + ' value="'
      + (r.insurance !== '' && r.insurance !== null && r.insurance !== undefined ? moneyPlain(num(r.insurance)) : '') + '" onchange="prSaveIns(' + r.uid + ', this)"'
      + ' onkeydown="if(event.key===\'Enter\')this.blur()"></td>'
      + '<td class="num cost"><b>' + money(c.cost) + '</b></td>'
      + '<td class="mid" style="white-space:nowrap">'
      + '<button class="btn sm cpy" onclick="prCopyMsg(' + r.uid + ')" title="Sao chép tin nhắn gửi nhân viên"><i class="ico i-clip"></i>Copy</button> '
      + (d.locked ? '' : '<button class="btn sm" onclick="salaryDlg(' + r.uid + ')">Mức lương</button>') + '</td></tr>';
  }).join('') : '<tr><td colspan="15" class="empty">Chưa có tài khoản nhân viên. Tạo ở Thiết lập › Tài khoản nhân viên.</td></tr>';
  document.querySelector('#tblPayroll tfoot').innerHTML = d.rows.length
    ? '<tr><td></td><td class="nm"><b>TỔNG CỘNG</b></td><td class="num">' + moneyPlain(T.base) + '</td><td class="num">' + T.otn + '</td><td></td>'
      + '<td class="num">' + moneyPlain(T.ot) + '</td><td class="num">' + T.offn + '</td><td></td>'
      + '<td class="num">' + moneyPlain(T.off) + '</td><td class="num"><b>' + money(T.total) + '</b></td>'
      + '<td class="num">' + (T.xfer ? moneyPlain(T.xfer) : '') + '</td>'
      + '<td class="num">' + (T.xfer ? (T.back < 0 ? '−' : '') + moneyPlain(Math.abs(T.back)) : '') + '</td>'
      + '<td class="num">' + (T.ins ? moneyPlain(T.ins) : '') + '</td>'
      + '<td class="num cost"><b style="font-size:16px">' + money(T.cost) + '</b></td><td></td></tr>' : '';
  cardLabels('tblPayroll');
  prRenderCards(T.cost);
}

/** Khoản thu của tháng đang xem = các lần thu tiền công trình (tạm ứng / thanh toán) có ngày trong tháng đó. */
function prIncome(month){
  return (DB.advances || []).filter(function(a){ return String(a.advance_date || '').slice(0, 7) === month; });
}

/** Khoảng tháng đang chọn ở ô "Thu – chi": null = chỉ tháng đang xem. */
function prRange(){
  var mode = (document.getElementById('prRange') || {}).value || 'm';
  var cur = String(TODAY).slice(0, 7), y = PR.month.slice(0, 4);
  if (mode === 'ytd') return { from: cur.slice(0, 4) + '-01', to: cur, label: 'từ đầu năm ' + cur.slice(0, 4) + ' đến nay' };
  if (mode === 'y') {
    var to = y === cur.slice(0, 4) ? cur : (y < cur.slice(0, 4) ? y + '-12' : '');
    if (!to) return { from: y + '-01', to: y + '-01', label: 'năm ' + y, future: true };
    return { from: y + '-01', to: to, label: 'năm ' + y + (to !== y + '-12' ? ' (đến tháng ' + Number(to.slice(5)) + ')' : '') };
  }
  if (mode === 'c') {
    var f = document.getElementById('prFrom').value, t = document.getElementById('prTo').value;
    if (f > t) { var x = f; f = t; t = x; }
    return { from: f, to: t, label: 'tháng ' + Number(f.slice(5)) + '/' + f.slice(0, 4) + ' – ' + Number(t.slice(5)) + '/' + t.slice(0, 4) };
  }
  return null;
}

function prRangeChange(){
  var mode = document.getElementById('prRange').value;
  var cus = document.getElementById('prRangeCustom');
  if (mode === 'c' && !document.getElementById('prFrom').options.length) {
    var cur = String(TODAY).slice(0, 7), opts = '', m = (Number(cur.slice(0, 4)) - 2) + '-01';
    while (m <= cur) { opts = '<option value="' + m + '">' + monthLabel(m) + '</option>' + opts; m = monthAdd(m, 1); }
    document.getElementById('prFrom').innerHTML = opts;
    document.getElementById('prTo').innerHTML = opts;
    document.getElementById('prFrom').value = cur.slice(0, 4) + '-01';
    document.getElementById('prTo').value = cur;
  }
  cus.classList.toggle('hidden', mode !== 'c');
  prRenderCards(PR.lastChi || 0);
}

/** Ô trên bảng lương: Thu công trình − Chi lương (Tổng chi) = Chênh lệch — theo tháng đang xem hoặc nhiều tháng. */
function prRenderCards(chi){
  var box = document.getElementById('prCards');
  if (!box) return;
  PR.lastChi = chi;
  var rg = prRange(), wrap = document.getElementById('prCfWrap'), note = document.getElementById('prRangeNote');
  if (rg) return prRenderRange(rg);
  wrap.classList.add('hidden');
  note.textContent = '';
  var list = prIncome(PR.month);
  var thu = list.reduce(function(s, a){ return s + num(a.amount); }, 0);
  var cl = thu - chi;
  var cur = PR.month === String(TODAY).slice(0, 7);
  box.innerHTML =
      '<div class="' + cardTone('green', thu) + '" style="cursor:pointer" onclick="prIncomeDlg()" title="Bấm để xem từng khoản thu">'
    + '<div class="t">Thu công trình ' + esc(monthLabel(PR.month).toLowerCase()) + '</div><div class="v">' + money(thu) + '</div>'
    + '<div class="s">' + list.length + ' lần thu' + (cur ? ' · tính đến hôm nay' : '') + ' — bấm để xem</div></div>'
    + '<div class="' + cardTone('', chi) + '"><div class="t">Chi lương (tổng chi)</div><div class="v">' + money(chi) + '</div>'
    + '<div class="s">Thực nhận + bảo hiểm</div></div>'
    + '<div class="' + cardTone(cl >= 0 ? 'blue' : 'red', cl) + '"><div class="t">Chênh lệch thu − chi</div>'
    + '<div class="v">' + (cl < 0 ? '−' : '+') + money(Math.abs(cl)) + '</div>'
    + '<div class="s">' + (cl >= 0 ? 'Thu đủ trả lương, còn dư' : 'Thu chưa đủ trả lương') + '</div></div>';
}

/** Thu – chi nhiều tháng: chi lương lấy từ máy chủ (1 lần gọi, nhớ lại), thu tính từ tạm ứng. */
function prRenderRange(rg){
  var box = document.getElementById('prCards'), wrap = document.getElementById('prCfWrap');
  var note = document.getElementById('prRangeNote');
  if (rg.future) {
    box.innerHTML = ''; wrap.classList.add('hidden');
    note.textContent = 'Năm ' + PR.month.slice(0, 4) + ' chưa tới.';
    return;
  }
  var key = rg.from + '_' + rg.to, data = PR.cf[key];
  if (!data) {
    note.textContent = 'Đang tính chi lương ' + rg.label + '…';
    call('apiCashflow', [rg.from, rg.to]).then(function(d){
      PR.cf[key] = d;
      var now = prRange();
      if (now && now.from + '_' + now.to === key) prRenderRange(now);
    }).catch(fail);
    return;
  }
  var thuAll = 0, chiAll = 0, lk = 0, nThu = 0;
  var rows = data.map(function(x){
    var list = prIncome(x.month);
    var thu = list.reduce(function(s, a){ return s + num(a.amount); }, 0);
    nThu += list.length;
    var cl = thu - x.chi;
    thuAll += thu; chiAll += x.chi; lk += cl;
    var sg = function(v){ return !Math.round(v) ? '<span class="z0">—</span>' : '<b class="' + (v < 0 ? 'diff-neg' : 'diff-pos') + '">' + (v < 0 ? '−' : '+') + moneyPlain(Math.abs(v)) + '</b>'; };
    return '<tr' + (x.none && !thu ? ' class="m-hide"' : '') + ' style="cursor:pointer" title="Bấm để xem bảng lương tháng này" onclick="PR.month=\'' + x.month + '\';loadPayroll()">'
      + '<td class="nm"><b>' + monthLabel(x.month) + '</b>' + (x.locked ? ' <span class="chip red"><i class="ico i-lock"></i></span>' : '') + '</td>'
      + '<td class="num"' + (thu ? ' style="color:#0F7A47"' : '') + '>' + (thu ? moneyPlain(thu) : '—') + '</td>'
      + '<td class="num">' + (x.none ? '<span class="hint" title="Tháng này chưa chấm công / chưa chốt lương trên app">chưa có bảng lương</span>'
                                                   : (x.chi ? moneyPlain(x.chi) : '—')) + '</td>'
      + '<td class="num">' + sg(cl) + '</td><td class="num">' + sg(lk) + '</td></tr>';
  });
  var cl = thuAll - chiAll;
  document.querySelector('#tblCf tbody').innerHTML = rows.reverse().join('');
  document.querySelector('#tblCf tfoot').innerHTML = '<tr><td class="nm"><b>TỔNG ' + data.length + ' THÁNG</b></td>'
    + '<td class="num"><b>' + money(thuAll) + '</b></td><td class="num"><b>' + money(chiAll) + '</b></td>'
    + '<td class="num"><b>' + (cl < 0 ? '−' : '+') + money(Math.abs(cl)) + '</b></td><td></td></tr>';
  cardLabels('tblCf');
  wrap.classList.remove('hidden');
  note.textContent = 'Bấm một dòng tháng để xem bảng lương tháng đó.';
  box.innerHTML =
      '<div class="' + cardTone('green', thuAll) + '"><div class="t">Thu công trình ' + esc(rg.label) + '</div><div class="v">' + money(thuAll) + '</div>'
    + '<div class="s">' + nThu + ' lần thu</div></div>'
    + '<div class="' + cardTone('', chiAll) + '"><div class="t">Chi lương ' + esc(rg.label) + '</div><div class="v">' + money(chiAll) + '</div>'
    + '<div class="s">Thực nhận + bảo hiểm, ' + data.filter(function(x){ return !x.none; }).length + ' tháng có bảng lương</div></div>'
    + '<div class="' + cardTone(cl >= 0 ? 'blue' : 'red', cl) + '"><div class="t">Chênh lệch thu − chi</div>'
    + '<div class="v">' + (cl < 0 ? '−' : '+') + money(Math.abs(cl)) + '</div>'
    + '<div class="s">' + (cl >= 0 ? 'Thu đủ trả lương, còn dư' : 'Thu chưa đủ trả lương') + '</div></div>';
}

function prIncomeDlg(){
  var list = prIncome(PR.month).slice().sort(function(a, b){ return String(a.advance_date).localeCompare(String(b.advance_date)); });
  var tot = 0;
  var rows = list.map(function(a, i){
    tot += num(a.amount);
    var p = (DB.projects || []).filter(function(x){ return String(x.id) === String(a.project_id); })[0] || {};
    return '<tr><td class="stt">' + (i + 1) + '</td><td class="mid">' + vn(a.advance_date) + '</td>'
      + '<td class="nm"><b>' + esc(p.name || '(công trình đã xoá)') + '</b><br><span class="hint">' + esc(partnerName(p.partner_id) || '') + '</span></td>'
      + '<td>' + esc(a.note || '') + '</td><td class="num"><b>' + moneyPlain(a.amount) + '</b></td></tr>';
  }).join('');
  openDlg({
    wide: true,
    title: '<i class="ico i-wallet"></i>Thu công trình — ' + esc(monthLabel(PR.month)),
    body: '<div class="tablewrap"><table class="mcard" id="tblIncome"><thead><tr><th class="stt">#</th><th class="mid">Ngày</th><th>Công trình</th><th>Ghi chú</th>'
        + '<th class="num">Số tiền</th></tr></thead><tbody>'
        + (rows || '<tr><td colspan="5" class="empty">Tháng này chưa thu khoản nào.</td></tr>') + '</tbody>'
        + (rows ? '<tfoot><tr><td></td><td></td><td class="nm"><b>TỔNG</b></td><td></td><td class="num"><b>' + money(tot) + '</b></td></tr></tfoot>' : '')
        + '</table></div>',
    buttons: [{ label: 'Đóng', act: closeDlg }],
  });
  cardLabels('tblIncome');
}

function salaryDlg(uid){
  var u = (DB.users || []).filter(function(x){ return String(x.id) === String(uid); })[0];
  if (!u) return;
  openDlg({
    title: 'Mức lương — ' + esc(u.display_name || u.username),
    body: '<label class="fld"><span>Lương cơ bản / tháng (đ)</span>'
        + '<input type="text" inputmode="decimal" id="sl_base" oninput="slAuto()" value="' + (num(u.base_salary) ? moneyPlain(u.base_salary) : '') + '"></label>'
        + '<div class="grid2">'
        + '<label class="fld"><span>Mức tăng ca / buổi (đ)</span>'
        + '<input type="text" inputmode="decimal" id="sl_ot" data-manual="' + (num(u.ot_rate) ? 1 : '') + '"'
        + ' oninput="slRateInput(this)" onblur="slAuto()" value="' + (num(u.ot_rate) ? moneyPlain(u.ot_rate) : '') + '"></label>'
        + '<label class="fld"><span>Mức trừ OFF / buổi (đ)</span>'
        + '<input type="text" inputmode="decimal" id="sl_off" data-manual="' + (num(u.off_rate) ? 1 : '') + '"'
        + ' oninput="slRateInput(this)" onblur="slAuto()" value="' + (num(u.off_rate) ? moneyPlain(u.off_rate) : '') + '"></label>'
        + '</div><p class="hint" style="margin:0">Tự động: <b>1 buổi OFF = lương cơ bản ÷ 26 ÷ 2</b>, <b>tăng ca = 1 buổi × 1,5</b> (làm tròn lên nghìn). '
        + 'Gõ số khác thì ô chuyển <span class="rate-manual">màu tím</span> (nhập tay); xóa trắng ô thì quay lại tự động.<br>'
        + 'Thực nhận = Lương cơ bản + số buổi tăng ca × mức tăng ca − số buổi OFF × mức trừ OFF.</p>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu', cls: 'primary', act: function(){
          var ot = document.getElementById('sl_ot'), off = document.getElementById('sl_off');
          var v = { base_salary: docTien(document.getElementById('sl_base').value),
                    ot_rate: ot.dataset.manual ? docTien(ot.value) : 0,      // 0 = tự động theo lương cơ bản
                    off_rate: off.dataset.manual ? docTien(off.value) : 0 };
          call('apiSaveSalary', [uid, v]).then(function(){
            closeDlg(); PR.cf = {};
            return reloadAll().then(loadPayroll);
          }).then(function(){ toast('Đã lưu mức lương.', 'ok'); }).catch(fail);
        } },
    ],
  });
  slAuto();
  setTimeout(function(){ document.getElementById('sl_base').focus(); }, 60);
}

/** Ô mức chưa nhập tay thì hiện mức tự động theo lương cơ bản; ô nhập tay tô tím. */
function slAuto(){
  var a = autoRates(docTien(document.getElementById('sl_base').value));
  [['sl_ot', a.ot], ['sl_off', a.off]].forEach(function(x){
    var el = document.getElementById(x[0]);
    if (!el) return;
    if (!el.dataset.manual) el.value = x[1] ? moneyPlain(x[1]) : '';
    el.classList.toggle('manual', !!el.dataset.manual);
    el.title = el.dataset.manual ? 'Nhập tay — xóa trắng để quay lại tự động' : 'Tự động theo lương cơ bản';
  });
}
function slRateInput(el){
  el.dataset.manual = el.value.trim() ? '1' : '';
  el.classList.toggle('manual', !!el.dataset.manual);
}

function prLock(){
  var d = PR.data;
  if (!d) return;
  var lock = !d.locked;
  confirmDlg(lock ? 'Chốt lương ' + monthLabel(PR.month) : 'Mở chốt ' + monthLabel(PR.month),
    lock ? 'Giữ cố định bảng lương tháng này. Nhân viên sẽ <b>không sửa được chấm công / tăng ca</b> của tháng này nữa.'
         : 'Mở chốt để sửa lại chấm công / tăng ca. Bảng lương sẽ tính lại theo chấm công hiện tại.',
    function(){
      call('apiPayrollLock', [PR.month, lock]).then(function(){ closeDlg(); PR.cf = {}; return loadPayroll(); })
        .then(function(){ toast(lock ? 'Đã chốt lương ' + monthLabel(PR.month) + '.' : 'Đã mở chốt.', 'ok'); }).catch(fail);
    }, lock ? 'primary' : 'danger');
}

/**
 * Tin nhắn gửi nhân viên:
 *   Đã chuyển: 23.426.390 đ / Lương tháng 11: 11.700.000 đ / Làm tròn: 11.700.000 đ
 * Làm tròn = (đã chuyển − lương tháng) làm tròn XUỐNG đến trăm nghìn (11.726.390 -> 11.700.000).
 */
function prCopyMsg(uid){
  var r = PR.data.rows.filter(function(x){ return String(x.uid) === String(uid); })[0];
  if (!r) return;
  var c = prRow(r);
  if (!c.xfer) return toast('Nhập "Tiền chuyển" cho ' + r.name + ' trước.', 'err');
  var back = c.xfer - c.total;
  var round = (back < 0 ? -1 : 1) * Math.floor(Math.abs(back) / 100000) * 100000;
  var NL = String.fromCharCode(10);
  var text = 'Đã chuyển: ' + money(c.xfer) + NL
    + 'Lương tháng ' + Number(PR.month.slice(5)) + ': ' + money(c.total) + NL
    + 'Làm tròn: ' + (round < 0 ? '−' : '') + money(Math.abs(round));
  copyText(text, 'Đã sao chép tin nhắn cho ' + r.name + ' — dán vào Zalo bằng Ctrl+V.');
}

/** Chép bảng lương dạng cột (tab) để dán thẳng vào Excel / Google Sheets. */
function prCopy(){
  var d = PR.data;
  if (!d || !d.rows.length) return toast('Chưa có dữ liệu.', 'err');
  var head = ['STT', 'Nhân viên', 'Lương cơ bản', 'Tăng ca (buổi)', 'Mức TC/buổi', 'Tiền tăng ca',
              'OFF (buổi)', 'Mức trừ/buổi', 'Trừ OFF', 'Thực nhận', 'Tiền chuyển', 'Gửi lại', 'Bảo hiểm', 'Tổng chi'];
  var lines = [monthLabel(PR.month) + (d.locked ? ' (đã chốt)' : ''), head.join('\t')].concat(d.rows.map(function(r, i){
    var c = prRow(r);
    return [i + 1, r.name, num(r.base_salary), num(r.ot_count), num(r.ot_rate), c.ot,
            num(r.off_count), num(r.off_rate), c.off, c.total, c.xfer || '', c.xfer ? c.back : '', c.ins || '', c.cost].join('\t');
  }));
  copyText(lines.join('\n'), 'Đã sao chép bảng lương — dán vào Excel bằng Ctrl+V.');
}

/* ==================================================== XUẤT EXCEL */

function exportSheet(kind){
  var opts = {};
  if (kind === 'debt') opts.partnerId = document.getElementById('debtPartner').value || null;
  else opts.keyword = (document.getElementById('prSearch').value || '').trim();

  toast('Đang tạo file…');
  call('apiExport', [kind, opts]).then(function(r){
    openDlg({
      title: 'Đã xuất xong',
      body: '<p style="margin-top:0">Đã tạo file <b>' + esc(r.name) + '</b> gồm <b>' + r.count
          + '</b> công trình, lưu trên Google Drive của bạn.</p>'
          + '<p class="hint">Cột <b>Thành tiền</b> và <b>Còn lại</b> là công thức trỏ vào các cột '
          + 'diện tích – đơn giá – hệ số, đối tác mở ra tự kiểm tra được.</p>'
          + (kind === 'debt' ? '<p class="hint" style="margin-bottom:0"><i class="ico i-card"></i>Khi đối tác trả đủ số tiền trong file này: '
            + 'bấm <b>Thanh toán theo file đã xuất</b> ở trang Công nợ — app tự ghi tiền cho từng công trình trong file.</p>' : ''),
      buttons: [
        { label: 'Đóng', act: closeDlg },
        { icon: 'down', label: 'Tải bản .xlsx', act: function(){ window.open(r.xlsxUrl, '_blank'); } },
        { label: 'Mở trên Google Sheets', cls: 'primary',
          act: function(){ window.open(r.url, '_blank'); } },
      ],
    });
  }).catch(fail);
}

/* ==================================================== THANH TOÁN THEO FILE CÔNG NỢ ĐÃ XUẤT */

function payByExportDlg(){
  toast('Đang tải danh sách file đã xuất…');
  call('apiDebtExports', []).then(function(list){
    var open = list.filter(function(b){ return !b.paid_at; });
    var done = list.filter(function(b){ return b.paid_at; }).slice(0, 8);
    PB_LIST = list;
    var card = function(b){
      var paid = !!b.paid_at;
      var partial = !paid && b.items.some(function(x){ return x.paid_date; });
      return '<div class="pb-card' + (paid ? ' paid' : '') + '" id="pb_card_' + b.id + '">'
        + '<div class="pb-head"><div><b>' + esc(b.partner_name || 'Tất cả đối tác') + '</b>'
        + '<small>Xuất ' + fmtStamp(b.at) + ' · ' + esc(b.user || '') + ' · '
        + '<a href="' + esc(b.file_url) + '" target="_blank" rel="noopener">' + esc(b.file_name) + '</a></small></div>'
        + '<div class="pb-amt" id="pb_sum_' + b.id + '">' + money(paid ? b.total : b.pay_total) + '</div></div>'
        + '<details' + (paid ? '' : ' open') + '><summary>' + b.items.length + ' công trình'
        + (partial ? ' · <span style="color:#0F7A47">đã trả ' + b.items.filter(function(x){ return x.paid_date; }).length + '</span>' : '')
        + '</summary><table class="pb-tbl">'
        + (paid ? '' : '<tr class="pb-th"><td><label class="pb-all"><input type="checkbox" checked onchange="pbToggleAll(' + b.id + ',this.checked)"> Đã trả</label></td>'
            + '<td>Công trình</td><td class="num">Còn lại trong file</td><td class="num">Số tiền trả lần này</td></tr>')
        + b.items.map(function(x){
            var can = !paid && !x.paid_date && x.pay > 0;
            var tick = paid ? '' : '<td class="pb-ck">' + (x.paid_date
                ? '<span class="chip green" title="Đã ghi ' + money(x.paid_amt || 0) + '"><i class="ico i-check"></i>' + vn(x.paid_date).slice(0, 5) + '</span>'
                : (can ? '<input type="checkbox" class="pb-it" data-b="' + b.id + '" data-id="' + x.id + '" data-pay="' + x.pay + '" checked onchange="pbSum(' + b.id + ')">'
                       : '<span class="hint">—</span>')) + '</td>';
            var paidBefore = num(x.paid_sum) > 0
              ? '<small class="pb-before">đã trả ' + money(x.paid_sum) + (x.paid_date ? '' : ' · còn ' + money(x.pay)) + '</small>' : '';
            return '<tr' + (x.paid_date ? ' class="pb-paid"' : '') + '>' + tick
              + '<td>' + esc(x.name) + (x.now === null ? ' <span class="chip red">đã xóa</span>' : '') + paidBefore + '</td>'
              + '<td class="num">' + money(x.remain) + '</td>'
              + (paid ? '' : '<td class="num">' + (can
                    ? '<input type="text" inputmode="decimal" class="pb-amtin" id="pb_amt_' + x.id + '_' + b.id + '" value="' + moneyPlain(x.pay) + '"'
                      + ' data-max="' + x.pay + '" oninput="pbSum(' + b.id + ')" onblur="pbFix(this,' + b.id + ')" title="Đối tác trả thiếu thì sửa số này">'
                    : '') + '</td>')
              + '</tr>';
          }).join('') + '</table></details>'
        + (paid ? '<p class="pb-done"><i class="ico i-check"></i>Đã ghi nhận thanh toán ngày ' + vn(b.paid_date) + ' · ' + esc(b.paid_by) + '</p>'
          : '<p class="hint" style="margin:6px 0 0">Bỏ tích công trình đối tác <b>chưa trả</b> lần này — các công trình đó vẫn nằm trong file để lần sau ghi tiếp.</p>'
            + '<div class="pb-act"><label>Ngày nhận tiền <input type="date" id="pb_date_' + b.id + '" value="' + TODAY + '"></label>'
            + '<button class="btn ghost sm" style="color:#C2303B" onclick="payByExportDel(' + b.id + ')">Xóa khỏi danh sách</button>'
            + '<button class="btn success" id="pb_btn_' + b.id + '" onclick="payByExport(' + b.id + ')"></button></div>')
        + '</div>';
    };
    openDlg({
      wide: true,
      title: '<i class="ico i-card"></i>Thanh toán theo file công nợ đã xuất',
      body: (open.length ? open.map(card).join('')
              : '<p class="hint" style="margin-top:0">Chưa có file nào chờ thanh toán. Chọn đối tác › <b><i class="ico i-down"></i>Xuất Excel</b> để gửi công nợ — file đó sẽ hiện ở đây.</p>')
        + (done.length ? '<h4 class="pb-sub">Đã thanh toán gần đây</h4>' + done.map(card).join('') : ''),
      buttons: [{ label: 'Đóng', act: closeDlg }],
    });
    open.forEach(function(b){ pbSum(b.id); });
  }).catch(fail);
}
var PB_LIST = [];

function pbChecked(id){
  return Array.prototype.slice.call(document.querySelectorAll('.pb-it[data-b="' + id + '"]')).filter(function(c){ return c.checked; });
}
/** Tổng tiền các công trình đang tích + chữ trên nút. */
function pbSum(id){
  var all = document.querySelectorAll('.pb-it[data-b="' + id + '"]').length;
  var ck = pbChecked(id);
  var sum = ck.reduce(function(t, c){ return t + pbAmt(c); }, 0);
  var short = 0;
  document.querySelectorAll('.pb-it[data-b="' + id + '"]').forEach(function(c){
    var el = document.getElementById('pb_amt_' + c.dataset.id + '_' + id);
    if (!el) return;
    var a = pbAmt(c), s = c.checked && a > 0 && a < num(c.dataset.pay);
    el.classList.toggle('short', s);
    el.disabled = !c.checked;
    if (s) short++;
  });
  document.getElementById('pb_sum_' + id).textContent = money(sum);
  var btn = document.getElementById('pb_btn_' + id);
  btn.disabled = !ck.length;
  setLabel(btn, 'check', ck.length && ck.length === all && !short ? 'Đối tác đã trả đủ file này'
    : 'Ghi nhận đã trả ' + ck.length + '/' + all + ' công trình' + (short ? ' (' + short + ' trả thiếu)' : ''));
}
/** Số tiền trả lần này của một công trình (ô nhập; không vượt quá số còn lại). */
function pbAmt(ck){
  var el = document.getElementById('pb_amt_' + ck.dataset.id + '_' + ck.dataset.b);
  var max = num(ck.dataset.pay);
  if (!el) return max;
  var v = docTien(el.value);
  return Math.max(0, Math.min(v, max));
}
function pbFix(el, id){
  var max = num(el.dataset.max), v = docTien(el.value);
  if (v > max){ toast('Số tiền trả không được lớn hơn số còn lại (' + money(max) + ').', 'err'); v = max; }
  el.value = v ? moneyPlain(v) : '';
  el.classList.toggle('short', v > 0 && v < max);
  pbSum(id);
}

function pbToggleAll(id, on){
  document.querySelectorAll('.pb-it[data-b="' + id + '"]').forEach(function(c){ c.checked = on; });
  pbSum(id);
}

function payByExport(id){
  var date = (document.getElementById('pb_date_' + id) || {}).value || TODAY;
  var ck = pbChecked(id);
  if (!ck.length) return toast('Hãy tích công trình đối tác đã trả.', 'err');
  var all = document.querySelectorAll('.pb-it[data-b="' + id + '"]').length;
  ck = ck.filter(function(c){ return pbAmt(c) > 0; });
  if (!ck.length) return toast('Số tiền trả đang bằng 0.', 'err');
  var total = ck.reduce(function(t, c){ return t + pbAmt(c); }, 0);
  var ids = ck.map(function(c){ return c.dataset.id; });
  var amounts = {}, short = [];
  ck.forEach(function(c){
    var a = pbAmt(c);
    amounts[c.dataset.id] = a;
    if (a < num(c.dataset.pay)) short.push(c);
  });
  confirmDlg('Ghi nhận đối tác đã trả',
    'Ghi nhận đã thu <b>' + money(total) + '</b> cho <b>' + ck.length + ' công trình</b>, ngày <b>' + vn(date) + '</b>?<br>'
    + (short.length ? '<span class="hint"><i class="ico i-warn"></i><b>' + short.length + ' công trình trả thiếu</b> — phần còn thiếu vẫn giữ trong file để lần sau ghi tiếp.</span><br>' : '')
    + (ck.length < all ? '<span class="hint">Còn <b>' + (all - ck.length) + ' công trình</b> chưa trả — vẫn giữ trong file để lần sau ghi tiếp.</span>'
                       : (short.length ? '' : '<span class="hint">Mỗi công trình được thêm một lần tạm ứng đúng bằng số tiền đã nhập.</span>')),
    function(){
      call('apiPayDebtExport', [id, date, ids, amounts]).then(function(r){
        closeDlg(); closeDlg();
        return reloadAll().then(function(){
          toast('Đã ghi nhận thu ' + money(r.total) + ' cho ' + r.count + ' công trình'
            + (r.left ? ' — file còn ' + r.left + ' công trình chưa trả.' : '.'), 'ok');
          if (r.left) payByExportDlg();
        });
      }).catch(fail);
    }, 'success', true);
}

function payByExportDel(id){
  confirmDlg('Xóa file khỏi danh sách', 'Xóa file này khỏi danh sách chờ thanh toán? (Không ảnh hưởng tiền đã ghi.)', function(){
    call('apiDeleteDebtExport', [id]).then(function(){ closeDlg(); closeDlg(); payByExportDlg(); }).catch(fail);
  }, 'danger', true);
}

/* ==================================================== TRANG TÍNH DIỆN TÍCH */

function renderArea(){
  if (!AREA_ROWS.length) AREA_ROWS = [newFloor(1)];
  document.querySelector('#tblArea tbody').innerHTML = AREA_ROWS.map(function(f, i){
    return '<tr><td class="stt">' + (i+1) + '</td>'
      + '<td><input type="text" value="' + esc(f.name) + '" onchange="areaEdit(' + i + ',\'name\',this.value)"></td>'
      + '<td><input type="text" inputmode="decimal" style="text-align:right" value="'
      + (num(f.length) ? dienTichVn(f.length) : '') + '" onchange="areaEdit(' + i + ',\'length\',this.value)"></td>'
      + '<td><input type="text" inputmode="decimal" style="text-align:right" value="'
      + (num(f.width) ? dienTichVn(f.width) : '') + '" onchange="areaEdit(' + i + ',\'width\',this.value)"></td>'
      + '<td><input type="text" inputmode="decimal" style="text-align:right" value="'
      + (num(f.area) ? dienTichVn(f.area) : '') + '" onchange="areaEdit(' + i + ',\'area\',this.value)"></td>'
      + '<td class="mid"><button class="btn ghost sm" style="color:#C2303B" onclick="areaDel(' + i + ')"><i class="ico i-x"></i></button></td></tr>';
  }).join('');
  cardLabels('tblArea');
  document.getElementById('areaTotal').textContent =
    dienTichVn(AREA_ROWS.reduce(function(s, f){ return s + num(f.area); }, 0));
}

function areaAdd(){ AREA_ROWS.push(newFloor(AREA_ROWS.length + 1)); renderArea(); }
function areaDel(i){ AREA_ROWS.splice(i, 1); renderArea(); }
function areaReset(){ AREA_ROWS = [newFloor(1)]; renderArea(); }

function areaEdit(i, key, val){
  AREA_ROWS[i][key] = key === 'name' ? val : docSo(val);
  if (key === 'length' || key === 'width'){
    AREA_ROWS[i].area = AREA_ROWS[i].length * AREA_ROWS[i].width;
  }
  renderArea();
}

/* ==================================================== TRANG THIẾT LẬP */

function renderSettings(){
  var s = DB.settings;
  document.getElementById('stTitle').textContent = isAdmin() ? 'Thiết lập' : 'Tài khoản';
  document.getElementById('stSub').textContent = isAdmin()
    ? 'Tài khoản, nhân viên, thư mục Drive, sao lưu và dữ liệu' : 'Đổi mật khẩu đăng nhập';
  renderLocalState();
  document.getElementById('st_me').innerHTML ='Đang đăng nhập: <b>' + esc(ME.name) + '</b> ('
    + esc(ME.username) + ') — ' + esc(ME.title);
  document.getElementById('st_drive').value = s.drive_root_id
    ? 'https://drive.google.com/drive/folders/' + s.drive_root_id : '';
  document.getElementById('st_driveName').innerHTML = s.drive_root_name
    ? '<i class="ico i-folder"></i>Đang dùng thư mục: <b>' + esc(s.drive_root_name) + '</b>' : 'Chưa chọn thư mục.';
  document.getElementById('st_lastSync').textContent = s.last_sync || '';
  renderRenameBox();
  document.getElementById('st_autosync').innerHTML = s.auto_sync === '1'
    ? '<i class="ico i-pause"></i>Tắt tự đồng bộ' : '<i class="ico i-alarm"></i>Bật tự đồng bộ 15 phút';
  document.getElementById('st_name').value = s.user_display_name || '';
  document.getElementById('st_role').value = s.user_role || '';
  document.getElementById('st_user').value = s.auth_username || '';
  document.getElementById('st_org').value = s.export_org || '';
  var dl = document.getElementById('st_dataLink'); if (dl) dl.href = DB.dataUrl || '#';
  document.getElementById('st_daily').innerHTML =
    s.daily_backup === '1' ? '<i class="ico i-pause"></i>Tắt sao lưu hằng ngày' : '<i class="ico i-alarm"></i>Bật sao lưu hằng ngày';
}

/** Trang Thiết lập chia thẻ (chỉ quản trị): tk = Tài khoản, nv = Nhân viên, tm = Thư mục, sl = Sao lưu & dữ liệu. */
function stTab(k){
  document.querySelectorAll('#stTabs button').forEach(function(b){ b.classList.toggle('on', b.dataset.k === k); });
  document.querySelectorAll('#page-settings .stp').forEach(function(p){ p.classList.toggle('on', p.dataset.k === k); });
}

/* ---------- Trang Hướng dẫn (nội dung ở js/huongdan.js, tạo từ _huong_dan_nv) ---------- */
var GD_NOW = 1;
function guideGo(n){
  n = Math.min(Math.max(n, 1), GUIDE.length); GD_NOW = n;
  document.getElementById('gdToc').innerHTML = GUIDE.map(function(g, i){
    return '<button type="button"' + (i + 1 === n ? ' class="on"' : '') + ' onclick="guideGo(' + (i + 1) + ')"><span>' + (i + 1) + '</span>' + g.t + '</button>';
  }).join('');
  document.getElementById('gdSel').innerHTML = GUIDE.map(function(g, i){
    return '<option value="' + (i + 1) + '"' + (i + 1 === n ? ' selected' : '') + '>' + (i + 1) + '. ' + g.t + '</option>';
  }).join('');
  document.getElementById('gdTitle').textContent = n + '. ' + GUIDE[n - 1].t;
  document.getElementById('gdBody').innerHTML = GUIDE[n - 1].h;
  document.getElementById('gdPrev').style.visibility = n > 1 ? '' : 'hidden';
  document.getElementById('gdNext').style.visibility = n < GUIDE.length ? '' : 'hidden';
  document.getElementById('main').scrollTop = 0;
  return false;
}

/** Phóng to ảnh hướng dẫn: điện thoại vuốt để xem từng phần, chạm lần nữa để đóng. */
function guideZoom(img){
  var z = document.createElement('div');
  z.id = 'gdZoom';
  z.innerHTML = '<img src="' + img.getAttribute('src') + '" alt=""' + (img.width < img.height ? ' class="tall"' : '') + '><button type="button" class="btn"><i class="ico i-x"></i>Đóng</button>';
  z.onclick = function(){ z.remove(); };
  document.body.appendChild(z);
}

function stFileName(inp){
  document.getElementById('st_fileName').textContent = inp.files[0] ? inp.files[0].name : 'Chưa chọn tệp';
}

function saveAccount(){
  call('apiSaveSettings', [{
    user_display_name: document.getElementById('st_name').value,
    user_role: document.getElementById('st_role').value,
    auth_username: document.getElementById('st_user').value.trim(),
  }]).then(function(){ return reloadAll(); })
    .then(function(){ toast('Đã lưu thông tin tài khoản.', 'ok'); }).catch(fail);
}

function saveOptions(){
  call('apiSaveSettings', [{
    export_org: document.getElementById('st_org').value,
  }]).then(function(){ return reloadAll(); })
    .then(function(){ toast('Đã lưu tùy chọn.', 'ok'); }).catch(fail);
}

function savePassword(){
  var p0 = document.getElementById('st_p0').value;
  var p1 = document.getElementById('st_p1').value;
  var p2 = document.getElementById('st_p2').value;
  if (p1 !== p2) return toast('Hai ô mật khẩu mới không giống nhau.', 'err');
  call('apiChangePassword', [p0, p1]).then(function(r){
    if (r && r.token){ TOKEN = r.token; saveToken(TOKEN); }
    ['st_p0','st_p1','st_p2'].forEach(function(id){ document.getElementById(id).value = ''; });
    toast('Đã đổi mật khẩu.', 'ok');
  }).catch(fail);
}

function doBackup(){
  toast('Đang sao lưu…');
  call('apiBackup').then(function(r){
    toast('Đã sao lưu: ' + r.name, 'ok');
  }).catch(fail);
}

/** Chọn 1 trong các bản sao lưu để khôi phục. */
function restoreDlg(){
  toast('Đang mở thư mục sao lưu…');
  call('apiListBackups', []).then(function(list){
    openDlg({
      title: '<i class="ico i-restore"></i>Khôi phục từ bản sao lưu',
      body: '<p class="hint" style="margin-top:0">Chọn bản muốn lấy lại. Trước khi khôi phục, app <b>tự sao lưu dữ liệu hiện tại</b> '
          + '(bản ghi "trước khi khôi phục") — lỡ chọn nhầm thì khôi phục lại bản đó. Mật khẩu và thiết lập giữ nguyên.</p>'
          + (list.length ? '<div class="rs-list">' + list.map(function(b, i){
              return '<div class="rs-item"><div><b>' + fmtStamp(b.when) + '</b>'
                + (i === 0 ? ' <span class="chip green">mới nhất</span>' : '')
                + (b.before_restore ? ' <span class="chip amber">trước khi khôi phục</span>' : '')
                + '<small>' + esc(b.name) + '</small></div>'
                + '<button class="btn sm warn-btn" onclick="restoreDo(\'' + b.id + '\',\'' + esc(b.when) + '\')">Khôi phục bản này</button></div>';
            }).join('') + '</div>'
            : '<p class="hint">Chưa có bản sao lưu nào. Bấm <b><i class="ico i-up"></i>Sao lưu ngay</b> hoặc bật sao lưu hằng ngày.</p>'),
      buttons: [{ label: 'Đóng', act: closeDlg }],
    });
  }).catch(fail);
}

function restoreDo(id, when){
  confirmDlg('Khôi phục dữ liệu',
    'Đưa toàn bộ dữ liệu (công trình, đối tác, tạm ứng, phát sinh, chấm công, bảng lương…) về như lúc <b>' + fmtStamp(when) + '</b>?<br>'
    + '<span class="hint">Mọi thay đổi sau thời điểm đó sẽ mất khỏi bảng chính — nhưng dữ liệu hiện tại được sao lưu lại trước, '
    + 'nên vẫn lấy lại được.</span>',
    function(){
      toast('Đang khôi phục… (có thể mất vài chục giây)');
      call('apiRestoreBackup', [id]).then(function(r){
        closeDlg(); closeDlg();
        return reloadAll().then(function(){ toast('Đã khôi phục dữ liệu về lúc ' + fmtStamp(r.from) + '.', 'ok'); });
      }).catch(fail);
    }, 'danger', true);
}

function toggleDailyBackup(){
  var on = DB.settings.daily_backup !== '1';
  call('apiEnableDailyBackup', [on]).then(function(){
    return reloadAll();
  }).then(function(){
    toast(on ? 'Đã bật sao lưu tự động mỗi ngày lúc 1 giờ sáng.' : 'Đã tắt sao lưu tự động.', 'ok');
  }).catch(fail);
}

/* --------------------------------------------- Thư mục Drive */

function saveDriveRoot(){
  var v = document.getElementById('st_drive').value.trim();
  if (!v) return toast('Hãy dán link thư mục Google Drive.', 'err');
  toast('Đang kiểm tra thư mục và đồng bộ…');
  call('apiSaveDriveRoot', [v]).then(function(r){
    return reloadAll().then(function(){ toast(r.summary, 'ok'); });
  }).catch(fail);
}

function syncDrive(){
  if (!DB.settings.drive_root_id){
    return toast(isAdmin() ? 'Chưa chọn thư mục Drive — vào Thiết lập → Thư mục Google Drive.'
                           : 'Quản lý chưa chọn thư mục Drive.', 'err');
  }
  toast('Đang đồng bộ thư mục Drive…');
  call('apiSyncDrive').then(function(r){
    return reloadAll().then(function(){ toast(r.summary, 'ok'); });
  }).catch(fail);
}

/** Số thư mục chờ thêm tên đối tác (giống pendingRenameCount_ ở máy chủ). */
function pendingRenames(){
  return DB.projects.filter(function(p){
    return p.drive_id && p.folder_state !== 'missing' && p.partner_id
      && /thi[eế]t k[eế]|th[aẩ]m tra/i.test(catName(p.category || '') + ' ' + (p.category || ''))
      && !/\([^()]+\)\s*$/.test(String(p.folder_name || '').trim());
  });
}
function renderRenameBox(){
  var el = document.getElementById('st_renamePending');
  if (!el) return;
  var n = pendingRenames().length;
  el.innerHTML = n ? 'Đang chờ đổi tên: <b>' + n + '</b> thư mục' : 'Không có thư mục nào chờ đổi tên.';
  var st = DB.settings || {};
  document.getElementById('st_lastRename').innerHTML = (st.last_rename ? 'Lần đổi gần nhất: ' + esc(st.last_rename) : '')
    + (st.last_rename_err ? '<span class="renameerr">' + esc(st.last_rename_err).split(String.fromCharCode(10)).join('<br>') + '</span>' : '');
}
function renameNow(){
  var n = pendingRenames().length;
  if (!n) return toast('Không có thư mục nào chờ đổi tên.', 'ok');
  if (!confirm('Đổi tên ' + n + ' thư mục ngay bây giờ?\nNếu nhân viên đang mở file trong thư mục thì nên đợi 23h.')) return;
  call('apiRenameFoldersNow', []).then(function(r){
    return reloadAll().then(function(){
      toast('Đã đổi tên ' + r.renamed + ' thư mục' + (r.failed ? ', lỗi ' + r.failed + ' — xem chi tiết ở khung đổi tên.' : '.'),
            r.failed ? 'err' : 'ok');
    });
  }).catch(fail);
}

function toggleAutoSync(){
  var on = DB.settings.auto_sync !== '1';
  call('apiEnableAutoSync', [on]).then(function(){ return reloadAll(); }).then(function(){
    toast(on ? 'Đã bật tự đồng bộ mỗi 15 phút.' : 'Đã tắt tự đồng bộ.', 'ok');
  }).catch(fail);
}

/* --------------------------------------------- Tài khoản nhân viên */

/** Chuẩn hóa tên đăng nhập giống máy chủ (normLogin_ trong CongViec.gs):
 *  "0969.776.655" / "+84969776655" / "969776655" -> "0969776655". */
function normLogin(v){
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (!/^\+?\d[\d\s.\-()]*$/.test(s)) return s.replace(/\s+/g, '');
  var d = s.replace(/\D/g, '');
  if (/^84\d{9}$/.test(d)) d = '0' + d.slice(2);
  else if (/^[1-9]\d{8}$/.test(d)) d = '0' + d;
  return d;
}

function appLink(){ return location.href.split('#')[0].split('?')[0]; }

/** Chép chữ vào bộ nhớ tạm; máy không cho chép tự động thì hiện hộp để chép tay. */
function copyText(text, okMsg){
  function manual(){
    openDlg({ nested: document.getElementById('mask').classList.contains('on'),
      title: 'Sao chép nội dung này',
      body: '<textarea id="cp_txt" rows="6" readonly style="width:100%">' + esc(text) + '</textarea>'
          + '<p class="hint">Bấm giữ (điện thoại) hoặc Ctrl+C (máy tính) để chép.</p>',
      buttons: [{ label: 'Đóng', cls: 'primary', act: closeDlg }] });
    setTimeout(function(){ var t = document.getElementById('cp_txt'); t.focus(); t.select(); }, 60);
  }
  if (navigator.clipboard && window.isSecureContext){
    navigator.clipboard.writeText(text).then(function(){ toast(okMsg || 'Đã sao chép.', 'ok'); }, manual);
  } else {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    if (ok) toast(okMsg || 'Đã sao chép.', 'ok'); else manual();
  }
}

/** Tin nhắn gửi nhân viên qua Zalo (giống Luyện Toán THCS). */
function loginMessage(u){
  return 'PVA Design Office\n'
    + 'Link: ' + appLink() + '\n'
    + 'Tên đăng nhập: ' + u.username + '\n'
    + 'Mật khẩu: ' + u.username + ' (nếu chưa đổi)';
}

function copyUser(id){
  var u = (DB.users || []).filter(function(x){ return String(x.id) === String(id); })[0];
  if (u) copyText(loginMessage(u), 'Đã sao chép, dán vào Zalo để gửi.');
}

function renderUsers(){
  var tb = document.querySelector('#tblUsers tbody');
  var rows = DB.users || [];
  tb.innerHTML = rows.length ? rows.map(function(u){
    return '<tr data-id="' + u.id + '" onclick="pick(\'tblUsers\',' + u.id + ',event)"'
      + ' ondblclick="editUser(' + u.id + ')">'
      + '<td class="nm"><b>' + esc(u.username) + '</b></td><td>' + esc(u.display_name) + '</td>'
      + '<td class="mid">' + (u.role === 'admin' ? '<span class="chip blue">Quản lý</span>'
                                                 : '<span class="chip gray">Nhân viên</span>') + '</td>'
      + '<td class="mid">' + (u.active === '0' ? '<span class="chip red">Đã khóa</span>'
                                               : '<span class="chip green">Hoạt động</span>')
      + (u.test === '1' ? ' <span class="chip amber" title="Tài khoản thử nghiệm — không hiện ở Bảng lương">Test</span>' : '') + '</td>'
      + '<td class="mid full" style="white-space:nowrap" onclick="event.stopPropagation()">'
      + '<button class="btn sm" onclick="copyUser(' + u.id + ')"><i class="ico i-clip"></i>Sao chép</button> '
      + '<button class="btn sm" onclick="resetUser(' + u.id + ')">Đặt lại MK</button></td></tr>';
  }).join('') : '<tr><td colspan="5" class="empty">Chưa có tài khoản nhân viên nào.</td></tr>';
  cardLabels('tblUsers');
  if (SEL.tblUsers) pick('tblUsers', SEL.tblUsers);
  renderTsShare();
}

/** Danh sách tick: ai được đồng nghiệp xem chấm công / tăng ca. */
function renderTsShare(){
  var box = document.getElementById('tsShareBox');
  if (!box) return;
  var hidden = String((DB.settings || {}).ts_hidden || '').split(',').filter(String);
  var rows = (DB.users || []).filter(function(u){ return u.active !== '0'; });
  box.innerHTML = rows.length ? rows.map(function(u){
    return '<label class="tsshare-it"><input type="checkbox" value="' + u.id + '"'
      + (hidden.indexOf(String(u.id)) < 0 ? ' checked' : '') + ' onchange="saveTsShare()"> '
      + esc(u.display_name || u.username) + (u.role === 'admin' ? ' <span class="chip blue">QL</span>' : '') + '</label>';
  }).join('') : '<p class="hint" style="margin:0">Chưa có tài khoản nhân viên.</p>';
}
function saveTsShare(){
  var hidden = [];
  document.querySelectorAll('#tsShareBox input[type=checkbox]').forEach(function(c){ if (!c.checked) hidden.push(c.value); });
  call('apiSaveTsHidden', [hidden]).then(function(v){
    DB.settings = DB.settings || {};
    DB.settings.ts_hidden = v;
    toast(hidden.length ? 'Đã lưu — ẩn ' + hidden.length + ' người khỏi mục xem chéo.' : 'Đã lưu — mọi người xem được của nhau.', 'ok');
  }).catch(fail);
}

function editUser(id){
  id = id || selected('tblUsers', 'Tài khoản nhân viên');
  if (!id) return;
  userDlg((DB.users || []).filter(function(u){ return String(u.id) === String(id); })[0]);
}

function userDlg(u){
  var isNew = !u;
  u = u || { role: 'staff', active: '1' };
  openDlg({
    title: isNew ? 'Thêm tài khoản nhân viên' : 'Sửa tài khoản',
    body: '<div class="grid2">'
        + '<label class="fld"><span>Tên đăng nhập * (không dấu, dùng số điện thoại được)</span>'
        + '<input type="text" id="us_user" autocomplete="off" autocapitalize="none" spellcheck="false"'
        + ' placeholder="vd: 0969776655" value="' + esc(u.username) + '"></label>'
        + '<label class="fld"><span>Họ tên</span>'
        + '<input type="text" id="us_name" placeholder="vd: Nguyễn Văn A" value="' + esc(u.display_name) + '"></label></div>'
        + '<div class="grid2">'
        + '<label class="fld"><span>Quyền</span><select id="us_role">'
        + '<option value="staff"' + (u.role !== 'admin' ? ' selected' : '') + '>Nhân viên — nhập diện tích, phát sinh</option>'
        + '<option value="admin"' + (u.role === 'admin' ? ' selected' : '') + '>Quản lý — thấy đơn giá, công nợ</option>'
        + '</select></label>'
        + '<label class="fld"><span>' + (isNew ? 'Mật khẩu (để trống = trùng tên đăng nhập)'
                                                : 'Mật khẩu mới (để trống = giữ nguyên)') + '</span>'
        + '<input type="text" id="us_pass" autocomplete="new-password" autocapitalize="none"></label></div>'
        + '<p class="hint" id="us_hint" style="margin-top:-4px"></p>'
        + '<label style="display:flex;gap:7px;align-items:center;font-size:13px;margin:4px 0 10px">'
        + '<input type="checkbox" id="us_active" style="width:auto"' + (u.active !== '0' ? ' checked' : '') + '>'
        + ' Cho phép đăng nhập</label>'
        + '<label style="display:flex;gap:7px;align-items:center;font-size:13px;margin:-4px 0 10px">'
        + '<input type="checkbox" id="us_test" style="width:auto"' + (u.test === '1' ? ' checked' : '') + '>'
        + ' <span><b>Test</b> — tài khoản thử nghiệm, không hiện ở Bảng lương</span></label>'
        + '<label class="fld"><span>Ghi chú</span><input type="text" id="us_note" value="' + esc(u.note) + '"></label>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Lưu', cls: 'primary', act: function(){
          var rec = {
            id: u.id || null,
            username: normLogin(document.getElementById('us_user').value),
            display_name: document.getElementById('us_name').value.trim(),
            role: document.getElementById('us_role').value,
            password: document.getElementById('us_pass').value.trim(),
            active: document.getElementById('us_active').checked,
            test: document.getElementById('us_test').checked,
            note: document.getElementById('us_note').value,
          };
          if (!rec.username) return toast('Hãy nhập tên đăng nhập.', 'err');
          var defPw = isNew && !rec.password;
          call('apiSaveUser', [rec]).then(function(id){
            closeDlg(); SEL.tblUsers = id;
            return reloadAll().then(function(){
              if (isNew) showCreated(id, defPw);
              else toast('Đã lưu tài khoản.', 'ok');
            });
          }).catch(fail);
        } },
    ],
  });
  // Cho thấy ngay số điện thoại sẽ được lưu thế nào (giữ số 0 đầu).
  var inp = document.getElementById('us_user'), hint = document.getElementById('us_hint');
  inp.oninput = function(){
    var n = normLogin(inp.value);
    hint.innerHTML = n && n !== inp.value.trim().toLowerCase()
      ? 'Sẽ lưu tên đăng nhập là: <b>' + esc(n) + '</b>' : '';
  };
  setTimeout(function(){ inp.focus(); }, 60);
}

/** Vừa tạo tài khoản: hiện tin nhắn đăng nhập kèm nút Sao chép để gửi Zalo. */
function showCreated(id, defPw){
  var u = (DB.users || []).filter(function(x){ return String(x.id) === String(id); })[0];
  if (!u) return toast('Đã thêm tài khoản.', 'ok');
  var msg = defPw ? loginMessage(u)
    : 'PVA Design Office\nLink: ' + appLink() + '\nTên đăng nhập: ' + u.username + '\nMật khẩu: (mật khẩu bạn vừa đặt)';
  openDlg({
    title: 'Đã thêm tài khoản ' + esc(u.username),
    body: '<p style="margin-top:0">Gửi tin nhắn này cho <b>' + esc(u.display_name) + '</b> qua Zalo:</p>'
        + '<textarea rows="5" readonly style="width:100%">' + esc(msg) + '</textarea>',
    buttons: [
      { label: 'Đóng', act: closeDlg },
      { icon: 'clip', label: 'Sao chép', cls: 'primary', act: function(){
          closeDlg(); copyText(msg, 'Đã sao chép, dán vào Zalo để gửi.'); } },
    ],
  });
}

function resetUser(id){
  var u = (DB.users || []).filter(function(x){ return String(x.id) === String(id); })[0];
  if (!u) return;
  confirmDlg('Đặt lại mật khẩu', 'Đặt lại mật khẩu của <b>' + esc(u.username) + '</b> thành <b>'
    + esc(u.username) + '</b>?<br><span class="hint">Người này sẽ bị đăng xuất khỏi mọi máy.</span>', function(){
      call('apiResetUserPassword', [id]).then(function(){
        closeDlg();
        openDlg({
          title: 'Đã đặt lại mật khẩu',
          body: '<p style="margin-top:0">Mật khẩu của <b>' + esc(u.username) + '</b> giờ là <b>' + esc(u.username) + '</b>.</p>',
          buttons: [
            { label: 'Đóng', act: closeDlg },
            { icon: 'clip', label: 'Sao chép tin nhắn', cls: 'primary', act: function(){
                closeDlg(); copyText(loginMessage(u), 'Đã sao chép, dán vào Zalo để gửi.'); } },
          ],
        });
      }).catch(fail);
    }, 'primary');
}

function delUser(){
  var id = selected('tblUsers', 'Tài khoản nhân viên');
  if (!id) return;
  var u = DB.users.filter(function(x){ return String(x.id) === String(id); })[0];
  confirmDlg('Xóa tài khoản', 'Xóa tài khoản <b>' + esc(u.username) + '</b>?<br>'
    + '<span class="hint">Dữ liệu người này đã nhập vẫn giữ nguyên. Muốn tạm chặn thì bỏ tích '
    + '“Cho phép đăng nhập” thay vì xóa.</span>', function(){
      call('apiDeleteUser', [id]).then(function(){
        closeDlg(); SEL.tblUsers = null;
        return reloadAll();
      }).then(function(){ toast('Đã xóa tài khoản.', 'ok'); }).catch(fail);
    });
}

function doImport(){
  var f = document.getElementById('st_file').files[0];
  if (!f) return toast('Hãy chọn file congtrinh_export.json trước.', 'err');
  var replace = document.getElementById('st_replace').checked;
  var reader = new FileReader();
  reader.onload = function(){
    var payload;
    try { payload = JSON.parse(reader.result); }
    catch (e){ return toast('File không phải JSON hợp lệ.', 'err'); }
    var n = ['partners','projects','advances','floors'].map(function(k){
      return (payload[k] || []).length + ' ' + k;
    }).join(', ');
    confirmDlg('Nạp dữ liệu',
      'Nạp <b>' + n + '</b>.<br>'
      + (replace ? '<b style="color:#C2303B">Toàn bộ dữ liệu hiện có sẽ bị xóa trước khi nạp.</b>'
                 : 'Dữ liệu mới được nối thêm vào dữ liệu hiện có.'),
      function(){
        toast('Đang nạp…');
        call('apiImport', [payload, replace ? 'replace' : 'append']).then(function(r){
          closeDlg();
          return reloadAll().then(function(){
            toast('Đã nạp: ' + Object.keys(r).map(function(k){ return r[k] + ' ' + k; }).join(', '), 'ok');
          });
        }).catch(fail);
      }, 'danger');
  };
  reader.readAsText(f, 'utf-8');
}

/* ==================================================== HỘP THOẠI CHUNG

   Các lớp DOM riêng biệt thay vì một lớp dùng chung: hộp thoại lồng (thêm tạm ứng,
   bảng tầng) mở ở lớp 2, nhờ vậy form công trình ở lớp 1 vẫn còn sống — người dùng
   gõ dở tên/diện tích rồi mở bảng tầng thì quay ra vẫn còn nguyên.
   `cfg.nested = true` -> mở ở lớp 2; dùng lớp 3 khi báo xung đột từ bảng tầng.
   closeDlg() luôn đóng lớp trên cùng.          */

function dlgIds(lvl){
  var suffix = lvl === 1 ? '' : String(lvl), dlg = 'dlg' + suffix;
  return { mask: 'mask' + suffix, dlg: dlg, title: dlg + 'Title', body: dlg + 'Body', foot: dlg + 'Foot' };
}

function topLevel(){
  if (document.getElementById('mask3').classList.contains('on')) return 3;
  return document.getElementById('mask2').classList.contains('on') ? 2 : 1;
}

/** Cầm thanh tiêu đề kéo hộp thoại đi chỗ khác (chuột và cảm ứng). */
function dragDlg(dlgId){
  var dlg = document.getElementById(dlgId), head = dlg.querySelector('.dlghead');
  var sx = 0, sy = 0, bx = 0, by = 0, r0 = null, on = false;
  function pos(){ var m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(dlg.style.transform || ''); return m ? [+m[1], +m[2]] : [0, 0]; }
  function clamp(v, lo, hi){ return Math.max(lo, Math.min(hi, v)); }
  head.addEventListener('pointerdown', function(e){
    if (e.button !== 0 || e.target.closest('.dlgx')) return;
    var p = pos(); bx = p[0]; by = p[1]; sx = e.clientX; sy = e.clientY; r0 = dlg.getBoundingClientRect(); on = true;
    try { head.setPointerCapture(e.pointerId); } catch (err) {}
    head.classList.add('dragging'); e.preventDefault();
  });
  head.addEventListener('pointermove', function(e){
    if (!on) return;
    // Vị trí mới của mép trái / mép trên; giữ thanh tiêu đề luôn trong màn hình để còn cầm kéo lại
    var left = clamp(r0.left + e.clientX - sx, 120 - r0.width, window.innerWidth - 120);
    var top = clamp(r0.top + e.clientY - sy, 0, window.innerHeight - 60);
    dlg.style.transform = 'translate(' + (bx + left - r0.left) + 'px,' + (by + top - r0.top) + 'px)';
  });
  function stop(){ on = false; head.classList.remove('dragging'); }
  head.addEventListener('pointerup', stop);
  head.addEventListener('pointercancel', stop);
  head.addEventListener('dblclick', function(e){ if (!e.target.closest('.dlgx')) dlg.style.transform = ''; });
}

function openDlg(cfg){
  var lvl = cfg.nested === 3 ? 3 : (cfg.nested ? 2 : 1);
  var id = dlgIds(lvl);
  document.getElementById(id.dlg).classList.toggle('wide', !!cfg.wide);
  document.getElementById(id.title).innerHTML = cfg.title;
  document.getElementById(id.body).innerHTML = cfg.body;

  var foot = document.getElementById(id.foot);
  foot.innerHTML = '';
  var left = document.createElement('div');
  left.className = 'grow';
  foot.appendChild(left);
  cfg.buttons.forEach(function(b){
    var el = document.createElement('button');
    el.className = 'btn ' + (b.cls || '');
    setLabel(el, b.icon, b.label);
    el.onclick = b.act;
    foot.appendChild(el);
  });
  document.getElementById(id.dlg).style.transform = '';   // mỗi lần mở: về giữa màn hình
  document.getElementById(id.mask).classList.add('on');
}

function closeDlg(){
  var id = dlgIds(topLevel());
  mtClose();
  document.getElementById(id.mask).classList.remove('on');
}

function confirmDlg(title, html, onOk, cls, nested){
  openDlg({
    nested: !!nested,
    title: title,
    body: '<p style="margin:0">' + html + '</p>',
    buttons: [
      { label: 'Hủy', act: closeDlg },
      { label: 'Đồng ý', cls: cls || 'danger', act: onOk },
    ],
  });
}

/* ==================================================== CÀI ĐẶT NHƯ ỨNG DỤNG (PWA)
   sw.js lưu sẵn giao diện trong máy -> lần sau mở ngay. Có bản mới thì tự tải lại một lần. */
/** App đã cài trên máy tính (cửa sổ riêng): mở ra là phóng to hết màn hình (vẫn thấy thanh Taskbar). */
(function maximizeInstalledApp(){
  try {
    var standalone = window.matchMedia('(display-mode: standalone)').matches
                  || window.matchMedia('(display-mode: window-controls-overlay)').matches;
    var phone = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    if (!standalone || phone) return;
    var fit = function(){
      if (window.outerWidth >= screen.availWidth - 8 && window.outerHeight >= screen.availHeight - 8) return;
      window.moveTo(screen.availLeft || 0, screen.availTop || 0);
      window.resizeTo(screen.availWidth, screen.availHeight);
    };
    fit();
    setTimeout(fit, 300);
  } catch (e) { /* trình duyệt không cho thì thôi */ }
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  var hadSW = !!navigator.serviceWorker.controller;
  // app mở cả ngày vẫn nhận bản mới: hỏi lại khi quay về cửa sổ, tối đa 10 phút một lần
  navigator.serviceWorker.register('sw.js').then(function(reg){
    var last = Date.now();
    var ask = function(){
      if (document.hidden || Date.now() - last < 600000) return;
      last = Date.now();
      reg.update().catch(function(){});
    };
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('focus', ask);
    setInterval(ask, 60000);
  }).catch(function(){});
  navigator.serviceWorker.addEventListener('controllerchange', function(){
    if (hadSW && !window.__reloaded){ window.__reloaded = true; reloadWhenIdle(); }
  });
}

/** Có bản mới: chỉ tải lại khi không mở hộp thoại và không đang gõ, để khỏi mất chữ đang nhập. */
function appBusy(){
  var a = document.activeElement;
  return !!document.querySelector('.mask.on') || BUSY.n > 0
    || AREA_ROWS.some(function(r){ return num(r.area) || num(r.length) || num(r.width); })   // bảng tính diện tích không lưu ở đâu
    || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}
function reloadWhenIdle(){
  if (!appBusy()) return location.reload();
  setTimeout(reloadWhenIdle, 3000);
}
