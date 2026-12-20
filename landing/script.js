/* Healstory Landing — 목업 재생 제어
   - IntersectionObserver: 목업이 화면에 보일 때만 재생(.is-playing), 화면 밖이면 일시정지
   - prefers-reduced-motion: reduce 이면 움직이지 않고 CSS가 결과 화면 한 장만 정적으로 보여 준다
*/
(function () {
  var mocks = Array.prototype.slice.call(document.querySelectorAll('.mock[data-animate]'));
  if (!mocks.length) return;

  var reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function isReduced() {
    return !!(reduceQuery && reduceQuery.matches);
  }

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (isReduced()) {
          entry.target.classList.remove('is-playing');
          return;
        }
        if (entry.isIntersecting) {
          entry.target.classList.add('is-playing');
        } else {
          entry.target.classList.remove('is-playing');
        }
      });
    }, { threshold: 0.2 });

    mocks.forEach(function (mock) { observer.observe(mock); });
  } else {
    // 아주 오래된 브라우저: 항상 재생
    mocks.forEach(function (mock) {
      if (!isReduced()) mock.classList.add('is-playing');
    });
  }

  function syncReducedMotion() {
    if (isReduced()) {
      mocks.forEach(function (mock) { mock.classList.remove('is-playing'); });
    }
  }
  if (reduceQuery) {
    if (typeof reduceQuery.addEventListener === 'function') {
      reduceQuery.addEventListener('change', syncReducedMotion);
    } else if (typeof reduceQuery.addListener === 'function') {
      reduceQuery.addListener(syncReducedMotion);
    }
  }
})();
