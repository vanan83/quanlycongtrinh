/* ==================================================== BÁO GIÁ & HỢP ĐỒNG
   Một form nhập (chủ nhà, công trình, gói…) -> 3 văn bản: Báo giá, HĐ thiết kế, HĐ giám sát phần thô.
   Bảng giá gói + thông tin công ty lưu ở settings.doc_cfg (JSON, chỉ quản trị). Bản nháp form lưu trên máy. */

var DQ = { tab: 'bg', ready: false, cur: null, dirty: false };   // cur = { id, kind } văn bản đã lưu đang mở

var DQ_DEFAULT = {
  noi: 'Đà Nẵng',
  // Thông tin công ty / cá nhân KHÔNG ghi ở đây (repo công khai): lấy từ máy chủ (settings.doc_cfg, chỉ quản trị đọc)
  cty: { ten: '', viet_tat: '', dai_dien: '', chuc_vu: 'Giám đốc', hoc_vi: '', dia_chi: '', dt: '', email: '', mst: '', tk: '', tk_cty: '', gpkd: '' },
  cn: { ten: '', dia_chi: '', dt: '', tk: '', cccd: '', cccd_ngay: '', cccd_noi: '', cchn: '' },
  goi: [
    { ma: 'Gói 1', ten: 'Gói 1 – Thiết kế kiến trúc, kết cấu, điện nước và nội thất', gia: 220000,
      hoso: ['Phương án mặt bằng công năng (chỉnh sửa tối đa 03 lần)', 'Phối cảnh 3D mặt tiền công trình',
             'Hồ sơ thiết kế xin phép xây dựng', 'Hồ sơ thiết kế kiến trúc thi công', 'Hồ sơ thiết kế kết cấu',
             'Hồ sơ thiết kế điện, cấp thoát nước', 'Phối cảnh 3D nội thất', 'Hồ sơ triển khai thi công nội thất'] },
    { ma: 'Gói 2', ten: 'Gói 2 – Thiết kế kiến trúc, kết cấu, điện nước', gia: 150000,
      hoso: ['Phương án mặt bằng công năng (chỉnh sửa tối đa 03 lần)', 'Phối cảnh 3D mặt tiền công trình',
             'Hồ sơ thiết kế xin phép xây dựng', 'Hồ sơ thiết kế kiến trúc thi công', 'Hồ sơ thiết kế kết cấu',
             'Hồ sơ thiết kế điện, cấp thoát nước'] },
  ],
  dutoan_gia: 15000,
  tam_ung: 40,
  gs_phi: 10000000,
  tg_mb: 7, tg_3d: 7, tg_tc: 20, hieu_luc: 30,
};

var DQ_CAN_CU = [
  'Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015;',
  'Luật Xây dựng số 50/2014/QH13 ngày 18/6/2014; Luật số 62/2020/QH14 ngày 17/6/2020 sửa đổi, bổ sung một số điều của Luật Xây dựng;',
  'Nghị định số 37/2015/NĐ-CP ngày 22/4/2015 của Chính phủ quy định chi tiết về hợp đồng xây dựng; Nghị định số 50/2021/NĐ-CP ngày 01/4/2021 sửa đổi, bổ sung một số điều của Nghị định số 37/2015/NĐ-CP;',
  'Nghị định số 06/2021/NĐ-CP ngày 26/01/2021 của Chính phủ quy định chi tiết một số nội dung về quản lý chất lượng, thi công xây dựng và bảo trì công trình xây dựng;',
  'Nghị định số 175/2024/NĐ-CP ngày 30/12/2024 của Chính phủ quy định chi tiết một số điều và biện pháp thi hành Luật Xây dựng về quản lý hoạt động xây dựng;',
  'Thông tư số 02/2023/TT-BXD ngày 03/3/2023 của Bộ Xây dựng hướng dẫn một số nội dung về hợp đồng xây dựng;',
  'Nhu cầu và khả năng thực tế của các bên.',
];

/* ------------------------------------------------------------ cấu hình */
function dqCfg(){
  var raw = (DB && DB.settings && DB.settings.doc_cfg) || '';
  if (!raw) { try { raw = localStorage.getItem('pva_doc_cfg') || ''; } catch (e) {} }
  var c = {};
  try { c = raw ? JSON.parse(raw) : {}; } catch (e) { c = {}; }
  var d = JSON.parse(JSON.stringify(DQ_DEFAULT));
  Object.keys(c).forEach(function(k){
    if (k === 'cty' || k === 'cn') d[k] = Object.assign(d[k], c[k] || {});
    else if (c[k] !== undefined && c[k] !== null) d[k] = c[k];
  });
  if (!Array.isArray(d.goi) || !d.goi.length) d.goi = JSON.parse(JSON.stringify(DQ_DEFAULT.goi));
  return d;
}

/** Ô tiền: chỉ lấy chữ số ("15.000", "15,000", "15000" đều = 15000). */
function dqTien(s){ return Math.abs(docTien(s)); }

/* ------------------------------------------------------------ số -> chữ */
function dqDocSo(n){
  n = Math.round(Math.abs(num(n)));
  if (!n) return 'Không';
  var D = ['không','một','hai','ba','bốn','năm','sáu','bảy','tám','chín'];
  var U = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];
  function doc3(x, full){
    var h = Math.floor(x / 100), t = Math.floor(x % 100 / 10), u = x % 10, w = [];
    if (full || h) w.push(D[h] + ' trăm');
    if (t === 0) { if (u && (full || h)) w.push('lẻ'); }
    else if (t === 1) w.push('mười');
    else w.push(D[t] + ' mươi');
    if (u) {
      if (u === 1 && t > 1) w.push('mốt');
      else if (u === 5 && t > 0) w.push('lăm');
      else if (u === 4 && t > 1) w.push('tư');
      else w.push(D[u]);
    }
    return w.join(' ');
  }
  var g = [];
  while (n > 0) { g.push(n % 1000); n = Math.floor(n / 1000); }
  var out = [], started = false;
  for (var i = g.length - 1; i >= 0; i--) {
    if (!g[i]) continue;
    out.push(doc3(g[i], started) + U[i]);
    started = true;
  }
  var s = out.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------------------------------------ form */
var DQ_FIELDS = ['so','ngay','ten','dt','cccd','cccd_ngay','cccd_noi','diachi','ct','dd','tang','dtich',
  'goi','dutoan','giam','tkcty','tamung','gs_phi','gs_batdau','gs_thang','gpxd','tkdv','nhathau','noiky'];

function dqForm(){
  var f = {};
  DQ_FIELDS.forEach(function(k){
    var el = document.getElementById('dq_' + k);
    if (!el) return;
    f[k] = el.type === 'checkbox' ? el.checked : String(el.value || '').trim();
  });
  var pj = document.getElementById('dq_proj');
  f.proj = pj ? pj.value : '';
  f.extra = [];
  document.querySelectorAll('#dqExtra .dqx').forEach(function(r){
    var t = r.querySelector('.x_ten').value.trim(), m = r.querySelector('.x_tien').value.trim();
    if (t || m) f.extra.push({ ten: t, tien: m });
  });
  return f;
}

function dqSaveDraft(){
  try {
    localStorage.setItem('pva_doc_form', JSON.stringify(dqForm()));
    localStorage.setItem('pva_doc_cur', DQ.cur ? JSON.stringify(DQ.cur) : '');
  } catch (e) {}
}

function dqLoadDraft(){
  var f = {};
  try { f = JSON.parse(localStorage.getItem('pva_doc_form') || '{}') || {}; } catch (e) {}
  return f;
}

function dqFillForm(f){
  DQ_FIELDS.forEach(function(k){
    var el = document.getElementById('dq_' + k);
    if (!el || f[k] === undefined) return;
    if (el.type === 'checkbox') el.checked = !!f[k];
    else el.value = f[k];
  });
  var box = document.getElementById('dqExtra');
  if (box) box.innerHTML = (f.extra || []).map(dqExtraRow).join('');
}

function dqExtraRow(x){
  x = x || {};
  return '<div class="dqx"><input type="text" class="x_ten" placeholder="Tên hạng mục, VD: Thiết kế sân vườn" value="' + esc(x.ten || '') + '">' +
    '<input type="text" inputmode="numeric" class="x_tien" placeholder="Số tiền" value="' + esc(x.tien || '') + '">' +
    '<button type="button" class="btn sm ghost" title="Bỏ hạng mục" onclick="dqExtraDel(this)"><i class="ico i-x"></i></button></div>';
}
function dqExtraAdd(){
  document.getElementById('dqExtra').insertAdjacentHTML('beforeend', dqExtraRow());
  var all = document.querySelectorAll('#dqExtra .x_ten');
  all[all.length - 1].focus();
}
function dqExtraDel(btn){
  btn.closest('.dqx').remove();
  dqSaveDraft(); dqRender();
}

/** Gọi khi vào trang (renderAll). Lần đầu dựng form, các lần sau chỉ làm mới danh sách. */
function renderDocs(){
  var page = document.getElementById('page-docs');
  if (!page || !isAdmin()) return;
  var cfg = dqCfg();
  // danh sách gói
  var sel = document.getElementById('dq_goi');
  var cur = sel.value;
  sel.innerHTML = cfg.goi.map(function(g){
    return '<option value="' + esc(g.ma) + '">' + esc(g.ma) + ' – ' + moneyPlain(g.gia) + ' đ/m²</option>';
  }).join('');
  // danh sách công trình
  var ps = document.getElementById('dq_proj');
  var pcur = ps.value;
  var list = (DB.projects || []).slice().sort(function(a, b){
    return (b.create_date || '') < (a.create_date || '') ? -1 : 1;
  });
  ps.innerHTML = '<option value="">— Nhập tay (không lấy từ công trình) —</option>' + list.map(function(p){
    var pn = partnerName(p.partner_id);
    return '<option value="' + esc(p.id) + '">' + esc(p.name) + (pn ? ' · ' + esc(pn) : '') + '</option>';
  }).join('');
  ps.value = pcur;
  if (!DQ.ready) {
    var d = dqLoadDraft();
    if (!d.ngay) d.ngay = TODAY;
    if (!d.gs_phi) d.gs_phi = moneyPlain(cfg.gs_phi);
    if (!d.tamung) d.tamung = String(cfg.tam_ung);
    if (!d.noiky) d.noiky = cfg.noi;
    dqFillForm(d);
    try { DQ.cur = JSON.parse(localStorage.getItem('pva_doc_cur') || 'null'); } catch (e) { DQ.cur = null; }
    if (DQ.cur && !(DB.docs || []).some(function(x){ return String(x.id) === String(DQ.cur.id); })) DQ.cur = null;
    if (DQ.cur) DQ.tab = DQ.cur.kind;
    var onEdit = function(e){
      if (!e.target.closest('.dqform')) return;
      DQ.dirty = true;
      dqSaveDraft(); dqRender();
    };
    page.addEventListener('input', onEdit);
    page.addEventListener('change', onEdit);
    window.addEventListener('resize', dqFit);
    DQ.ready = true;
  } else if (cur) sel.value = cur;
  if (!sel.value && cfg.goi[0]) sel.value = cfg.goi[0].ma;
  dqTab(DQ.tab);
}

function dqTab(t){
  if (DQ.cur && DQ.cur.kind !== t) {   // đang mở văn bản loại khác -> thành văn bản mới, số tự đánh lại
    DQ.cur = null;
    var so = document.getElementById('dq_so');
    if (so) so.value = '';
    DQ.dirty = true;
    dqSaveDraft();
  }
  DQ.tab = t;
  document.querySelectorAll('#dqTabs button').forEach(function(b){
    b.classList.toggle('on', b.dataset.t === t);
  });
  document.querySelectorAll('#page-docs [data-for]').forEach(function(el){
    el.style.display = el.dataset.for.split(' ').indexOf(t) >= 0 ? '' : 'none';
  });
  dqRender();
}

/** Lấy thông tin từ công trình đã có: tên, diện tích (bảng tầng nếu có), đối tác. */
function dqFromProject(){
  var id = document.getElementById('dq_proj').value;
  if (!id) return;
  var p = (DB.projects || []).filter(function(x){ return String(x.id) === String(id); })[0];
  if (!p) return;
  var fl = floorsOf(p.id);
  var area = fl.length ? fl.reduce(function(s, x){ return s + num(x.area); }, 0) : num(p.area);
  var part = (DB.partners || []).filter(function(x){ return String(x.id) === String(p.partner_id); })[0] || {};
  var set = function(k, v){ var el = document.getElementById('dq_' + k); if (el && v !== undefined && v !== '') el.value = v; };
  set('ct', p.name);
  if (area) set('dtich', String(Math.round(area * 100) / 100).replace('.', ','));
  if (fl.length) set('tang', String(fl.length));
  set('ten', part.name);
  set('dt', part.phone);
  set('diachi', part.address);
  dqSaveDraft();
  dqRender();
  toast('Đã lấy thông tin từ công trình — kiểm tra lại tên chủ nhà, địa điểm.', 'ok');
}

function dqClear(){
  confirmDlg('Lập văn bản mới?', 'Xóa hết các ô để lập mới (giữ bảng giá gói).'
    + (DQ.dirty ? '<br><b style="color:#C2303B">Có thay đổi chưa lưu sẽ mất</b> — muốn giữ thì bấm Hủy rồi <i class="ico i-save"></i>Lưu.'
                : (DQ.cur ? '<br>Văn bản đang mở vẫn còn trong <i class="ico i-folder"></i>Đã lập.' : '')), function(){
    closeDlg();
    var cfg = dqCfg();
    try { localStorage.removeItem('pva_doc_form'); } catch (e) {}
    document.querySelectorAll('#page-docs .dqform input, #page-docs .dqform textarea').forEach(function(el){
      if (el.type === 'checkbox') el.checked = false; else el.value = '';
    });
    dqFillForm({ extra: [], ngay: TODAY, gs_phi: moneyPlain(cfg.gs_phi), tamung: String(cfg.tam_ung), noiky: cfg.noi });
    document.getElementById('dq_proj').value = '';
    DQ.cur = null; DQ.dirty = false;
    dqSaveDraft();
    dqRender();
  });
}

/* ------------------------------------------------------------ tính tiền */
function dqCalc(f, cfg){
  var g = cfg.goi.filter(function(x){ return x.ma === f.goi; })[0] || cfg.goi[0];
  var area = docSo(f.dtich);
  var rows = [];
  var gAmt = area && g ? Math.round(area * num(g.gia)) : 0;
  rows.push({ ten: g ? g.ten : '', dvt: 'm²', kl: area, dg: g ? num(g.gia) : 0, tt: gAmt });
  rows.push({ ten: 'Hồ sơ xin phép xây dựng', note: 'Đã gồm trong gói' });
  var dAmt = 0;
  if (f.dutoan) {
    dAmt = Math.round(area * num(cfg.dutoan_gia));
    rows.push({ ten: 'Lập dự toán công trình', dvt: 'm²', kl: area, dg: num(cfg.dutoan_gia), tt: dAmt });
  }
  var kAmt = 0;
  (f.extra || []).forEach(function(x){
    var t = dqTien(x.tien);
    kAmt += t;
    rows.push({ ten: x.ten || 'Hạng mục khác', tt: t });
  });
  var sub = gAmt + dAmt + kAmt;
  var pct = docSo(f.giam);
  var giam = pct > 0 ? Math.round(sub * pct / 100 / 1000) * 1000 : 0;
  var tong = Math.round((sub - giam) / 1000) * 1000;
  return { goi: g, area: area, rows: rows, sub: sub, pct: pct, giam: giam, tong: tong };
}

/* ------------------------------------------------------------ dựng văn bản */
function dqP(v, ph){   // giá trị người dùng nhập, trống thì để chỗ điền tay
  return v ? esc(v) : '<span class="ph">' + (ph || '……………') + '</span>';
}
function dqNgay(iso){
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? { d: m[3], m: m[2], y: m[1], s: m[3] + '/' + m[2] + '/' + m[1] } : null;
}
function dqSoTien(n){ return n ? moneyPlain(n) : ''; }
function dqArea(a){ return a ? String(Math.round(a * 100) / 100).replace('.', ',') : ''; }

function dqQuocHieu(f, cfg){
  var n = dqNgay(f.ngay);
  return '<p class="c b" style="margin:0">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>' +
    '<p class="c b"><u>Độc lập – Tự do – Hạnh phúc</u></p>' +
    '<p class="r i" style="margin:6pt 0 10pt">' + esc(cfg.noi) + ', ngày ' + (n ? n.d : dqP('', '…')) +
    ' tháng ' + (n ? n.m : dqP('', '…')) + ' năm ' + (n ? n.y : dqP('', '…')) + '</p>';
}
function dqCanCu(){
  return '<p class="b i" style="margin-top:4pt">Căn cứ:</p>' + DQ_CAN_CU.map(function(c){
    return '<p class="g i cc">- ' + c + '</p>';
  }).join('');
}
function dqDieu(n, t){ return '<h4 class="dieu">Điều ' + n + '. ' + t.toUpperCase() + '</h4>'; }
function dqMuc(n, t){ return '<p class="b muc">' + n + ' ' + t + '</p>'; }
function dqG(t){ return '<p class="g">- ' + t + '</p>'; }
function dqPara(t){ return '<p class="ind">' + t + '</p>'; }
function dqChuKy(trai, phai, tenTrai, tenPhai, dauTrai, dauPhai){
  var o = function(tt, ten, dau){
    return '<td><p class="c b">' + tt + '</p><p class="c i sm">(Ký, ghi rõ họ tên' + (dau ? ', đóng dấu' : '') + ')</p>' +
      '<div style="height:70pt"></div><p class="c b">' + ten + '</p></td>';
  };
  return '<table class="ky"><tr>' + o(trai, tenTrai, dauTrai) + o(phai, tenPhai, dauPhai) + '</tr></table>';
}
/** 'Ông Nguyễn Văn A' -> 'NGUYỄN VĂN A' (đã có chữ Ông/Bà ở trước hoặc ở chữ ký thì khỏi lặp). */
function dqTenHoa(t){ return String(t || '').replace(/^\s*(ông|bà|anh|chị)\s+/i, '').toUpperCase(); }
function dqSoHd(f, kh){
  var n = dqNgay(f.ngay);
  return 'Số: ' + dqP(f.so, '…') + '/' + (n ? n.y : dqP('', '…')) + '/' + kh;
}
function dqBenA(f, label){
  return '<p class="b" style="margin-top:4pt">' + label + '</p>' +
    '<p class="in">Ông/Bà: <b>' + dqP(dqTenHoa(f.ten)) + '</b></p>' +
    '<p class="in">CCCD số: ' + dqP(f.cccd) + '&nbsp;&nbsp; cấp ngày: ' + dqP(f.cccd_ngay, '……') +
    '&nbsp;&nbsp; tại: ' + dqP(f.cccd_noi) + '</p>' +
    '<p class="in">Địa chỉ: ' + dqP(f.diachi) + '</p>' +
    '<p class="in">Điện thoại: ' + dqP(f.dt) + '</p>';
}
function dqBangTien(c, header){
  var h = '<table class="t"><thead><tr><th style="width:7%">TT</th><th>' + (header || 'Nội dung') + '</th>' +
    '<th style="width:7%">ĐVT</th><th style="width:12%">Khối lượng<br>(m²)</th><th style="width:13%">Đơn giá<br>(đồng/m²)</th>' +
    '<th style="width:16%">Thành tiền<br>(đồng)</th></tr></thead><tbody>';
  c.rows.forEach(function(r, i){
    h += '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(r.ten) + '</td><td class="c">' + (r.dvt || '') +
      '</td><td class="r">' + (r.kl ? dqArea(r.kl) : '') + '</td><td class="r">' + (r.dg ? moneyPlain(r.dg) : '') +
      '</td><td class="r' + (r.note ? ' sm' : '') + '">' + (r.note ? r.note : dqSoTien(r.tt)) + '</td></tr>';
  });
  h += '<tr><td colspan="5" class="r b">Tổng chi phí</td><td class="r b">' + dqSoTien(c.sub) + '</td></tr>';
  if (c.giam) h += '<tr><td colspan="5" class="r">Giảm giá ' + String(c.pct).replace('.', ',') + '%</td><td class="r">-' +
    moneyPlain(c.giam) + '</td></tr>';
  h += '<tr class="tot"><td colspan="5" class="r b">TỔNG CHI PHÍ THIẾT KẾ (làm tròn)</td><td class="r b red">' +
    (c.tong ? moneyPlain(c.tong) : dqP('', '…')) + '</td></tr></tbody></table>';
  return h;
}

function dqBaoGia(f, cfg, c){
  var n = dqNgay(f.ngay), ct = cfg.cty;
  var quyMo = dqP(f.tang, '…') + ' tầng, tổng diện tích sàn khoảng ' + dqP(dqArea(c.area), '…') + ' m²';
  var h = '<div class="bghead"><p class="c b navy" style="font-size:14pt;margin:0">' + esc(ct.ten) + '</p>' +
    '<p class="c sm" style="margin:2pt 0 0">Địa chỉ: ' + esc(ct.dia_chi) + '</p>' +
    '<p class="c sm" style="margin:0">Điện thoại: ' + esc(ct.dt) + ' &nbsp;•&nbsp; Email: ' + esc(ct.email) + '</p></div>' +
    '<p class="c b navy" style="font-size:16pt;margin:12pt 0 0">BÁO GIÁ THIẾT KẾ XÂY DỰNG</p>' +
    '<p class="c i sm" style="margin:0 0 10pt">Số: ' + dqP(f.so, '…') + '/' + (n ? n.y : dqP('', '…')) + '/BG-' +
    esc(ct.viet_tat) + ' &nbsp;–&nbsp; ' + esc(cfg.noi) + ', ngày ' + (n ? n.s : dqP('', '…/…/…')) + '</p>' +
    '<table class="info"><tr><td class="b">Kính gửi:</td><td>' + dqP(f.ten) + (f.dt ? ' – ĐT: ' + esc(f.dt) : '') + '</td></tr>' +
    '<tr><td class="b">Công trình:</td><td>' + dqP(f.ct) + '</td></tr>' +
    '<tr><td class="b">Địa điểm:</td><td>' + dqP(f.dd) + '</td></tr>' +
    '<tr><td class="b">Quy mô:</td><td>' + quyMo + '</td></tr></table>' +
    '<p class="r i sm" style="margin:4pt 0 2pt">Đơn vị tính: đồng</p>' + dqBangTien(c) +
    '<p class="i sm" style="margin-top:4pt">Bằng chữ: ' + (c.tong ? dqDocSo(c.tong) + ' đồng' : dqP('', '…')) +
    '. Giá trên chưa bao gồm thuế VAT; diện tích tạm tính, thanh toán theo diện tích thực tế trên hồ sơ thiết kế. ' +
    '<b>Báo giá có hiệu lực ' + dq2(cfg.hieu_luc) + ' ngày kể từ ngày lập.</b></p>';
  var hs = (c.goi && c.goi.hoso || []).slice();
  if (f.dutoan) hs.push('Dự toán công trình');
  var khoi = function(t, lines){
    return '<p class="b navy" style="margin:8pt 0 1pt">' + t + '</p>' + lines.map(function(l){
      return '<p class="g sm" style="margin-bottom:1pt;text-align:left">• ' + l + '</p>';
    }).join('');
  };
  h += khoi('1. HỒ SƠ BÀN GIAO', [esc(hs.join('; ')) + '.', '02 bộ bản in khổ A3 có ký tên, đóng dấu + 01 bộ file PDF.']);
  h += khoi('2. THỜI GIAN THỰC HIỆN', [
    'Phương án mặt bằng: ' + dq2(cfg.tg_mb) + ' ngày; phối cảnh 3D: ' + dq2(cfg.tg_3d) + ' ngày sau khi chốt mặt bằng.',
    'Hồ sơ thiết kế thi công: ' + dq2(cfg.tg_tc) + ' ngày sau khi chốt phương án kiến trúc.',
    'Chỉnh sửa phương án mặt bằng, phối cảnh tối đa 03 lần không tính phí.']);
  // mục 3 nằm cột trái, chữ ký cột phải -> báo giá gọn 1 trang (cả khi mở bằng Word)
  h += '<table class="ky" style="margin-top:0"><tr><td style="width:62%;vertical-align:top">' +
    khoi('3. THANH TOÁN', [
      'Đợt 1: tạm ứng khoảng ' + esc(f.tamung || cfg.tam_ung) + '% giá trị khi ký hợp đồng.',
      'Đợt 2: thanh toán phần còn lại khi bàn giao hồ sơ thiết kế thi công.',
      'Chuyển khoản: STK ' + esc(dqTk(f, cfg)) + '.']) +
    '</td><td style="width:38%;vertical-align:top"><p class="c b" style="margin-top:8pt">NGƯỜI LẬP BÁO GIÁ</p><p class="c i sm">' + esc(ct.chuc_vu) +
    '</p><div style="height:54pt"></div><p class="c b">' + esc((ct.hoc_vi ? ct.hoc_vi + ' ' : '') + ct.dai_dien) + '</p></td></tr></table>';
  return h;
}
/** Tài khoản nhận tiền: tích 'tài khoản công ty' thì dùng TK công ty, không thì TK cá nhân. */
function dqTk(f, cfg){ return f.tkcty && cfg.cty.tk_cty ? cfg.cty.tk_cty : cfg.cty.tk; }
function dq2(n){ n = String(n || ''); return n.length === 1 ? '0' + n : n; }

function dqHdThietKe(f, cfg, c){
  var ct = cfg.cty, n = dqNgay(f.ngay);
  var h = dqQuocHieu(f, cfg) +
    '<p class="c b" style="font-size:16pt;margin:0">HỢP ĐỒNG</p>' +
    '<p class="c b" style="margin:0">TƯ VẤN THIẾT KẾ XÂY DỰNG CÔNG TRÌNH</p>' +
    '<p class="c i" style="margin:0 0 4pt">' + dqSoHd(f, 'HĐTK-' + esc(ct.viet_tat)) + '</p>' +
    '<p class="c b" style="margin:0">Công trình: ' + dqP(f.ct) + '</p>' +
    '<p class="c" style="margin:0 0 8pt">Địa điểm: ' + dqP(f.dd) + '</p>' + dqCanCu() +
    '<p style="margin-top:6pt">Hôm nay, ngày ' + (n ? n.s : dqP('', '…/…/…')) + ', tại ' + dqP(f.noiky || ('Văn phòng ' + ct.ten)) +
    ', chúng tôi gồm:</p>' + dqBenA(f, 'BÊN GIAO THẦU – CHỦ ĐẦU TƯ (Bên A):') +
    '<p class="b" style="margin-top:4pt">BÊN NHẬN THẦU – ĐƠN VỊ TƯ VẤN (Bên B):</p>' +
    '<p class="in b">' + esc(ct.ten) + '</p>' +
    '<p class="in">Đại diện: Ông ' + esc(ct.dai_dien) + '&nbsp;&nbsp;&nbsp; Chức vụ: ' + esc(ct.chuc_vu) + '</p>' +
    '<p class="in">Địa chỉ: ' + esc(ct.dia_chi) + '</p>' +
    '<p class="in">Điện thoại: ' + esc(ct.dt) + '&nbsp;&nbsp;&nbsp; Email: ' + esc(ct.email) + '</p>' +
    '<p class="in">Mã số thuế: ' + esc(ct.mst) + '</p>' +
    '<p class="in">Tài khoản: ' + esc(dqTk(f, cfg)) + '</p>' +
    (ct.gpkd ? '<p class="in i sm">' + esc(ct.gpkd) + '.</p>' : '') +
    '<p style="margin-top:4pt">Hai bên thống nhất ký kết hợp đồng tư vấn thiết kế xây dựng với các điều khoản sau:</p>';
  var hs = (c.goi && c.goi.hoso || []).slice();
  if (f.dutoan) hs.push('Dự toán công trình');
  h += dqDieu(1, 'Nội dung công việc') +
    dqPara('Bên A giao cho Bên B lập hồ sơ thiết kế công trình theo <b>' + esc(c.goi ? c.goi.ten : '') + '</b>, gồm:') +
    hs.map(function(x){ return dqG(esc(x) + ';'); }).join('') +
    dqPara('Thủ tục nộp hồ sơ xin giấy phép xây dựng: ' + dqP('', 'Bên B thực hiện thay Bên A / Bên A tự thực hiện') +
      '; lệ phí cấp phép do Bên A chi trả.');
  h += dqDieu(2, 'Yêu cầu chất lượng và sản phẩm bàn giao') +
    dqG('Hồ sơ lập theo quy chuẩn, tiêu chuẩn hiện hành, đủ để xin phép và thi công xây dựng;') +
    dqG('Bàn giao 02 bộ hồ sơ bản in khổ A3 có ký tên, đóng dấu và 01 bộ file PDF gửi qua email / Zalo;') +
    dqG('File gốc (CAD, 3D) thuộc quyền tác giả của Bên B, chỉ cung cấp khi hai bên có thỏa thuận riêng.');
  h += dqDieu(3, 'Thời gian thực hiện') +
    dqG('Phương án mặt bằng: ' + dq2(cfg.tg_mb) + ' ngày kể từ ngày ký hợp đồng và nhận đủ thông tin, yêu cầu của Bên A;') +
    dqG('Phối cảnh 3D: ' + dq2(cfg.tg_3d) + ' ngày kể từ khi Bên A chốt phương án mặt bằng;') +
    dqG('Hồ sơ thiết kế thi công: ' + dq2(cfg.tg_tc) + ' ngày kể từ khi Bên A chốt phương án kiến trúc;') +
    dqG('Giấy phép xây dựng: theo thời gian giải quyết của cơ quan nhà nước có thẩm quyền.') +
    dqPara('Thời gian Bên A xem xét, góp ý, chốt phương án không tính vào thời gian thực hiện của Bên B. Khi một bên gặp khó khăn làm chậm tiến độ phải báo ngay cho bên kia; việc gia hạn do lỗi của Bên B không làm tăng giá hợp đồng.');
  h += dqDieu(4, 'Giá trị hợp đồng') + dqBangTien(c) +
    '<p class="i" style="margin-top:4pt">(Bằng chữ: ' + (c.tong ? dqDocSo(c.tong) + ' đồng' : dqP('', '…')) + '.)</p>' +
    dqG('Diện tích trên là tạm tính; giá trị thanh toán cuối cùng tính theo diện tích sàn xây dựng thực tế thể hiện trên hồ sơ thiết kế hoàn chỉnh;') +
    dqG('Giá trên chưa bao gồm thuế giá trị gia tăng (VAT). Trường hợp Bên A cần xuất hóa đơn, thuế VAT tính theo thuế suất hiện hành;') +
    dqG('Giá trên không bao gồm lệ phí cấp giấy phép, chi phí khảo sát địa chất, đo đạc (nếu có).');
  var pct = docSo(f.tamung || cfg.tam_ung);
  var tu = c.tong && pct ? Math.round(c.tong * pct / 100 / 100000) * 100000 : 0;
  h += dqDieu(5, 'Tạm ứng và thanh toán') +
    dqG('Đợt 1 – Tạm ứng: ' + (tu ? '<b>' + moneyPlain(tu) + ' đồng</b> (' + dqDocSo(tu).toLowerCase() + ' đồng)' : dqP('', '…') + ' đồng') +
      ', khoảng ' + esc(String(pct || '…')) + '% giá trị hợp đồng, ngay sau khi ký hợp đồng;') +
    dqG('Đợt 2 – Thanh toán phần còn lại sau khi Bên B bàn giao hồ sơ thiết kế thi công, trong vòng 05 ngày kể từ ngày bàn giao;') +
    dqG('Hình thức: chuyển khoản vào tài khoản của Bên B nêu trên hoặc tiền mặt.');
  h += dqDieu(6, 'Thay đổi thiết kế') +
    dqG('Bên A được chỉnh sửa phương án mặt bằng công năng và phối cảnh tối đa 03 lần không tính phí;') +
    dqG('Sau khi đã chốt phương án, nếu Bên A thay đổi công năng, mặt bằng dẫn đến phải làm lại phối cảnh 3D, hồ sơ triển khai thì Bên B tính chi phí phát sinh tối thiểu 30% giá trị hợp đồng (tùy mức độ thay đổi), hai bên thống nhất bằng phụ lục trước khi thực hiện;') +
    dqG('Thay đổi diện tích, quy mô công trình thì giá trị hợp đồng điều chỉnh theo đơn giá tại Điều 4.');
  h += dqDieu(7, 'Quyền và nghĩa vụ của Bên A') + [
    'Cung cấp cho Bên B giấy tờ đất, hiện trạng khu đất và yêu cầu thiết kế; góp ý, chốt phương án đúng hẹn;',
    'Thanh toán cho Bên B đầy đủ, đúng hạn theo Điều 5;',
    'Được sở hữu và sử dụng hồ sơ thiết kế để xây dựng đúng công trình nêu trong hợp đồng;',
    'Không sử dụng hồ sơ thiết kế cho công trình khác khi chưa có sự đồng ý của Bên B;',
    'Các quyền và nghĩa vụ khác theo quy định của pháp luật.'].map(dqG).join('');
  h += dqDieu(8, 'Quyền và nghĩa vụ của Bên B') + [
    'Thực hiện đầy đủ công việc tại Điều 1, đúng tiến độ tại Điều 3, đúng quy chuẩn, tiêu chuẩn hiện hành;',
    'Chịu trách nhiệm về chất lượng hồ sơ thiết kế do mình lập; sửa chữa sai sót của hồ sơ không tính phí;',
    'Giám sát tác giả, giải thích và làm rõ hồ sơ thiết kế trong quá trình thi công khi Bên A có yêu cầu;',
    'Yêu cầu Bên A cung cấp thông tin, tài liệu cần thiết và thanh toán đúng hạn;',
    'Giữ quyền tác giả đối với hồ sơ thiết kế; bảo mật thông tin của Bên A;',
    'Các quyền và nghĩa vụ khác theo quy định của pháp luật.'].map(dqG).join('');
  h += dqDieu(9, 'Tạm dừng, chấm dứt hợp đồng') +
    dqG('Bên A dừng thực hiện hợp đồng: thanh toán cho Bên B theo khối lượng công việc Bên B đã thực hiện; khoản tạm ứng được trừ vào giá trị này;') +
    dqG('Bên B không thực hiện hoặc chậm quá 15 ngày so với tiến độ mà không có lý do chính đáng: Bên A có quyền chấm dứt hợp đồng và được hoàn lại phần tạm ứng chưa tương ứng với khối lượng đã làm.');
  h += dqDieu(10, 'Vi phạm hợp đồng và giải quyết tranh chấp') +
    dqG('Bên vi phạm nghĩa vụ hợp đồng bị phạt tối đa 12% giá trị phần hợp đồng bị vi phạm theo quy định của Luật Xây dựng và bồi thường thiệt hại (nếu có);') +
    dqG('Tranh chấp được giải quyết bằng thương lượng, hòa giải; không thành thì đưa ra Tòa án nhân dân có thẩm quyền giải quyết.');
  h += dqDieu(11, 'Điều khoản chung') +
    dqPara('Các bên cam kết thực hiện đúng các điều khoản của hợp đồng. Mọi thông báo, sửa đổi, bổ sung phải lập thành văn bản hoặc phụ lục hợp đồng. Hợp đồng có hiệu lực kể từ ngày ký, hết hiệu lực khi hai bên hoàn thành nghĩa vụ và thanh lý hợp đồng. Hợp đồng lập thành 02 bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.') +
    dqChuKy('ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B', dqP(dqTenHoa(f.ten)), esc(ct.dai_dien), false, true);
  return h;
}

function dqHdGiamSat(f, cfg){
  var cn = cfg.cn, n = dqNgay(f.ngay), bd = dqNgay(f.gs_batdau);
  var phi = dqTien(f.gs_phi);
  var row = function(a, b, c){ return '<tr><td class="c">' + a + '</td><td>' + b + '</td><td>' + c + '</td></tr>'; };
  var h = dqQuocHieu(f, cfg) +
    '<p class="c b" style="font-size:16pt;margin:0">HỢP ĐỒNG</p>' +
    '<p class="c b" style="margin:0">TƯ VẤN GIÁM SÁT THI CÔNG PHẦN THÔ (KẾT CẤU BÊ TÔNG CỐT THÉP)</p>' +
    '<p class="c i" style="margin:0 0 8pt">' + dqSoHd(f, 'HĐGS') + '</p>' + dqCanCu() +
    '<p style="margin-top:6pt">Hôm nay, ngày ' + (n ? n.s : dqP('', '…/…/…')) + ', tại ' + dqP(f.noiky) + ', chúng tôi gồm:</p>' +
    dqBenA(f, 'BÊN A – CHỦ ĐẦU TƯ (sau đây gọi là Bên A):') +
    '<p class="b" style="margin-top:4pt">BÊN B – TƯ VẤN GIÁM SÁT (sau đây gọi là Bên B):</p>' +
    '<p class="in">Ông: <b>' + esc(cn.ten) + '</b></p>' +
    '<p class="in">CCCD số: ' + dqP(cn.cccd) + '&nbsp;&nbsp; cấp ngày: ' + dqP(cn.cccd_ngay, '……') + '&nbsp;&nbsp; tại: ' + dqP(cn.cccd_noi) + '</p>' +
    (cn.cchn ? '<p class="in">Chứng chỉ hành nghề giám sát thi công xây dựng số: ' + esc(cn.cchn) + '</p>' : '') +
    '<p class="in">Địa chỉ: ' + esc(cn.dia_chi) + '</p>' +
    '<p class="in">Điện thoại: ' + esc(cn.dt) + '</p>' +
    '<p class="in">Tài khoản: ' + esc(cn.tk) + '</p>' +
    '<p style="margin-top:4pt">Hai bên thống nhất ký kết hợp đồng tư vấn giám sát thi công phần kết cấu bê tông cốt thép với các điều khoản sau:</p>';
  h += dqDieu(1, 'Thông tin công trình') +
    dqG('Công trình: ' + dqP(f.ct)) + dqG('Địa điểm xây dựng: ' + dqP(f.dd)) +
    dqG('Quy mô: ' + dqP(f.tang, '…') + ' tầng, tổng diện tích sàn khoảng ' + dqP(dqArea(docSo(f.dtich)), '…') + ' m²') +
    dqG('Giấy phép xây dựng số: ' + dqP(f.gpxd, '…………… (nếu có)')) +
    dqG('Hồ sơ thiết kế do: ' + dqP(f.tkdv) + '; Nhà thầu thi công: ' + dqP(f.nhathau));
  h += dqDieu(2, 'Phạm vi và phương thức giám sát') + dqMuc('2.1.', 'Phương thức giám sát') +
    dqPara('Bên B chỉ giám sát <b>phần thô – kết cấu bê tông cốt thép</b> của công trình (móng, cột, dầm, sàn), theo các <b>điểm kiểm tra bắt buộc</b> nêu tại khoản 2.2, <b>không thường trực tại công trình 24/24 giờ</b>. Trước mỗi lần đổ bê tông, Bên B trực tiếp có mặt kiểm tra cốt thép, cốp pha, kích thước, cao độ, vật liệu… và chỉ khi đạt yêu cầu theo thiết kế mới cho phép nhà thầu đổ bê tông. Ngoài ra Bên B kiểm tra đột xuất khi cần thiết để bảo đảm kết cấu được thi công đúng hồ sơ thiết kế.') +
    dqMuc('2.2.', 'Các điểm kiểm tra bắt buộc') +
    '<table class="t"><thead><tr><th style="width:7%">TT</th><th style="width:26%">Hạng mục</th><th>Nội dung Bên B kiểm tra trước khi đổ bê tông</th></tr></thead><tbody>' +
    row(1, 'Móng, giằng móng', 'Tim trục, cao độ; hố móng, đất nền / cọc (nếu có); lớp bê tông lót; chủng loại, số lượng, đường kính, khoảng cách cốt thép; cốp pha, lớp bê tông bảo vệ') +
    row(2, 'Cột mỗi tầng', 'Tim cột, kích thước; cốt thép dọc, cốt đai (đường kính, số lượng, khoảng cách, đoạn nối, neo); cốp pha, độ thẳng đứng') +
    row(3, 'Dầm, sàn mỗi tầng<br>(kể cả cầu thang)', 'Cốt thép dầm, sàn (đường kính, số lượng, khoảng cách, thép mũ, đoạn nối, neo); con kê, lớp bê tông bảo vệ; cốp pha, cây chống, cao độ sàn') +
    '</tbody></table>' +
    dqPara('<b>Không thuộc phạm vi giám sát của hợp đồng này:</b> xây tường, điện nước, chống thấm và các công việc hoàn thiện (trát, ốp lát, sơn bả, trần, cửa, lắp thiết bị…).') +
    dqMuc('2.3.', 'Nội dung công việc khác') + [
      'Xem xét hồ sơ thiết kế kết cấu trước khi thi công, phát hiện điểm chưa hợp lý và kiến nghị Bên A xử lý cùng đơn vị thiết kế;',
      'Kiểm tra vật liệu dùng cho kết cấu (thép, xi măng, cát, đá, bê tông thương phẩm…) theo thiết kế và hợp đồng thi công; đề nghị loại bỏ vật liệu không đạt;',
      'Hướng dẫn, nhắc nhở nhà thầu đổ, đầm, bảo dưỡng bê tông và thời gian tháo cốp pha đúng kỹ thuật;',
      'Khi có phát sinh, sai khác so với thiết kế kết cấu thì cùng Bên A đưa ra phương án xử lý phù hợp;',
      'Sau mỗi lần kiểm tra, ghi kết quả vào biên bản / nhật ký giám sát, chụp ảnh và gửi Bên A qua Zalo hoặc tin nhắn;',
      'Nhắc nhở nhà thầu về tiến độ, an toàn lao động tại công trình;',
      'Xác nhận khối lượng phần kết cấu hoàn thành làm cơ sở để Bên A thanh toán cho nhà thầu (khi Bên A yêu cầu).'].map(dqG).join('') +
    dqMuc('2.4.', 'Thông báo kiểm tra') +
    dqPara('Bên A (hoặc nhà thầu theo yêu cầu của Bên A) báo cho Bên B <b>trước ít nhất 24 giờ</b> (điện thoại / Zalo) trước mỗi điểm kiểm tra tại khoản 2.2. Bên B sắp xếp có mặt kiểm tra đúng hẹn. Hạng mục chưa được Bên B kiểm tra đạt yêu cầu thì <b>không được đổ bê tông</b>. Trường hợp nhà thầu tự ý thi công khi chưa được kiểm tra, Bên B ghi nhận vào nhật ký, báo Bên A và không chịu trách nhiệm về chất lượng phần việc đó.');
  h += dqDieu(3, 'Thời gian thực hiện') +
    dqPara('Bắt đầu từ ngày ' + (bd ? bd.s : dqP('', '…/…/…')) + ', dự kiến ' + dqP(f.gs_thang, '…') + ' tháng theo tiến độ thi công thực tế. Hợp đồng kết thúc khi hoàn thành đổ bê tông kết cấu mái (xong phần thô), hoặc khi một bên chấm dứt hợp đồng theo Điều 8.');
  h += dqDieu(4, 'Giá trị hợp đồng và thanh toán') + dqMuc('4.1.', 'Phí giám sát') +
    dqPara('<b>' + (phi ? moneyPlain(phi) : dqP('', '…')) + ' đồng/tháng</b> (Bằng chữ: ' + (phi ? dqDocSo(phi) + ' đồng một tháng' : dqP('', '…')) + '). Mức phí đã bao gồm toàn bộ công việc nêu tại Điều 2 và chi phí đi lại của Bên B; không bao gồm chi phí thí nghiệm vật liệu (nén mẫu bê tông, kéo thép…) nếu Bên A yêu cầu — chi phí này Bên A trả trực tiếp cho đơn vị thí nghiệm.') +
    dqMuc('4.2.', 'Thời hạn thanh toán') +
    dqPara('Bên A thanh toán phí giám sát của tháng nào <b>từ ngày 01 đến ngày 05 của tháng đó</b>. Tháng đầu tiên thanh toán trong vòng 05 ngày kể từ ngày bắt đầu giám sát.') +
    dqMuc('4.3.', 'Tạm dừng thi công do bất khả kháng') +
    dqPara('Trường hợp công trình phải tạm dừng thi công vì lý do bất khả kháng (thiên tai, bão lũ, dịch bệnh, quyết định của cơ quan nhà nước…), phí giám sát của tháng đó được trừ tương ứng với số ngày tạm dừng, hoặc theo thỏa thuận của hai bên.') +
    dqMuc('4.4.', 'Hình thức thanh toán') + dqPara('Chuyển khoản vào tài khoản của Bên B nêu trên hoặc tiền mặt.');
  h += dqDieu(5, 'Quyền và nghĩa vụ của Bên A') + [
    'Cung cấp cho Bên B hồ sơ thiết kế, giấy phép xây dựng, hợp đồng thi công và tiến độ thi công;',
    'Báo (hoặc yêu cầu nhà thầu báo) cho Bên B trước ít nhất 24 giờ trước mỗi điểm kiểm tra;',
    'Không cho nhà thầu đổ bê tông khi Bên B chưa kiểm tra cốt thép, cốp pha đạt yêu cầu;',
    'Yêu cầu nhà thầu thực hiện các ý kiến, yêu cầu sửa chữa của Bên B;',
    'Thông báo kịp thời cho Bên B mọi thay đổi thiết kế, thay đổi nhà thầu hoặc tiến độ;',
    'Thanh toán phí giám sát đầy đủ, đúng hạn theo Điều 4;',
    'Được yêu cầu Bên B báo cáo tình hình chất lượng phần kết cấu bất cứ lúc nào.'].map(dqG).join('');
  h += dqDieu(6, 'Quyền và nghĩa vụ của Bên B') + '<p class="b muc">6.1. Quyền của Bên B:</p>' + [
    'Yêu cầu nhà thầu sửa chữa phần việc sai thiết kế, sai kỹ thuật; đề nghị tạm dừng hạng mục không bảo đảm chất lượng, an toàn và báo ngay cho Bên A;',
    'Từ chối xác nhận nghiệm thu khi hạng mục không đạt yêu cầu;',
    'Được thanh toán phí giám sát đầy đủ, đúng hạn.'].map(dqG).join('') +
    '<p class="b muc">6.2. Nghĩa vụ của Bên B:</p>' + [
    'Có mặt kiểm tra đúng hẹn tại các điểm kiểm tra bắt buộc (khoản 2.2) khi được báo trước theo khoản 2.4;',
    'Giám sát trung thực, khách quan, bảo vệ quyền lợi của Bên A; không thông đồng với nhà thầu;',
    'Chịu trách nhiệm trước Bên A và pháp luật về kết quả các hạng mục do mình kiểm tra, xác nhận;',
    'Lập biên bản / nhật ký, ảnh kiểm tra và gửi Bên A sau mỗi lần kiểm tra;',
    'Bảo mật hồ sơ, thông tin của công trình và của Bên A.'].map(dqG).join('') +
    '<p class="b muc">6.3. Bên B không chịu trách nhiệm đối với:</p>' + [
    'Các công việc ngoài phạm vi giám sát: xây tường, điện nước, chống thấm, hoàn thiện;',
    'Hạng mục nhà thầu tự ý đổ bê tông khi chưa báo kiểm tra theo khoản 2.4;',
    'An toàn lao động, trật tự tại công trình — thuộc trách nhiệm của nhà thầu thi công;',
    'Vật tư Bên A tự mua, tự đưa vào sử dụng khi chưa qua Bên B kiểm tra;',
    'Sai sót của hồ sơ thiết kế do đơn vị khác lập (Bên B có trách nhiệm phát hiện và kiến nghị trong phạm vi chuyên môn).'].map(dqG).join('');
  h += dqDieu(7, 'Vi phạm hợp đồng') +
    dqG('Bên A chậm thanh toán quá 05 ngày so với thời hạn tại khoản 4.2: Bên B được tạm dừng giám sát sau khi thông báo cho Bên A và không chịu trách nhiệm về phần thi công trong thời gian tạm dừng;') +
    dqG('Tổng mức phạt vi phạm không vượt quá 12% giá trị phần hợp đồng bị vi phạm theo quy định của Luật Xây dựng. Bên vi phạm gây thiệt hại phải bồi thường theo quy định của pháp luật.');
  h += dqDieu(8, 'Tạm dừng, chấm dứt hợp đồng') +
    dqG('Mỗi bên có quyền chấm dứt hợp đồng nhưng phải thông báo bằng văn bản hoặc tin nhắn cho bên kia trước ít nhất 07 ngày;') +
    dqG('Khi chấm dứt, Bên A thanh toán phí giám sát đến thời điểm chấm dứt; Bên B bàn giao biên bản, nhật ký, hình ảnh kiểm tra cho Bên A.');
  h += dqDieu(9, 'Giải quyết tranh chấp') +
    dqPara('Các bên ưu tiên thương lượng, hòa giải. Trường hợp không thương lượng được, tranh chấp được giải quyết tại Tòa án nhân dân có thẩm quyền theo quy định của pháp luật.');
  h += dqDieu(10, 'Điều khoản chung') +
    dqPara('Hai bên cam kết thực hiện đúng các điều khoản của hợp đồng. Mọi sửa đổi, bổ sung phải được hai bên thống nhất bằng phụ lục hợp đồng. Hợp đồng có hiệu lực kể từ ngày ký, được lập thành 02 bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.') +
    dqChuKy('ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B', dqP(dqTenHoa(f.ten)), esc(cn.ten), false, false);
  return h;
}

function dqBuild(){
  var cfg = dqCfg(), f = dqForm(), c = dqCalc(f, cfg);
  var html = DQ.tab === 'tk' ? dqHdThietKe(f, cfg, c) : DQ.tab === 'gs' ? dqHdGiamSat(f, cfg) : dqBaoGia(f, cfg, c);
  return { html: html, f: f, c: c, cfg: cfg };
}

function dqRender(){
  if (!DQ.ready) return;
  var b = dqBuild();
  document.getElementById('dqDoc').innerHTML = b.html;
  var tot = document.getElementById('dqTotal');
  if (DQ.tab === 'gs') {
    var phi = dqTien(b.f.gs_phi);
    tot.innerHTML = phi ? 'Phí giám sát: <b>' + moneyPlain(phi) + ' đ/tháng</b>' : '';
  } else {
    tot.innerHTML = b.c.tong ? 'Tổng: <b>' + moneyPlain(b.c.tong) + ' đ</b> <span class="muted">· ' + esc(dqDocSo(b.c.tong)) + ' đồng</span>' : '';
  }
  dqStatus();
  dqFit();
}

/** Trang A4 rộng 794px — màn hình hẹp thì thu nhỏ cho vừa. */
function dqFit(){
  var wrap = document.getElementById('dqPaperWrap'), doc = document.getElementById('dqPaper');
  if (!wrap || !doc || !wrap.clientWidth) return;
  var k = Math.min(1, (wrap.clientWidth - 8) / 794);
  doc.style.zoom = k < 1 ? k.toFixed(3) : '';
}

/* ------------------------------------------------------------ xuất */
var DQ_NAMES = { bg: 'Bao_gia', tk: 'Hop_dong_thiet_ke', gs: 'Hop_dong_giam_sat' };
function dqFileName(f){
  var who = String(f.ten || f.ct || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return DQ_NAMES[DQ.tab] + (who ? '_' + who : '');
}

function dqPrint(){
  var b = dqBuild();
  var box = document.getElementById('dqPrintArea');
  box.innerHTML = '<div class="vb">' + b.html + '</div>';
  var old = document.title;
  document.title = dqFileName(b.f);   // tên file gợi ý khi "Lưu thành PDF"
  document.body.classList.add('dq-printing');
  var done = function(){
    document.body.classList.remove('dq-printing');
    document.title = old;
    box.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(function(){ window.print(); setTimeout(function(){ if (document.body.classList.contains('dq-printing')) done(); }, 1500); }, 50);
}

/** Word không hiểu CSS lồng nhau (.vb p…) -> dựng văn bản ẩn, đọc định dạng đã tính rồi ghi thẳng vào từng thẻ. */
function dqInline(html, lh){
  var host = document.createElement('div');
  host.className = 'vb';
  host.style.cssText = 'position:absolute;left:-99999px;top:0;width:640px';
  host.innerHTML = html.replace(/<h4 class="dieu">/g, '<p class="dieu">').replace(/<\/h4>/g, '</p>')
    .replace(/<div style="height:(\d+)pt"><\/div>/g, function(m, h){   // chỗ ký: Word bỏ div rỗng -> dòng trống
      return new Array(Math.max(2, Math.round(h / 18)) + 1).join('<p>&nbsp;</p>');
    });
  document.body.appendChild(host);
  var pt = function(px){ return (Math.round(parseFloat(px) * 0.75 * 10) / 10) + 'pt'; };
  var isClr = function(c){ return c && c !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(c); };
  var hex = function(c){   // Word không đọc rgb(...) -> #RRGGBB
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || '');
    return m ? '#' + [m[1], m[2], m[3]].map(function(x){ return ('0' + (+x).toString(16)).slice(-2); }).join('').toUpperCase() : c;
  };
  var jobs = [];   // đọc hết định dạng trước, gắn sau (xoá class sớm thì ô bảng con mất kiểu)
  host.querySelectorAll('*').forEach(function(el){
    var cs = getComputedStyle(el), tag = el.tagName, st = [];
    var keepW = /width:\s*[\d.]+%/.exec(el.getAttribute('style') || '');
    var keepH = /height:\s*[\d.]+pt/.exec(el.getAttribute('style') || '');
    if (tag !== 'BR' && tag !== 'TABLE' && tag !== 'TBODY' && tag !== 'THEAD' && tag !== 'TR') {
      st.push("font-family:'Times New Roman',serif", 'font-size:' + pt(cs.fontSize),
        'font-weight:' + (parseInt(cs.fontWeight, 10) >= 600 ? 'bold' : 'normal'), 'font-style:' + cs.fontStyle);
      if (cs.color && cs.color !== 'rgb(0, 0, 0)') st.push('color:' + hex(cs.color));
    }
    if (tag === 'P' || tag === 'DIV' || tag === 'TD' || tag === 'TH') {
      st.push('text-align:' + (cs.textAlign === 'start' ? 'left' : cs.textAlign));
      if (tag === 'P') {
        st.push('margin:' + pt(cs.marginTop) + ' ' + pt(cs.marginRight) + ' ' + pt(cs.marginBottom) + ' ' + pt(cs.marginLeft),
          'text-indent:' + pt(cs.textIndent), 'line-height:' + (lh || '120%'));
      }
      if (tag === 'TD' || tag === 'TH') {
        st.push('padding:' + pt(cs.paddingTop) + ' ' + pt(cs.paddingRight) + ' ' + pt(cs.paddingBottom) + ' ' + pt(cs.paddingLeft),
          'vertical-align:' + cs.verticalAlign);
        ['Top','Right','Bottom','Left'].forEach(function(s){
          var w = parseFloat(cs['border' + s + 'Width']);
          st.push('border-' + s.toLowerCase() + ':' + (w ? 'solid ' + hex(cs['border' + s + 'Color']) + ' .75pt' : 'none'));
        });
      }
      if (tag === 'DIV' && parseFloat(cs.borderBottomWidth)) st.push('border-bottom:solid ' + hex(cs.borderBottomColor) + ' 1.5pt', 'padding-bottom:4pt');
      if (isClr(cs.backgroundColor) && !el.classList.contains('ph')) st.push('background:' + hex(cs.backgroundColor));
    }
    if (tag === 'TABLE') st.push('border-collapse:collapse', 'width:100%');
    if (keepW) st.push(keepW[0]);
    if (keepH) st.push(keepH[0]);
    jobs.push([el, st.join(';')]);
  });
  jobs.forEach(function(j){
    var el = j[0];
    el.setAttribute('style', j[1]);
    el.removeAttribute('class');
    if (el.tagName === 'TABLE') { el.setAttribute('width', '100%'); el.setAttribute('cellspacing', '0'); el.setAttribute('cellpadding', '0'); }
  });
  var out = host.innerHTML;
  host.remove();
  return out;
}

/** File .doc (Word mở được, sửa tiếp được): A4, lề 2–1,8–2–2,5 cm, Times New Roman 13. */
function dqWord(){
  var b = dqBuild();
  var bg = DQ.tab === 'bg';   // báo giá: lề hẹp hơn để gọn 1 trang
  var body = dqInline(b.html, bg ? '112%' : '120%');
  var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" ' +
    'xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>' + esc(dqFileName(b.f)) + '</title>' +
    '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->' +
    '<style>@page WordSection1{size:21.0cm 29.7cm;margin:' + (bg ? '1.2cm 1.5cm 1.0cm 2.0cm' : '2.0cm 1.8cm 2.0cm 2.5cm') + ';mso-header-margin:1.0cm;mso-footer-margin:1.0cm;mso-paper-source:0}' +
    'div.WordSection1{page:WordSection1}' +
    "p.MsoNormal,li.MsoNormal,div.MsoNormal,p,td,th{font-family:'Times New Roman',serif;font-size:13.0pt}" +
    "body{font-family:'Times New Roman',serif;font-size:13.0pt}</style></head><body lang=\"VI\">" +
    '<div class="WordSection1">' + body +
    '<p style="font-size:1pt;line-height:1pt;margin:0">&nbsp;</p></div></body></html>';   // Word luôn thêm 1 đoạn sau bảng cuối -> cho thật nhỏ để khỏi sang trang trắng
  var blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = dqFileName(b.f) + '.doc';
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/** Tin nhắn ngắn gửi Zalo (báo giá). */
function dqZalo(){
  var b = dqBuild(), f = b.f, c = b.c, cfg = b.cfg;
  var L = [];
  if (DQ.tab === 'gs') {
    var phi = dqTien(f.gs_phi);
    L.push('BÁO GIÁ GIÁM SÁT PHẦN THÔ (BTCT)');
    if (f.ten) L.push('Kính gửi: ' + f.ten);
    if (f.ct) L.push('Công trình: ' + f.ct + (f.dd ? ' – ' + f.dd : ''));
    L.push('• Giám sát móng, cột, dầm sàn: kiểm tra cốt thép, cốp pha trước mỗi lần đổ bê tông (không thường trực 24/24).');
    L.push('• Phí: ' + moneyPlain(phi) + ' đ/tháng, thanh toán ngày 01–05 hằng tháng.');
  } else {
    L.push('BÁO GIÁ THIẾT KẾ – ' + cfg.cty.viet_tat);
    if (f.ten) L.push('Kính gửi: ' + f.ten);
    if (f.ct) L.push('Công trình: ' + f.ct + (f.dd ? ' – ' + f.dd : ''));
    c.rows.forEach(function(r){
      if (r.note) L.push('• ' + r.ten + ': ' + r.note.toLowerCase());
      else if (r.kl && r.dg) L.push('• ' + r.ten + ': ' + dqArea(r.kl) + ' m² × ' + moneyPlain(r.dg) + ' = ' + moneyPlain(r.tt) + ' đ');
      else if (r.tt) L.push('• ' + r.ten + ': ' + moneyPlain(r.tt) + ' đ');
    });
    if (c.giam) L.push('• Giảm giá ' + c.pct + '%: -' + moneyPlain(c.giam) + ' đ');
    L.push('TỔNG: ' + moneyPlain(c.tong) + ' đ (' + dqDocSo(c.tong) + ' đồng)');
    L.push('Giá chưa VAT; diện tích tạm tính, thanh toán theo diện tích thực tế trên hồ sơ. Tạm ứng ' +
      (f.tamung || cfg.tam_ung) + '% khi ký hợp đồng.');
  }
  L.push(cfg.cty.dai_dien.replace(/\b(\S)(\S*)/g, function(m, a, r){ return a + r.toLowerCase(); }) + ' – ' + cfg.cn.dt);
  var text = L.join('\n');
  var ok = function(){ toast('Đã chép tin nhắn — dán vào Zalo.', 'ok'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function(){ dqShowText(text); });
  else dqShowText(text);
}
function dqShowText(t){
  openDlg({ title: 'Tin nhắn', body: '<textarea style="width:100%;height:260px" readonly>' + esc(t) + '</textarea>',
    buttons: [{ label: 'Đóng', act: closeDlg }] });
}

/* ------------------------------------------------------------ cài đặt bảng giá */
function dqCfgDlg(){
  var c = dqCfg();
  var inp = function(id, v, ph, cls){ return '<input type="text" id="' + id + '" value="' + esc(v === undefined ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (cls ? ' class="' + cls + '"' : '') + '>'; };
  var goiRows = c.goi.map(function(g, i){ return dqGoiRow(g, i); }).join('');
  var body =
    '<div class="dqcfg">' +
    '<h4>Các gói thiết kế</h4><p class="hint" style="margin-top:0">Hồ sơ của gói: mỗi dòng một mục (hiện ở báo giá và Điều 1 hợp đồng).</p>' +
    '<div id="dqGoiList">' + goiRows + '</div>' +
    '<button class="btn sm" type="button" onclick="dqGoiAdd()">+ Thêm gói</button>' +
    '<div class="grid2" style="margin-top:12px">' +
    '<label class="fld"><span>Đơn giá lập dự toán (đ/m²)</span>' + inp('cf_dutoan', moneyPlain(c.dutoan_gia)) + '</label>' +
    '<label class="fld"><span>Tạm ứng khi ký HĐ thiết kế (%)</span>' + inp('cf_tamung', c.tam_ung) + '</label>' +
    '<label class="fld"><span>Phí giám sát mặc định (đ/tháng)</span>' + inp('cf_gsphi', moneyPlain(c.gs_phi)) + '</label>' +
    '<label class="fld"><span>Hiệu lực báo giá (ngày)</span>' + inp('cf_hl', c.hieu_luc) + '</label>' +
    '<label class="fld"><span>Ngày làm phương án mặt bằng</span>' + inp('cf_mb', c.tg_mb) + '</label>' +
    '<label class="fld"><span>Ngày làm phối cảnh 3D</span>' + inp('cf_3d', c.tg_3d) + '</label>' +
    '<label class="fld"><span>Ngày làm hồ sơ thi công</span>' + inp('cf_tc', c.tg_tc) + '</label>' +
    '<label class="fld"><span>Nơi lập (Đà Nẵng, ngày…)</span>' + inp('cf_noi', c.noi) + '</label>' +
    '</div>' +
    '<h4>Công ty (báo giá, HĐ thiết kế)</h4><div class="grid2">' +
    '<label class="fld" style="grid-column:1/-1"><span>Tên công ty</span>' + inp('cf_ten', c.cty.ten) + '</label>' +
    '<label class="fld"><span>Tên viết tắt (số BG-…)</span>' + inp('cf_vt', c.cty.viet_tat) + '</label>' +
    '<label class="fld"><span>Mã số thuế</span>' + inp('cf_mst', c.cty.mst) + '</label>' +
    '<label class="fld"><span>Người đại diện</span>' + inp('cf_dd', c.cty.dai_dien) + '</label>' +
    '<label class="fld"><span>Chức vụ</span>' + inp('cf_cv', c.cty.chuc_vu) + '</label>' +
    '<label class="fld"><span>Học vị (ký báo giá)</span>' + inp('cf_hv', c.cty.hoc_vi) + '</label>' +
    '<label class="fld"><span>Email</span>' + inp('cf_em', c.cty.email) + '</label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Địa chỉ</span>' + inp('cf_dc', c.cty.dia_chi) + '</label>' +
    '<label class="fld"><span>Điện thoại</span>' + inp('cf_dt', c.cty.dt) + '</label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Tài khoản cá nhân (mặc định)</span>' + inp('cf_tk', c.cty.tk) + '</label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Tài khoản công ty (khi tích “Dùng tài khoản công ty”)</span>' + inp('cf_tkcty', c.cty.tk_cty) + '</label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Giấy đăng ký kinh doanh</span>' + inp('cf_gp', c.cty.gpkd) + '</label>' +
    '</div>' +
    '<h4>Cá nhân (HĐ giám sát – Bên B)</h4><div class="grid2">' +
    '<label class="fld"><span>Họ tên</span>' + inp('cn_ten', c.cn.ten) + '</label>' +
    '<label class="fld"><span>Điện thoại</span>' + inp('cn_dt', c.cn.dt) + '</label>' +
    '<label class="fld"><span>CCCD số</span>' + inp('cn_cccd', c.cn.cccd) + '</label>' +
    '<label class="fld"><span>Cấp ngày</span>' + inp('cn_ngay', c.cn.cccd_ngay) + '</label>' +
    '<label class="fld"><span>Nơi cấp</span>' + inp('cn_noi', c.cn.cccd_noi) + '</label>' +
    '<label class="fld"><span>Chứng chỉ hành nghề GS (nếu có)</span>' + inp('cn_cchn', c.cn.cchn) + '</label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Địa chỉ</span>' + inp('cn_dc', c.cn.dia_chi) + '</label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Tài khoản</span>' + inp('cn_tk', c.cn.tk) + '</label>' +
    '</div></div>';
  openDlg({ title: '<i class="ico i-gear"></i>Bảng giá gói & thông tin', wide: true, body: body, buttons: [
    { label: 'Khôi phục mặc định', cls: 'ghost', act: function(){
      confirmDlg('Khôi phục mặc định?', 'Đưa bảng giá và thông tin về như ban đầu.', function(){ dqCfgSave(JSON.parse(JSON.stringify(DQ_DEFAULT))); }, 'danger', true);
    } },
    { label: 'Hủy', act: closeDlg },
    { label: 'Lưu', cls: 'primary', act: function(){ dqCfgSave(dqCfgRead()); } },
  ] });
}

function dqGoiRow(g, i){
  return '<div class="dqgoi">' +
    '<div class="grid3"><label class="fld"><span>Tên ngắn</span><input type="text" class="g_ma" value="' + esc(g.ma) + '"></label>' +
    '<label class="fld"><span>Đơn giá (đ/m²)</span><input type="text" inputmode="numeric" class="g_gia" value="' + esc(moneyPlain(g.gia)) + '"></label>' +
    '<div style="align-self:end;text-align:right"><button type="button" class="btn sm danger" onclick="this.closest(\'.dqgoi\').remove()">Xóa gói</button></div></div>' +
    '<label class="fld"><span>Tên đầy đủ (trên báo giá / hợp đồng)</span><input type="text" class="g_ten" value="' + esc(g.ten) + '"></label>' +
    '<label class="fld"><span>Hồ sơ của gói (mỗi dòng một mục)</span><textarea class="g_hs" rows="4">' + esc((g.hoso || []).join('\n')) + '</textarea></label>' +
    '</div>';
}
function dqGoiAdd(){
  var box = document.getElementById('dqGoiList');
  var n = box.querySelectorAll('.dqgoi').length + 1;
  box.insertAdjacentHTML('beforeend', dqGoiRow({ ma: 'Gói ' + n, ten: 'Gói ' + n + ' – ', gia: 0, hoso: [] }, n - 1));
}

function dqCfgRead(){
  var v = function(id){ var el = document.getElementById(id); return el ? el.value.trim() : ''; };
  var goi = [];
  document.querySelectorAll('#dqGoiList .dqgoi').forEach(function(el){
    var ma = el.querySelector('.g_ma').value.trim();
    if (!ma) return;
    goi.push({ ma: ma, ten: el.querySelector('.g_ten').value.trim() || ma, gia: dqTien(el.querySelector('.g_gia').value),
      hoso: el.querySelector('.g_hs').value.split('\n').map(function(s){ return s.trim(); }).filter(String) });
  });
  if (!goi.length) throw new Error('Cần ít nhất một gói.');
  return {
    noi: v('cf_noi') || 'Đà Nẵng', goi: goi, dutoan_gia: dqTien(v('cf_dutoan')), tam_ung: docSo(v('cf_tamung')),
    gs_phi: dqTien(v('cf_gsphi')), hieu_luc: docSo(v('cf_hl')), tg_mb: docSo(v('cf_mb')), tg_3d: docSo(v('cf_3d')), tg_tc: docSo(v('cf_tc')),
    cty: { ten: v('cf_ten'), viet_tat: v('cf_vt'), mst: v('cf_mst'), dai_dien: v('cf_dd'), chuc_vu: v('cf_cv'), hoc_vi: v('cf_hv'),
      email: v('cf_em'), dia_chi: v('cf_dc'), dt: v('cf_dt'), tk: v('cf_tk'), tk_cty: v('cf_tkcty'), gpkd: v('cf_gp') },
    cn: { ten: v('cn_ten'), dt: v('cn_dt'), cccd: v('cn_cccd'), cccd_ngay: v('cn_ngay'), cccd_noi: v('cn_noi'), cchn: v('cn_cchn'),
      dia_chi: v('cn_dc'), tk: v('cn_tk') },
  };
}

function dqCfgSave(cfg){
  var s;
  try { s = JSON.stringify(cfg); } catch (e) { return fail(e); }
  try { localStorage.setItem('pva_doc_cfg', s); } catch (e) {}
  call('apiSaveSettings', [{ doc_cfg: s }]).then(function(){
    DB.settings = DB.settings || {};
    DB.settings.doc_cfg = s;
    closeDlg(); closeDlg();
    renderDocs();
    toast('Đã lưu bảng giá & thông tin.', 'ok');
  }).catch(fail);
}


/* ------------------------------------------------------------ lưu / mở văn bản đã lập */
var DQ_KIND = { bg: 'Báo giá', tk: 'HĐ thiết kế', gs: 'HĐ giám sát' };
var DQ_KIND_CHIP = { bg: 'amber', tk: 'green', gs: 'gs' };

/** Số tự đánh tiếp theo của loại `kind` trong năm của ngày lập (giống máy chủ). */
function dqNextSo(kind, ngay){
  var y = String(ngay || TODAY).slice(0, 4), max = 0;
  (DB.docs || []).forEach(function(d){
    if (d.kind !== kind || String(d.ngay || '').slice(0, 4) !== y) return;
    if (DQ.cur && String(d.id) === String(DQ.cur.id)) return;
    var n = parseInt(d.so, 10);
    if (n > max) max = n;
  });
  return ('0' + (max + 1)).slice(-Math.max(2, String(max + 1).length));
}

function dqStatus(){
  var el = document.getElementById('dqState'), so = document.getElementById('dq_so');
  var f = { ngay: (document.getElementById('dq_ngay') || {}).value };
  if (so) so.placeholder = 'Để trống = tự đánh ' + dqNextSo(DQ.tab, f.ngay);
  if (!el) return;
  var d = DQ.cur && (DB.docs || []).filter(function(x){ return String(x.id) === String(DQ.cur.id); })[0];
  if (d) {
    el.className = 'dqstate ' + (DQ.dirty ? 'chua' : 'ok');
    el.innerHTML = '<i class="ico i-note"></i>' + DQ_KIND[d.kind] + ' số <b>' + esc(d.so) + '/' + String(d.ngay || '').slice(0, 4) + '</b> · '
      + (DQ.dirty ? 'có thay đổi chưa lưu' : 'đã lưu ' + esc(String(d.updated_at || '').slice(11)) + ' ' + vn(String(d.updated_at || '').slice(0, 10)));
  } else {
    el.className = 'dqstate chua';
    el.innerHTML = '<i class="ico i-note"></i>' + DQ_KIND[DQ.tab] + ' mới · chưa lưu';
  }
}

/** Lưu lên máy chủ. Trả về Promise. silent = tự lưu khi in / tải Word / chép tin nhắn. */
function dqSave(silent){
  var b = dqBuild(), f = b.f;
  if (!f.ten && !f.ct) {
    if (!silent) toast('Hãy nhập tên chủ nhà hoặc tên công trình trước khi lưu.', 'err');
    return Promise.resolve(null);
  }
  var kind = DQ.tab;
  var rec = {
    id: DQ.cur && DQ.cur.kind === kind ? DQ.cur.id : '',
    kind: kind, so: f.so, ngay: f.ngay || TODAY, khach: f.ten, ct: f.ct,
    tong: kind === 'gs' ? dqTien(f.gs_phi) : b.c.tong,
    data: JSON.stringify(f),
  };
  return call('apiSaveDoc', [rec]).then(function(r){
    document.getElementById('dq_so').value = r.so;
    DQ.cur = { id: r.id, kind: kind };
    DQ.dirty = false;
    var row = { id: r.id, kind: kind, so: r.so, ngay: rec.ngay, khach: rec.khach, ct: rec.ct, tong: rec.tong,
                updated_by: ME && ME.name, updated_at: r.updated_at };
    DB.docs = (DB.docs || []).filter(function(x){ return String(x.id) !== String(r.id); });
    DB.docs.unshift(row);
    dqSaveDraft();
    dqRender();
    toast((silent ? 'Đã tự lưu ' : 'Đã lưu ') + DQ_KIND[kind].toLowerCase() + ' số ' + r.so + '/' + rec.ngay.slice(0, 4) + '.', 'ok');
    return r;
  }).catch(function(e){ fail(e); return null; });
}

/** Trước khi in / tải: chưa có số -> lưu trước để văn bản in ra có số; có số rồi -> xuất ngay, lưu nền. */
function dqAutoSave(then){
  var f = dqForm();
  var need = DQ.dirty || !DQ.cur || DQ.cur.kind !== DQ.tab;
  if (!need || (!f.ten && !f.ct)) return then();
  if (!f.so) return dqSave(true).then(function(){ then(); });
  then();
  dqSave(true);
}

function dqNew(){ dqClear(); }

function dqList(){
  openDlg({
    wide: true,
    title: '<i class="ico i-folder"></i>Báo giá & hợp đồng đã lập',
    body: '<div class="toolbar" style="margin:0 0 10px">'
        + '<input type="text" class="grow" id="dql_q" placeholder="Tìm chủ nhà, công trình, số…" oninput="dqListRender()">'
        + '<select id="dql_k" style="width:auto" onchange="dqListRender()"><option value="">Tất cả</option>'
        + '<option value="bg">Báo giá</option><option value="tk">HĐ thiết kế</option><option value="gs">HĐ giám sát</option></select></div>'
        + '<div class="tablewrap"><table class="dqlist"><thead><tr><th>Loại · Số</th><th class="mid h-m">Ngày lập</th><th>Chủ nhà / Công trình</th>'
        + '<th class="num h-m">Tổng</th><th class="mid h-m">Cập nhật</th><th></th></tr></thead><tbody id="dql_body"></tbody></table></div>',
    buttons: [{ label: 'Đóng', act: closeDlg }],
  });
  dqListRender();
  setTimeout(function(){ var q = document.getElementById('dql_q'); if (q && window.innerWidth > 700) q.focus(); }, 60);
}

function dqListRender(){
  var body = document.getElementById('dql_body');
  if (!body) return;
  var q = (document.getElementById('dql_q').value || '').trim().toLowerCase();
  var k = document.getElementById('dql_k').value;
  var rows = (DB.docs || []).filter(function(d){
    if (k && d.kind !== k) return false;
    return !q || (d.so + ' ' + d.khach + ' ' + d.ct).toLowerCase().indexOf(q) >= 0;
  });
  body.innerHTML = rows.length ? rows.map(function(d){
    var on = DQ.cur && String(DQ.cur.id) === String(d.id);
    return '<tr' + (on ? ' class="sel"' : '') + ' ondblclick="dqOpen(' + d.id + ')">'
      + '<td><span class="chip ' + (DQ_KIND_CHIP[d.kind] || '') + '">' + DQ_KIND[d.kind] + '</span><br><b>Số ' + esc(d.so) + '/' + String(d.ngay || '').slice(0, 4) + '</b><span class="s-m hint"><br>' + vn(d.ngay) + '</span></td>'
      + '<td class="mid h-m">' + vn(d.ngay) + '</td>'
      + '<td><b>' + esc(d.khach || '—') + '</b><br><span class="hint">' + esc(d.ct || '') + '</span>'
      + (num(d.tong) ? '<span class="s-m"><br><b>' + moneyPlain(d.tong) + ' đ' + (d.kind === 'gs' ? '/tháng' : '') + '</b></span>' : '') + '</td>'
      + '<td class="num h-m">' + (num(d.tong) ? moneyPlain(d.tong) + (d.kind === 'gs' ? '<br><span class="hint">đ/tháng</span>' : '') : '—') + '</td>'
      + '<td class="mid h-m" style="font-size:12px">' + esc(d.updated_by || '') + '<br>' + vn(String(d.updated_at || '').slice(0, 10)) + '</td>'
      + '<td class="mid dql-act">'
      + '<button class="btn sm primary" onclick="dqOpen(' + d.id + ')">Mở</button> '
      + '<button class="btn sm" title="Lấy làm mẫu cho văn bản mới (số mới)" onclick="dqOpen(' + d.id + ',true)"><i class="ico i-copy"></i><span class="h-m"> Sao chép</span></button> '
      + '<button class="btn sm ghost" style="color:#C2303B" title="Xoá" onclick="dqDel(' + d.id + ')"><i class="ico i-x"></i></button></td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty">' + ((DB.docs || []).length ? 'Không có văn bản nào khớp.'
      : 'Chưa lưu văn bản nào. Lập xong bấm <i class="ico i-save"></i>Lưu (in / tải Word cũng tự lưu).') + '</td></tr>';
}

/** Mở văn bản đã lưu để sửa. copy = true: lấy làm mẫu, thành văn bản mới (số tự đánh). */
function dqOpen(id, copy){
  call('apiGetDoc', [id]).then(function(d){
    var f = {};
    try { f = JSON.parse(d.data || '{}') || {}; } catch (e) {}
    document.querySelectorAll('#page-docs .dqform input, #page-docs .dqform textarea').forEach(function(el){
      if (el.type === 'checkbox') el.checked = false; else el.value = '';
    });
    dqFillForm(f);
    var pj = document.getElementById('dq_proj');
    if (pj) pj.value = f.proj || '';
    if (copy) {
      document.getElementById('dq_so').value = '';
      document.getElementById('dq_ngay').value = TODAY;
      DQ.cur = null; DQ.dirty = true;
    } else {
      DQ.cur = { id: d.id, kind: d.kind }; DQ.dirty = false;
    }
    DQ.tab = d.kind;
    closeDlg();
    dqSaveDraft();
    dqTab(d.kind);
    toast(copy ? 'Đã chép thành ' + DQ_KIND[d.kind].toLowerCase() + ' mới — sửa thông tin rồi lưu.'
               : 'Đã mở ' + DQ_KIND[d.kind].toLowerCase() + ' số ' + d.so + '.', 'ok');
  }).catch(fail);
}

function dqDel(id){
  var d = (DB.docs || []).filter(function(x){ return String(x.id) === String(id); })[0];
  if (!d) return;
  confirmDlg('Xoá văn bản?', 'Xoá hẳn ' + DQ_KIND[d.kind].toLowerCase() + ' số <b>' + esc(d.so) + '</b> — ' + esc(d.khach || d.ct || '') + '?', function(){
    call('apiDeleteDoc', [id]).then(function(){
      closeDlg();
      DB.docs = (DB.docs || []).filter(function(x){ return String(x.id) !== String(id); });
      if (DQ.cur && String(DQ.cur.id) === String(id)) { DQ.cur = null; DQ.dirty = true; dqSaveDraft(); }
      dqListRender(); dqRender();
      toast('Đã xoá.', 'ok');
    }).catch(fail);
  }, 'danger', true);
}

// In / tải Word / chép tin nhắn: tự lưu văn bản để luôn có bản lưu đúng cái đã gửi khách
(function(){
  var p = dqPrint, w = dqWord, z = dqZalo;
  dqPrint = function(){ dqAutoSave(p); };
  dqWord = function(){ dqAutoSave(w); };
  dqZalo = function(){ z(); dqAutoSave(function(){}); };   // chép ngay (trình duyệt chỉ cho chép liền sau khi bấm)
})();
