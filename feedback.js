// User-controlled, light sound and motion feedback for the whole Ledger UI.
(function () {
  var soundControl = document.getElementById('feedbackSound');
  var motionControl = document.getElementById('feedbackMotion');
  if (!soundControl || !motionControl) return;

  function readPreference(key, fallback) {
    try {
      var stored = localStorage.getItem(key);
      return stored === null ? fallback : stored === 'true';
    } catch (_) { return fallback; }
  }
  function storePreference(key, enabled) {
    try { localStorage.setItem(key, String(enabled)); } catch (_) { /* Preference storage is optional. */ }
  }

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  soundControl.checked = readPreference('brandex-feedback-sound', true);
  motionControl.checked = readPreference('brandex-feedback-motion', !reducedMotion);
  document.body.classList.toggle('feedback-motion-off', !motionControl.checked);

  var audioContext = null;
  function playTap() {
    if (!soundControl.checked) return;
    try {
      var AudioContextType = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextType) return;
      if (!audioContext) audioContext = new AudioContextType();
      if (audioContext.state === 'suspended') audioContext.resume();
      var now = audioContext.currentTime;
      var oscillator = audioContext.createOscillator();
      var gain = audioContext.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(420,now);
      oscillator.frequency.exponentialRampToValueAtTime(260,now + 0.036);
      gain.gain.setValueAtTime(0.0001,now);
      gain.gain.exponentialRampToValueAtTime(0.009,now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001,now + 0.040);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(now); oscillator.stop(now + 0.044);
    } catch (_) { /* Sound is optional and can be disabled in Feedback. */ }
  }

  soundControl.addEventListener('change', function () {
    storePreference('brandex-feedback-sound', soundControl.checked);
    if (soundControl.checked) playTap();
  });
  motionControl.addEventListener('change', function () {
    document.body.classList.toggle('feedback-motion-off', !motionControl.checked);
    storePreference('brandex-feedback-motion', motionControl.checked);
  });

  document.addEventListener('click', function (event) {
    var control = event.target.closest('button,.ni,.client-card,.feedback-settings summary');
    if (!control || control.disabled || control.closest('.feedback-settings-panel')) return;
    playTap();
  });

  var themeButtons = Array.prototype.slice.call(document.querySelectorAll('.theme-opt[data-theme-value]'));
  var themeColorMeta = document.getElementById('themeColorMeta');
  function applyTheme(theme, persist) {
    var next = ['brandex','original','darkteal','teal','yellow','purple','maroon','workflow','obsidian'].indexOf(theme) >= 0 ? theme : 'brandex';
    document.documentElement.setAttribute('data-ledger-preset',next);
    if (next !== 'obsidian') {
      document.documentElement.setAttribute('data-ledger-theme', 'office');
    } else {
      document.documentElement.removeAttribute('data-ledger-theme');
    }
    var darkHeader = ['brandex','original','darkteal','workflow','obsidian'].indexOf(next)>=0;
    var lightMark = 'assets/brandex-mark-04-source.png';
    var darkMark = 'assets/brandex-mark-12-source.png';
    var headerMark = document.querySelector('.nb-logo');
    var authMark = document.querySelector('.auth-brand img');
    function selectMark(img,dark){if(!img)return;img.src=dark?darkMark:lightMark;img.classList.toggle('brandex-mark-dark',dark);img.classList.toggle('brandex-mark-light',!dark);}
    selectMark(headerMark,darkHeader);
    if (headerMark) {
      headerMark.classList.toggle('brandex-approved-wordmark', next === 'brandex');
      headerMark.alt = next === 'brandex' ? 'GET LEGAL — Brandex registered wordmark' : 'Brandex';
      if (next === 'brandex') headerMark.src = 'assets/brandex-wordmark-approved-20261226.png';
    }
    selectMark(authMark,next==='obsidian');
    document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]').forEach(function(link){link.href=darkHeader?darkMark:lightMark;});
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', next === 'brandex' ? '#28104B' : next === 'obsidian' || next === 'workflow' || next === 'original' ? '#121418' : '#FFFFFF');
    }
    themeButtons.forEach(function (btn) {
      var active = btn.getAttribute('data-theme-value') === next;
      btn.setAttribute('aria-checked', String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    if (persist) {
      try { localStorage.setItem('brandex-ledger-theme', next); } catch (_) { /* Preference storage is optional. */ }
    }
  }
  if (themeButtons.length) {
    var savedTheme = 'brandex';
    try { var saved=localStorage.getItem('brandex-ledger-theme'); if (['brandex','original','darkteal','teal','yellow','purple','maroon','workflow','obsidian'].indexOf(saved)>=0) savedTheme=saved; } catch (_) { /* ignore */ }
    applyTheme(savedTheme, false);
    themeButtons.forEach(function (btn, index) {
      btn.addEventListener('click', function () {
        applyTheme(btn.getAttribute('data-theme-value'), true);
        if (soundControl.checked) playTap();
      });
      btn.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        var nextIndex = (index + (event.key === 'ArrowRight' ? 1 : themeButtons.length - 1)) % themeButtons.length;
        var nextBtn = themeButtons[nextIndex];
        applyTheme(nextBtn.getAttribute('data-theme-value'), true);
        nextBtn.focus();
      });
    });
  }
})();
