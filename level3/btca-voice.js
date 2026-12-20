(function () {
  "use strict";

  var MODEL_REL = "voice/vosk-model-small-ru-0.22.tar.gz";
  var VOSK_REL = "vendor/vosk/vosk.js";
  var modelPromise = null;
  var modelBlobUrl = "";
  var active = null;

  var ONES = {
    ноль: 0, нуль: 0, один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4,
    пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9
  };
  var TEENS = {
    десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14,
    пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19
  };
  var TENS = {
    двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50,
    шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90
  };
  var HUNDREDS = {
    сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500,
    шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900
  };

  function assetUrl(rel) {
    var base = window.__BTCA_BASE__ || "/btca-10-1/";
    return String(base).replace(/\/?$/, "/") + String(rel || "").replace(/^\//, "");
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (window.Vosk && window.Vosk.createModel) {
        resolve();
        return;
      }
      var existing = document.querySelector('script[data-btca-vosk="1"]');
      if (existing) {
        existing.addEventListener("load", function () { resolve(); });
        existing.addEventListener("error", function () { reject(new Error("vosk load")); });
        return;
      }
      var script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.setAttribute("data-btca-vosk", "1");
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error("vosk load")); };
      document.head.appendChild(script);
    });
  }

  function ensureModel() {
    if (modelPromise) return modelPromise;
    modelPromise = loadScript(assetUrl(VOSK_REL)).then(function () {
      if (!window.Vosk || !window.Vosk.createModel) throw new Error("vosk api");
      return fetch(assetUrl(MODEL_REL), { cache: "force-cache" }).then(function (response) {
        if (!response || !response.ok) throw new Error("model fetch");
        return response.blob();
      });
    }).then(function (blob) {
      if (modelBlobUrl) URL.revokeObjectURL(modelBlobUrl);
      modelBlobUrl = URL.createObjectURL(blob);
      return window.Vosk.createModel(modelBlobUrl);
    }).catch(function (error) {
      modelPromise = null;
      throw error;
    });
    return modelPromise;
  }

  function wordValue(word) {
    if (Object.prototype.hasOwnProperty.call(ONES, word)) return ONES[word];
    if (Object.prototype.hasOwnProperty.call(TEENS, word)) return TEENS[word];
    if (Object.prototype.hasOwnProperty.call(TENS, word)) return TENS[word];
    if (Object.prototype.hasOwnProperty.call(HUNDREDS, word)) return HUNDREDS[word];
    return null;
  }

  function parseRussianNumber(text) {
    var raw = String(text || "").toLowerCase().replace(/ё/g, "е");
    raw = raw.replace(/[^0-9a-zа-я\s-]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
    if (!raw) return "";
    if (/^\d+$/.test(raw)) return raw;
    raw = raw.replace(/^номер\s+/, "");
    if (/^\d+$/.test(raw)) return raw;
    var parts = raw.split(" ").filter(Boolean);
    if (!parts.length) return "";
    var total = 0;
    var current = 0;
    var seen = false;
    for (var i = 0; i < parts.length; i += 1) {
      var word = parts[i];
      if (/^\d+$/.test(word)) {
        current += parseInt(word, 10);
        seen = true;
        continue;
      }
      if (word === "тысяча" || word === "тысячи" || word === "тысяч") {
        if (current === 0) current = 1;
        total += current * 1000;
        current = 0;
        seen = true;
        continue;
      }
      var value = wordValue(word);
      if (value == null) return "";
      current += value;
      seen = true;
    }
    if (!seen) return "";
    return String(total + current);
  }

  function normalizeSearchPhrase(text) {
    var phrase = String(text || "").replace(/\s+/g, " ").trim();
    if (!phrase) return "";
    var asNumber = parseRussianNumber(phrase);
    return asNumber || phrase;
  }

  function resultText(detail) {
    if (!detail) return "";
    if (detail.result && typeof detail.result.text === "string") return detail.result.text;
    if (typeof detail.text === "string") return detail.text;
    if (detail.partial && typeof detail.partial === "string") return detail.partial;
    if (detail.result && typeof detail.result.partial === "string") return detail.result.partial;
    return "";
  }

  function stopTracks(stream) {
    if (!stream) return;
    stream.getTracks().forEach(function (track) {
      try { track.stop(); } catch (e) { /* ignore */ }
    });
  }

  function stopActive(finalize) {
    var session = active;
    if (!session) return Promise.resolve("");
    active = null;
    if (session.silenceTimer) window.clearInterval(session.silenceTimer);
    if (session.maxTimer) window.clearTimeout(session.maxTimer);
    try { session.processor.disconnect(); } catch (e) { /* ignore */ }
    try { session.source.disconnect(); } catch (e) { /* ignore */ }
    try { session.mute.disconnect(); } catch (e) { /* ignore */ }
    stopTracks(session.stream);
    try { session.context.close(); } catch (e) { /* ignore */ }

    if (!finalize) {
      try { session.recognizer.remove(); } catch (e) { /* ignore */ }
      return Promise.resolve("");
    }

    return new Promise(function (resolve) {
      var done = false;
      function finish(text) {
        if (done) return;
        done = true;
        try { session.recognizer.remove(); } catch (e) { /* ignore */ }
        resolve(String(text || session.lastText || "").trim());
      }
      session.recognizer.addEventListener("result", function (event) {
        finish(resultText(event.detail) || session.lastText);
      });
      try {
        session.recognizer.retrieveFinalResult();
      } catch (e) {
        finish(session.lastText);
        return;
      }
      window.setTimeout(function () { finish(session.lastText); }, 1600);
    });
  }

  function startListening(handlers) {
    handlers = handlers || {};
    if (active) return stopActive(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error("mic unavailable"));
    }
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    var context = new AudioCtx();
    var resume = context.state === "suspended" ? context.resume() : Promise.resolve();
    var mic = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      video: false
    });
    return Promise.all([resume, mic, ensureModel()]).then(function (ready) {
      var stream = ready[1];
      var model = ready[2];
      if (!model) throw new Error("model");
      return Promise.resolve().then(function () {
          var recognizer = new model.KaldiRecognizer(context.sampleRate || 48000);
          var session = {
            stream: stream,
            context: context,
            recognizer: recognizer,
            lastText: "",
            heard: false,
            lastVoiceAt: Date.now(),
            silenceTimer: 0,
            maxTimer: 0,
            source: null,
            processor: null,
            mute: null
          };
          function noteText(text) {
            text = String(text || "").trim();
            if (!text) return;
            session.heard = true;
            session.lastVoiceAt = Date.now();
            session.lastText = text;
            if (typeof handlers.onPartial === "function") handlers.onPartial(text);
          }
          recognizer.addEventListener("partialresult", function (event) {
            noteText(resultText(event.detail));
          });
          recognizer.addEventListener("result", function (event) {
            noteText(resultText(event.detail));
          });
          var source = context.createMediaStreamSource(stream);
          var processor = context.createScriptProcessor(4096, 1, 1);
          var mute = context.createGain();
          mute.gain.value = 0;
          processor.onaudioprocess = function (event) {
            if (active !== session) return;
            try {
              recognizer.acceptWaveformFloat(event.inputBuffer.getChannelData(0), context.sampleRate);
            } catch (e) { /* ignore */ }
          };
          source.connect(processor);
          processor.connect(mute);
          mute.connect(context.destination);
          session.source = source;
          session.processor = processor;
          session.mute = mute;
          active = session;
          session.silenceTimer = window.setInterval(function () {
            if (active !== session || !session.heard) return;
            if (Date.now() - session.lastVoiceAt < 1400) return;
            if (typeof handlers.onSilence === "function") handlers.onSilence();
          }, 200);
          session.maxTimer = window.setTimeout(function () {
            if (active !== session) return;
            if (typeof handlers.onSilence === "function") handlers.onSilence();
          }, 10000);
          if (typeof handlers.onStart === "function") handlers.onStart();
          return "";
        }).catch(function (error) {
          stopTracks(stream);
          try { context.close(); } catch (e) { /* ignore */ }
          throw error;
        });
    }).catch(function (error) {
      mic.then(function (stream) { stopTracks(stream); }).catch(function () { /* ignore */ });
      try { context.close(); } catch (e) { /* ignore */ }
      throw error;
    });
  }

  window.BTCA_VOICE = {
    preload: function () {
      return ensureModel().then(function () { return true; }).catch(function () { return false; });
    },
    isListening: function () { return Boolean(active); },
    start: startListening,
    stop: function () { return stopActive(true); },
    cancel: function () { return stopActive(false); },
    normalizeSearchPhrase: normalizeSearchPhrase
  };
})();
