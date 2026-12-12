/* =========================================================================
   Ô ngày hiển thị kiểu Việt Nam (ngày/tháng/năm) ở mọi nơi.
   Ô <input type="date"> của trình duyệt hiện theo ngôn ngữ máy (Chrome tiếng Anh = tháng/ngày/năm).
   Ở đây giữ nguyên ô gốc (giá trị vẫn yyyy-mm-dd, bấm vẫn mở lịch), chỉ ẩn chữ của nó
   và phủ một dòng chữ dd/mm/yyyy lên trên. Tự áp cho cả ô tạo sau (hộp thoại).
   ========================================================================= */
(function(){
  function fmt(v){
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }
  function show(inp){
    var t = inp._dvn;
    if (!t) return;
    var s = fmt(inp.value);
    t.textContent = s || 'dd/mm/yyyy';
    t.classList.toggle('empty', !s);
    t.classList.toggle('off', inp.disabled);
  }
  function wrap(inp){
    if (inp._dvn || !inp.parentNode) return;
    var box = document.createElement('span');
    box.className = 'dvn';
    if (inp.style.width) box.style.width = inp.style.width;
    inp.parentNode.insertBefore(box, inp);
    box.appendChild(inp);
    var t = document.createElement('span');
    t.className = 'dvn-txt';
    box.appendChild(t);
    inp._dvn = t;
    inp.classList.add('dvn-in');
    ['input', 'change', 'blur'].forEach(function(e){ inp.addEventListener(e, function(){ show(inp); }); });
    // Bấm vào ô là mở lịch luôn (chữ gốc đã ẩn, gõ tay khó thấy)
    inp.addEventListener('click', function(){
      try { if (inp.showPicker && !inp.disabled) inp.showPicker(); } catch (e) {}
    });
    show(inp);
  }
  // Gán value bằng code (ví dụ khi mở hộp thoại) cũng cập nhật chữ hiển thị
  var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (d && d.set){
    Object.defineProperty(HTMLInputElement.prototype, 'value', {
      configurable: true, enumerable: d.enumerable,
      get: function(){ return d.get.call(this); },
      set: function(v){ d.set.call(this, v); if (this._dvn) show(this); },
    });
  }
  function scan(root){
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches('input[type="date"]')) wrap(root);
    root.querySelectorAll('input[type="date"]').forEach(wrap);
  }
  function start(){
    scan(document.body);
    new MutationObserver(function(list){
      list.forEach(function(m){
        m.addedNodes.forEach(scan);
        if (m.type === 'attributes' && m.target._dvn) show(m.target);
      });
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'value'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
