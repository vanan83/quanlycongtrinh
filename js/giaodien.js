/* Giao diện trên máy này. Đổi bố cục không dựng lại trang hay biểu mẫu. */
var UI_DESKTOP = window.matchMedia('(min-width:901px)');
var UI_CLOCK = null;
var UI_RANGES = ['Tất cả', 'Tháng này', 'Tháng trước', 'Quý này', 'Quý trước', 'Năm nay', 'Năm trước'];

function uiFull(){ return document.documentElement.classList.contains('ui-full'); }

function uiButtons(){
  var full = uiFull();
  document.querySelector('#uiSwitch .lb').textContent = full ? 'Giao diện tối giản' : 'Giao diện đầy đủ';
  document.querySelectorAll('#uiPanel button').forEach(function(b){
    b.setAttribute('aria-pressed', (b.dataset.ui !== 'min') === full ? 'true' : 'false');
  });
}

function uiSet(mode){
  document.documentElement.classList.toggle('ui-full', mode !== 'min');
  lsSet('ui', mode);
  uiButtons();
  uiLayout();
  renderMonthlyChart();
}

function uiTitles(){
  var gon = uiFull() && UI_DESKTOP.matches && document.documentElement.classList.contains('ui-gon');
  var btn = document.getElementById('uiCollapse');
  btn.querySelector('.lb').textContent = gon ? 'Mở rộng' : 'Thu gọn';
  btn.setAttribute('aria-expanded', gon ? 'false' : 'true');
  document.querySelectorAll('#sidebar .navbtn').forEach(function(b){
    var name = b.querySelector('.lb').textContent;
    if (gon){
      b.title = name;
      b.setAttribute('aria-label', name);
    } else {
      b.removeAttribute('title');
      b.removeAttribute('aria-label');
    }
  });
}

function uiTime(){
  if (!ME){ clearInterval(UI_CLOCK); UI_CLOCK = null; return; }
  var now = vnNow().toISOString();
  document.getElementById('uiClock').textContent = vn(now) + '     ' + now.slice(11, 16);
}

function uiLayout(){
  uiTitles();
  clearInterval(UI_CLOCK);
  UI_CLOCK = null;
  if (ME && uiFull() && UI_DESKTOP.matches && !document.hidden){
    uiTime();
    UI_CLOCK = setInterval(uiTime, 20000);
  }
}

function uiAccount(){
  var ten = String(ME.name || '').trim().split(/\s+/).pop();
  var avatar = document.getElementById('uiAvatar');
  avatar.textContent = ten.charAt(0).toUpperCase();
  avatar.title = [ME.name, ME.title].filter(Boolean).join(' · ');
  uiLayout();
}

function uiSetSummary(text){
  var el = document.getElementById('uiSummary');
  el.className = isAdmin() ? 'admin-only' : 'staff-only';
  el.textContent = text;
  el.title = text;   // Xem đủ cả khi thanh trạng thái hẹp.
}

/** Đếm trên toàn bộ công trình còn thư mục, mỗi mã chỉ tính một lần. */
function uiWork(){
  var seen = Object.create(null), total = 0, done = 0, urgent = 0, hasDue = false;
  DB.projects.forEach(function(p){
    if (p.folder_state === 'missing' || seen[p.id]) return;
    seen[p.id] = true;
    total++;
    if (isDoneStatus(p.status)) done++;
    var d = deliverInfo(p);
    if (d && (d.late || d.soon)){ urgent++; hasDue = true; }
    else if (doneNoArea(p)) urgent++;
  });
  var b = document.getElementById('uiUrgent');
  b.classList.toggle('hidden', !urgent);
  b.querySelector('.lb').textContent = urgent + ' việc cần xử lý gấp ›';
  b.dataset.count = urgent;
  b.onclick = function(){ openWorkFilter(hasDue ? 'late' : 'donenoarea'); };
  if (!isAdmin()){
    uiSetSummary(total + ' công trình · đang làm ' + (total - done) + ' · hoàn thành ' + done);
  }
  uiTitles();   // Các nút loại việc vừa được tạo lại.
  uiLegend('tblWork');
}

function uiDashboard(){
  if (!isAdmin()) return;
  var read = function(id){ return document.getElementById(id).textContent; };
  uiSetSummary('Tổng hợp: ' + read('c_count') + ' công trình · Giá trị '
    + read('c_amount') + ' · Đã tạm ứng ' + read('c_adv') + ' · Còn phải thu ' + read('c_remain'));
  cardLabels('tblProg');
  cardLabels('tblRecent');
}

/** Đếm tháng liên tục qua các năm, lấy ngày cuối tháng như hộp chọn khoảng. */
function uiRange(i){
  if (!i) return null;
  var span = i <= 2 ? 1 : i <= 4 ? 3 : 12;
  var month = Number(TODAY.slice(0, 4)) * 12 + Number(TODAY.slice(5, 7)) - 1;
  var first = month - month % span - (i % 2 ? 0 : span);
  var start = function(m){ return Math.floor(m / 12) + '-' + ('0' + (m % 12 + 1)).slice(-2) + '-01'; };
  return [start(first), lastDayOfMonth(start(first + span - 1))];
}

function uiMarkRange(){
  document.querySelectorAll('#uiRanges button').forEach(function(b, i){
    b.setAttribute('aria-pressed', String(uiRange(i)) === String(RANGE) ? 'true' : 'false');
  });
}

function rowTone(p){
  if (p.folder_state === 'missing') return '';
  var d = deliverInfo(p);
  if (d && d.late) return 'late';
  if ((d && d.soon) || doneNoArea(p)) return 'soon';
  if (isDoneStatus(p.status)) return 'done';
  return viKey(statusOf(p.status)) === 'moi nhan' ? 'new' : 'doing';
}

function uiToneAttr(p){
  var tone = rowTone(p);
  return tone ? ' data-tt="' + tone + '"' : '';
}

function uiLegend(id){
  var labels = { late: 'Trễ hạn', soon: 'Sắp đến hạn hoặc chưa nhập diện tích',
    done: 'Hoàn thành', 'new': 'Mới nhận', doing: 'Đang làm' };
  var counts = {};
  document.querySelectorAll('#' + id + ' tbody tr[data-tt]').forEach(function(tr){
    var k = tr.dataset.tt;
    counts[k] = (counts[k] || 0) + 1;
  });
  var box = document.getElementById(id + 'Legend');
  box.textContent = '';
  Object.keys(labels).forEach(function(k){
    if (!counts[k]) return;
    var item = document.createElement('span');
    item.dataset.tt = k;
    item.textContent = labels[k] + ' (' + counts[k] + ')';
    box.appendChild(item);
  });
}

document.getElementById('uiSwitch').onclick = function(){ uiSet(uiFull() ? 'min' : ''); };
document.querySelectorAll('#uiPanel button').forEach(function(b){
  b.onclick = function(){ uiSet(b.dataset.ui); };
});
document.getElementById('uiCollapse').onclick = function(){
  var gon = document.documentElement.classList.toggle('ui-gon');
  lsSet('uiGon', gon ? '1' : '');
  uiTitles();
  renderMonthlyChart();
};
UI_RANGES.forEach(function(label, i){
  var b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = function(){
    RANGE = uiRange(i);
    updateRangeBtn();
    renderDashboard();
  };
  document.getElementById('uiRanges').appendChild(b);
});
document.documentElement.classList.toggle('ui-gon', lsGet('uiGon') === '1');
uiButtons();
document.addEventListener('visibilitychange', uiLayout);
UI_DESKTOP.addEventListener('change', uiLayout);
