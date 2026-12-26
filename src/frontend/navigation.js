// ---------- tab ----------
$('nav').addEventListener('click', function(e){
  var t = e.target.dataset.t; if (!t) return;
  [].forEach.call(document.querySelectorAll('nav button'), function(b){ b.classList.toggle('on', b.dataset.t === t); });
  [].forEach.call(document.querySelectorAll('.tab'), function(s){ s.classList.toggle('on', s.id === 't-' + t); });
});

document.addEventListener('click', function(e){
  var g = e.target.closest('[data-go]'); if (!g) return;
  var nb = document.querySelector('nav button[data-t="' + g.getAttribute('data-go') + '"]'); if (nb) nb.click();
});

