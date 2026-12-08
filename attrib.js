// Attribution first-party : garde les UTM + fbclid de la dernière arrivée pub pendant 90 jours,
// pour qu'un lead qui revient sans UTM reste rattaché à l'ad qui l'a amené.
(function () {
  var KEY = 'ml_attrib', TTL = 90 * 24 * 3600 * 1000;
  function fromUrl() {
    var o = {};
    new URLSearchParams(location.search).forEach(function (v, k) {
      var kl = k.toLowerCase();
      if (v && (kl.indexOf('utm_') === 0 || kl === 'fbclid')) o[kl] = v;
    });
    return o;
  }
  function read() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && s.ts && Date.now() - s.ts < TTL) return s.p || {};
    } catch (e) {}
    var m = document.cookie.match(new RegExp('(?:^|; )' + KEY + '=([^;]*)'));
    if (m) { try { return JSON.parse(decodeURIComponent(m[1])); } catch (e) {} }
    return {};
  }
  var url = fromUrl();
  if (Object.keys(url).length) {
    try { localStorage.setItem(KEY, JSON.stringify({ ts: Date.now(), p: url })); } catch (e) {}
    try { document.cookie = KEY + '=' + encodeURIComponent(JSON.stringify(url)) + '; Path=/; Max-Age=7776000; SameSite=Lax; Secure'; } catch (e) {}
  }
  // UTM de l'URL si présents, sinon ceux mémorisés.
  window.getAttrib = function () {
    var u = fromUrl();
    return Object.keys(u).length ? u : read();
  };
})();
