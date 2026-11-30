/* Snap3D PRD · 目录高亮与 Mermaid 初始化 */
(function () {
  if (window.mermaid) {
    window.mermaid.initialize({
      startOnLoad: true,
      securityLevel: 'loose',
      theme: 'base',
      themeVariables: {
        fontFamily: "'Instrument Sans', -apple-system, 'PingFang SC', sans-serif",
        fontSize: '13px',
        primaryColor: '#eef1ff',
        primaryTextColor: '#0b1526',
        primaryBorderColor: '#b9c2f5',
        lineColor: '#7c8aa5',
        secondaryColor: '#e6f9fc',
        tertiaryColor: '#f7f9fd',
        clusterBkg: '#f7f9fd',
        clusterBorder: '#dfe7f1',
        edgeLabelBackground: '#ffffff',
        actorBkg: '#eef1ff',
        actorBorder: '#b9c2f5',
        actorTextColor: '#0b1526',
        signalColor: '#4f46e5',
        signalTextColor: '#0b1526',
        noteBkgColor: '#e6f9fc',
        noteBorderColor: '#a5e7f0'
      }
    });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  var targets = links
    .map(function (link) {
      var el = document.getElementById(link.getAttribute('href').slice(1));
      return el ? { link: link, el: el } : null;
    })
    .filter(Boolean);

  if (!targets.length || !('IntersectionObserver' in window)) return;

  var observer = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        targets.forEach(function (item) {
          item.link.classList.toggle('active', item.el === entry.target);
        });
      });
    },
    { rootMargin: '-10% 0px -70% 0px', threshold: 0 }
  );

  targets.forEach(function (item) {
    observer.observe(item.el);
  });
})();
