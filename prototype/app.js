/* Bothways prototype: two phones rendered from one shared state object.
 * In a real app the shared state would live on a server and each phone would
 * only receive the fields it is allowed to see. Here, privacy is enforced in
 * the render functions: a phone never prints the other partner's private
 * answers (safety, prep notes, debrief ratings).
 */
(function () {
  'use strict';

  var C = window.CONTENT;
  var STORE_KEY = 'bothways-prototype-v1';
  var TIMEOUT_CHOICES = [20, 30, 60];

  function blankPartner() {
    return {
      name: '',
      role: null,            // 'create' | 'join'
      joinCode: '',
      safety: {},            // id -> 'yes' | 'no' | 'skip'
      safetyResult: null,    // null | 'clear' | 'flag'
      quickExit: false,
      prep: { fact: '', feel: '', need: '', pattern: '', appreciate: '' },
      prepDone: false,
      ready: false,
      debrief: { feel: 0, heard: 0, note: '' },
      debriefDone: false
    };
  }

  function blankSession() {
    return {
      phase: null,           // 'appreciate' | 'floor' | 'pattern' | 'agree' | 'done'
      thanked: { A: false, B: false },
      turnIndex: 0,          // 0 = A speaks, 1 = B speaks
      step: 'speak',         // 'speak' | 'paraphrase' | 'confirm'
      paraphrase: '',
      validation: '',
      tries: 0,
      patternOk: { A: false, B: false },
      agreements: { A: '', B: '' },
      agreed: { A: false, B: false },
      timeout: null          // { by, until, back: {A,B} }
    };
  }

  function blankState() {
    return {
      couple: { code: null, joined: false },
      partners: { A: blankPartner(), B: blankPartner() },
      topic: { text: '', by: null, accepted: false },
      session: blankSession(),
      ui: { A: {}, B: {} }   // per-phone view flags (e.g. which "why" is open)
    };
  }

  var state = load() || blankState();

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  // ---------- helpers ----------
  function other(p) { return p === 'A' ? 'B' : 'A'; }
  function nameOf(p) { return state.partners[p].name || ('Partner ' + p); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function speaker() { return state.session.turnIndex === 0 ? 'A' : 'B'; }
  function fmtTime(ms) {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function fmtCountdown(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }
  function plusDays(n) {
    var d = new Date(); d.setDate(d.getDate() + n);
    return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
  }
  function makeCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }
  function softStartup(p) {
    var pr = state.partners[p].prep;
    var parts = [];
    if (pr.feel) parts.push('I feel ' + pr.feel.trim().replace(/^i feel\s*/i, ''));
    if (pr.fact) parts.push((parts.length ? 'about ' : 'About ') + pr.fact.trim().replace(/^about\s*/i, ''));
    var first = parts.join(' ');
    var need = pr.need ? 'I need ' + pr.need.trim().replace(/^i need\s*/i, '') : '';
    return [first, need].filter(Boolean).map(function (s) { return s.replace(/[.\s]+$/, '') + '.'; }).join(' ');
  }

  // ---------- which screen does a phone show? ----------
  function screenFor(p) {
    var me = state.partners[p];
    var them = state.partners[other(p)];
    var s = state.session;

    if (me.quickExit) return 'decoy';
    if (!me.role) return 'welcome';
    if (me.role === 'join' && !state.couple.joined) return 'join';
    if (me.role === 'create' && !state.ui[p].inviteSeen) return 'invite';
    if (!me.safetyResult) return 'safety';
    if (me.safetyResult === 'flag') return 'support';
    if (them.safetyResult === 'flag') return 'locked';
    if (!state.couple.joined || !them.safetyResult) return 'waitPartner';
    if (!state.topic.text) return 'topic';
    if (!state.topic.accepted) return state.topic.by === p ? 'waitTopic' : 'acceptTopic';
    if (!me.prepDone) return 'prep';
    if (!them.prepDone) return 'waitPrep';
    if (!s.phase) return 'ready';
    if (s.timeout) return 'timeout';
    if (s.phase === 'appreciate') return 'appreciate';
    if (s.phase === 'floor') return 'floor';
    if (s.phase === 'pattern') return 'pattern';
    if (s.phase === 'agree') return 'agree';
    if (!me.debriefDone) return 'debrief';
    return 'summary';
  }

  // ---------- shared UI pieces ----------
  function header(p, title, step) {
    var me = state.partners[p];
    var inSession = state.session.phase && state.session.phase !== 'done' && !state.session.timeout;
    return '<div class="app-head">' +
      '<div class="app-title"><span class="dot"></span>' + esc(title) + '</div>' +
      (step ? '<div class="stepper">' + esc(step) + '</div>' : '') +
      (inSession ? '<button class="pause" data-act="pause">Pause</button>' : '') +
      '</div>' +
      (me.name ? '<div class="whoami">' + esc(me.name) + '\u2019s phone</div>' : '');
  }
  function why(p, key) {
    var open = state.ui[p].why === key;
    return '<div class="why">' +
      '<button class="link" data-act="toggleWhy" data-key="' + key + '">' + (open ? 'Hide' : 'Why this step?') + '</button>' +
      (open ? '<p>' + esc(C.why[key]) + '</p>' : '') + '</div>';
  }
  function field(p, path, label, placeholder, multiline) {
    var val = esc(getPath(path));
    var input = multiline
      ? '<textarea data-bind="' + path + '" placeholder="' + esc(placeholder) + '" rows="3">' + val + '</textarea>'
      : '<input data-bind="' + path + '" placeholder="' + esc(placeholder) + '" value="' + val + '">';
    return '<label class="field"><span>' + esc(label) + '</span>' + input + '</label>';
  }
  function getPath(path) {
    return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, state);
  }
  function setPath(path, value) {
    var keys = path.split('.');
    var last = keys.pop();
    var obj = keys.reduce(function (o, k) { return o[k]; }, state);
    obj[last] = value;
  }
  function btn(act, label, cls, extra) {
    return '<button class="' + (cls || 'primary') + '" data-act="' + act + '"' + (extra || '') + '>' + label + '</button>';
  }
  function waiting(text) {
    return '<div class="waiting"><div class="spinner"></div><p>' + text + '</p></div>';
  }
  function quickExitBtn() {
    return '<button class="quick-exit" data-act="quickExit" title="Instantly hide this screen">Quick exit</button>';
  }

  // ---------- screens ----------
  var screens = {
    welcome: function (p) {
      var other_created = state.couple.code && state.partners[other(p)].role === 'create';
      return header(p, 'Bothways') +
        '<div class="hero"><h1>Talk it through, both ways.</h1>' +
        '<p>A guided conversation for two people, each on their own phone.</p></div>' +
        field(p, 'partners.' + p + '.name', 'Your first name', 'e.g. Sam') +
        (other_created
          ? btn('choose', 'Join my partner', 'primary', ' data-role="join"') +
            '<p class="small muted">Your partner already started. You\u2019ll need their 6-letter code.</p>'
          : btn('choose', 'Start a new couple', 'primary', ' data-role="create"') +
            btn('choose', 'I have a code from my partner', 'secondary', ' data-role="join"')) +
        why(p, 'link');
    },

    invite: function (p) {
      return header(p, 'Invite your partner', 'Step 1 of 6') +
        '<p>Ask your partner to download Bothways and enter this code:</p>' +
        '<div class="code">' + esc(state.couple.code) + '</div>' +
        (state.couple.joined
          ? '<p class="ok">' + esc(nameOf(other(p))) + ' has joined.</p>'
          : '<p class="small muted">You can start your private check-in while you wait.</p>') +
        btn('inviteSeen', 'Continue to private check-in') +
        why(p, 'link');
    },

    join: function (p) {
      var err = state.ui[p].joinError;
      return header(p, 'Join your partner', 'Step 1 of 6') +
        '<p>Enter the 6-letter code from your partner\u2019s phone.</p>' +
        (state.couple.code ? '<p class="small hint">Demo hint: the code is <b>' + esc(state.couple.code) + '</b></p>' :
          '<p class="small hint">Demo hint: your partner needs to tap \u201cStart a new couple\u201d on their phone first.</p>') +
        field(p, 'partners.' + p + '.joinCode', 'Code', 'ABC123') +
        (err ? '<p class="error">' + esc(err) + '</p>' : '') +
        btn('join', 'Link our phones') +
        btn('back', 'Back', 'secondary');
    },

    safety: function (p) {
      var me = state.partners[p];
      var qs = C.safetyQuestions.map(function (q, i) {
        var a = me.safety[q.id];
        var opt = function (v, label) {
          return '<button class="chip' + (a === v ? ' selected' : '') + '" data-act="answer" data-q="' + q.id + '" data-v="' + v + '">' + label + '</button>';
        };
        return '<div class="q"><p>' + (i + 1) + '. ' + esc(q.text) + '</p><div class="chips">' +
          opt('yes', 'Yes') + opt('no', 'No') + opt('skip', 'Prefer not to say') + '</div></div>';
      }).join('');
      var done = C.safetyQuestions.every(function (q) { return me.safety[q.id]; });
      return header(p, 'Private check-in', 'Step 2 of 6') + quickExitBtn() +
        '<div class="private-banner">Only you will see these answers. Your partner is never told what you said.</div>' +
        qs +
        btn('submitSafety', 'Finish check-in', 'primary', done ? '' : ' disabled') +
        why(p, 'safety');
    },

    support: function (p) {
      var list = C.resources.map(function (r) {
        return '<li><div><b>' + esc(r.name) + '</b><span>' + esc(r.detail) + '</span></div>' +
          '<a class="call" href="tel:' + esc(r.phone.replace(/\s/g, '')) + '">' + esc(r.phone) + '</a></li>';
      }).join('');
      return header(p, 'Support for you') + quickExitBtn() +
        '<p>Thank you for answering honestly. Based on what you shared, a guided conversation through an app isn\u2019t the right tool right now. You deserve support from a real person.</p>' +
        '<ul class="resources">' + list + '</ul>' +
        '<div class="private-banner">Your partner will not see your answers. Their phone will only say that joint conversations aren\u2019t available.</div>' +
        '<p class="small muted">Prototype note: a real version needs a clinically reviewed screen, safety planning, and a way to reach a person.</p>' +
        btn('retakeSafety', 'I answered something by mistake', 'secondary') +
        why(p, 'safety');
    },

    locked: function (p) {
      return header(p, 'Joint conversations paused') +
        '<p>Guided conversations aren\u2019t available for your couple right now.</p>' +
        '<p>You can still use the solo skills in the app, or talk with a counsellor. Support lines are listed in Settings.</p>' +
        '<p class="small muted">Prototype note: this screen deliberately gives no reason, so it can\u2019t reveal what the other partner disclosed.</p>';
    },

    decoy: function (p) {
      return '<div class="decoy"><h3>Weather</h3><div class="temp">22\u00b0</div><p>Partly cloudy</p>' +
        '<p class="small muted">(Quick exit: in a real app this would close to a neutral screen and clear recent history.)</p>' +
        btn('unexit', 'Back to Bothways (demo)', 'secondary') + '</div>';
    },

    waitPartner: function (p) {
      var msg = !state.couple.joined
        ? 'Waiting for your partner to join with code <b>' + esc(state.couple.code) + '</b>.'
        : 'Waiting for ' + esc(nameOf(other(p))) + ' to finish their private check-in.';
      return header(p, 'Almost there', 'Step 2 of 6') +
        '<p class="ok">Your check-in is done.</p>' + waiting(msg);
    },

    topic: function (p) {
      var chips = C.topics.map(function (t) {
        return '<button class="chip" data-act="pickTopic" data-t="' + esc(t) + '">' + esc(t) + '</button>';
      }).join('');
      return header(p, 'Choose a topic', 'Step 3 of 6') +
        '<p>Start small. Pick something everyday that you\u2019d both like to feel better about.</p>' +
        '<div class="chips wrap">' + chips + '</div>' +
        field(p, 'ui.' + p + '.customTopic', 'Or write your own', 'e.g. Planning holidays') +
        btn('customTopic', 'Suggest this topic', 'secondary') +
        '<div class="caution">' + esc(C.bigTopics) + '</div>' +
        why(p, 'topic');
    },

    waitTopic: function (p) {
      return header(p, 'Topic suggested', 'Step 3 of 6') +
        '<div class="topic-pill">' + esc(state.topic.text) + '</div>' +
        waiting('Waiting for ' + esc(nameOf(other(p))) + ' to agree to this topic.') +
        btn('withdrawTopic', 'Change topic', 'secondary');
    },

    acceptTopic: function (p) {
      return header(p, 'Topic suggested', 'Step 3 of 6') +
        '<p>' + esc(nameOf(other(p))) + ' would like to talk about:</p>' +
        '<div class="topic-pill">' + esc(state.topic.text) + '</div>' +
        btn('acceptTopic', 'OK, let\u2019s talk about this') +
        btn('withdrawTopic', 'Suggest something else', 'secondary') +
        why(p, 'topic');
    },

    prep: function (p) {
      var base = 'partners.' + p + '.prep.';
      var preview = softStartup(p);
      return header(p, 'Get ready privately', 'Step 4 of 6') +
        '<div class="private-banner">This is just for you. You\u2019ll choose what to say out loud.</div>' +
        '<div class="topic-pill small">' + esc(state.topic.text) + '</div>' +
        field(p, base + 'fact', 'What happens? (just the facts, no \u201calways\u201d or \u201cnever\u201d)', 'e.g. the dishes sitting overnight', true) +
        field(p, base + 'feel', 'How do you feel when it happens?', 'e.g. tired and taken for granted', false) +
        field(p, base + 'need', 'What would you like instead? (a positive need)', 'e.g. us to clear up together after dinner', true) +
        '<div class="preview"><span>Your gentle opener</span><p data-preview="' + p + '">' + (preview ? esc(preview) : '<i>Fill in the boxes above to build it.</i>') + '</p></div>' +
        field(p, base + 'pattern', 'When this comes up, what do you tend to do?', 'e.g. go quiet and do it myself', true) +
        field(p, base + 'appreciate', 'One thing you appreciate about ' + nameOf(other(p)), 'e.g. how you make me laugh after a long day', true) +
        btn('prepDone', 'I\u2019m prepared') +
        why(p, 'prep');
    },

    waitPrep: function (p) {
      return header(p, 'You\u2019re prepared', 'Step 4 of 6') +
        waiting(esc(nameOf(other(p))) + ' is still preparing privately.') +
        btn('editPrep', 'Edit my prep', 'secondary');
    },

    ready: function (p) {
      var me = state.partners[p];
      var them = state.partners[other(p)];
      return header(p, 'Ready to talk?', 'Step 5 of 6') +
        '<p>Sit together, phones in hand. The app will guide you one turn at a time.</p>' +
        '<ul class="rules"><li>One person holds the floor at a time.</li>' +
        '<li>The listener says back what they heard before replying.</li>' +
        '<li>Either of you can tap <b>Pause</b> at any time.</li></ul>' +
        (me.ready
          ? waiting('Waiting for ' + esc(nameOf(other(p))) + ' to tap ready.')
          : btn('ready', 'I\u2019m ready') +
            (them.ready ? '<p class="small ok">' + esc(nameOf(other(p))) + ' is ready.</p>' : '')) +
        why(p, 'ready');
    },

    appreciate: function (p) {
      var o = other(p);
      var msg = state.partners[o].prep.appreciate;
      return header(p, 'Start with something good', 'Step 5 of 6') +
        '<p>Take turns reading this out loud.</p>' +
        '<div class="card warm"><span>' + esc(nameOf(o)) + ' appreciates about you:</span><p>' +
        (msg ? esc(msg) : '<i>(left blank)</i>') + '</p></div>' +
        '<div class="card"><span>You wrote about ' + esc(nameOf(o)) + ':</span><p>' +
        esc(state.partners[p].prep.appreciate || '(left blank)') + '</p></div>' +
        (state.session.thanked[p]
          ? waiting('Waiting for ' + esc(nameOf(o)) + '.')
          : btn('thank', 'We\u2019ve shared these')) +
        why(p, 'appreciate');
    },

    floor: function (p) {
      var s = state.session;
      var sp = speaker();
      var li = other(sp);
      var amSpeaker = p === sp;
      var turnLabel = 'Turn ' + (s.turnIndex + 1) + ' of 2';
      var floorBadge = '<div class="floor-badge ' + (amSpeaker ? 'mine' : '') + '">' +
        (amSpeaker ? 'You have the floor' : esc(nameOf(sp)) + ' has the floor') + '</div>';
      var body = '';

      if (s.step === 'speak') {
        if (amSpeaker) {
          body = '<p>Say your opener out loud, in your own words. Keep it short. Talk about you, not them.</p>' +
            '<div class="card"><span>Your opener</span><p>' + esc(softStartup(p) || '(no opener written)') + '</p></div>' +
            (s.tries > 0 ? '<p class="small hint">Try saying the part they missed a different way.</p>' : '') +
            '<p class="small muted">Tap when you\u2019ve finished this part.</p>' +
            btn('spoke', 'I\u2019ve said it');
        } else {
          body = '<p><b>Just listen.</b> Don\u2019t defend, explain or fix yet. You\u2019ll get your turn.</p>' +
            '<p>Try to catch what ' + esc(nameOf(sp)) + ' feels and what they need.</p>' +
            waiting(esc(nameOf(sp)) + ' is speaking\u2026');
        }
      } else if (s.step === 'paraphrase') {
        if (amSpeaker) {
          body = waiting(esc(nameOf(li)) + ' is putting what they heard into words.');
        } else {
          body = '<p>Say back what you heard, then type the gist so ' + esc(nameOf(sp)) + ' can check it.</p>' +
            field(p, 'session.paraphrase', 'What I heard you say is\u2026', 'e.g. you feel tired when the dishes are left, and you\u2019d like us to clear up together', true) +
            field(p, 'session.validation', 'It makes sense that you feel that way because\u2026 (optional)', 'e.g. you\u2019ve been working late all week', true) +
            btn('submitParaphrase', 'Check with ' + esc(nameOf(sp)));
        }
      } else if (s.step === 'confirm') {
        if (amSpeaker) {
          body = '<p>' + esc(nameOf(li)) + ' heard:</p>' +
            '<div class="card"><p>' + esc(s.paraphrase) + '</p>' +
            (s.validation ? '<p class="small">It makes sense because ' + esc(s.validation.replace(/^because\s*/i, '')) + '</p>' : '') + '</div>' +
            '<p>Is that what you meant?</p>' +
            btn('confirmYes', 'Yes, that\u2019s it') +
            btn('confirmNo', 'Not quite, let me clarify', 'secondary');
        } else {
          body = waiting('Checking with ' + esc(nameOf(sp)) + '\u2026');
        }
      }
      return header(p, 'Speaker and listener', turnLabel) + floorBadge + body + why(p, 'floor');
    },

    pattern: function (p) {
      var A = state.partners.A.prep.pattern || '(left blank)';
      var B = state.partners.B.prep.pattern || '(left blank)';
      return header(p, 'Name the pattern, together', 'Step 5 of 6') +
        '<p>Most arguments are a loop you both get caught in. Here is yours, in your own words:</p>' +
        '<div class="loop">' +
        '<div class="loop-node"><span>When it comes up, ' + esc(nameOf('A')) + ' tends to</span><p>' + esc(A) + '</p></div>' +
        '<div class="loop-arrow">\u21c4</div>' +
        '<div class="loop-node"><span>and ' + esc(nameOf('B')) + ' tends to</span><p>' + esc(B) + '</p></div>' +
        '</div>' +
        '<p>Neither of you is the problem. The loop is. Give it a name you can both use, like \u201cthe dishes spiral\u201d.</p>' +
        (state.session.patternOk[p]
          ? waiting('Waiting for ' + esc(nameOf(other(p))) + '.')
          : btn('patternOk', 'That\u2019s us')) +
        why(p, 'pattern');
    },

    agree: function (p) {
      var s = state.session;
      return header(p, 'One small step', 'Step 5 of 6') +
        '<p>What\u2019s one small thing <b>you</b> will try this week?</p>' +
        (s.agreed[p]
          ? '<div class="card"><p>' + esc(s.agreements[p]) + '</p></div>' + waiting('Waiting for ' + esc(nameOf(other(p))) + '.')
          : field(p, 'session.agreements.' + p, 'I will\u2026', 'e.g. wash up straight after dinner on weeknights', true) +
            btn('agree', 'Add my step')) +
        why(p, 'agree');
    },

    timeout: function (p) {
      var t = state.session.timeout;
      var left = t.until - Date.now();
      var mine = t.back[p];
      return header(p, 'Taking a break') +
        '<div class="timeout-box">' +
        '<p>' + (t.by === p ? 'You' : esc(nameOf(t.by))) + ' called a break. That\u2019s a good call, not a failure.</p>' +
        '<div class="countdown" data-countdown>' + fmtCountdown(left) + '</div>' +
        '<p class="small">Back together at <b>' + fmtTime(t.until) + '</b></p></div>' +
        '<ul class="rules"><li>Go to separate spaces.</li><li>Do something calming: a walk, slow breathing, music.</li>' +
        '<li>Avoid replaying the argument in your head.</li></ul>' +
        (mine
          ? waiting('Waiting for ' + esc(nameOf(other(p))) + ' to be ready.')
          : btn('back', 'I\u2019m calm and ready to come back', left > 0 ? 'secondary' : 'primary', ' data-ctx="timeout"')) +
        btn('skipTimer', 'Skip the timer (demo only)', 'link') +
        why(p, 'timeout');
    },

    debrief: function (p) {
      var d = state.partners[p].debrief;
      var scale = function (key, label) {
        var opts = [1, 2, 3, 4, 5].map(function (n) {
          return '<button class="scale' + (d[key] === n ? ' selected' : '') + '" data-act="rate" data-k="' + key + '" data-n="' + n + '">' + n + '</button>';
        }).join('');
        return '<div class="q"><p>' + label + '</p><div class="scale-row">' + opts + '</div>' +
          '<div class="scale-labels"><span>Not at all</span><span>Very</span></div></div>';
      };
      return header(p, 'Private debrief', 'Step 6 of 6') +
        '<div class="private-banner">Only you see your ratings.</div>' +
        scale('feel', 'How okay do you feel after that conversation?') +
        scale('heard', 'How heard did you feel?') +
        field(p, 'partners.' + p + '.debrief.note', 'Anything you want to remember? (private)', '', true) +
        btn('debriefDone', 'Finish', 'primary', d.feel && d.heard ? '' : ' disabled') +
        why(p, 'debrief');
    },

    summary: function (p) {
      var s = state.session;
      var d = state.partners[p].debrief;
      var hard = d.feel <= 2 || d.heard <= 2;
      var nudges = [
        { icon: '\u23f0', title: 'Check-in on ' + plusDays(3), text: 'A 5-minute look at how your small steps are going.' },
        { icon: '\u2600\ufe0f', title: 'Daily goodwill', text: 'Each evening: tell ' + nameOf(other(p)) + ' one thing you noticed and appreciated.' },
        { icon: '\ud83e\uddd1\u200d\ud83c\udfeb', title: hard ? 'That one was hard. Talk to a coach?' : 'Book a 15-minute coach call', text: hard
          ? 'A coach can help you both pick this up again safely.'
          : 'A short call with a coach can help you keep going between conversations.' }
      ];
      return header(p, 'Nice work, both of you') +
        '<p>You talked about <b>' + esc(state.topic.text) + '</b> and each heard the other out.</p>' +
        '<div class="card"><span>Your small steps this week</span>' +
        '<p><b>' + esc(nameOf('A')) + ':</b> ' + esc(s.agreements.A) + '</p>' +
        '<p><b>' + esc(nameOf('B')) + ':</b> ' + esc(s.agreements.B) + '</p></div>' +
        '<h4>Coming up</h4>' +
        nudges.map(function (n) {
          return '<div class="nudge"><div class="nudge-icon">' + n.icon + '</div><div><b>' + esc(n.title) + '</b><p>' + esc(n.text) + '</p></div></div>';
        }).join('') +
        (state.partners[other(p)].debriefDone ? '' : '<p class="small muted">' + esc(nameOf(other(p))) + ' is still doing their debrief.</p>') +
        btn('newTalk', 'Start another conversation', 'secondary') +
        why(p, 'debrief');
    }
  };

  // ---------- actions ----------
  var actions = {
    choose: function (p, el) {
      var me = state.partners[p];
      if (!me.name.trim()) me.name = p === 'A' ? 'Sam' : 'Alex';
      me.role = el.dataset.role;
      if (me.role === 'create') {
        state.couple.code = state.couple.code || makeCode();
      }
    },
    inviteSeen: function (p) { state.ui[p].inviteSeen = true; },
    join: function (p) {
      var me = state.partners[p];
      var code = (me.joinCode || '').trim().toUpperCase();
      if (!state.couple.code) { state.ui[p].joinError = 'No couple has been started yet.'; return; }
      if (code !== state.couple.code) { state.ui[p].joinError = 'That code doesn\u2019t match. Check your partner\u2019s screen.'; return; }
      state.ui[p].joinError = null;
      state.couple.joined = true;
    },
    back: function (p, el) {
      if (el.dataset.ctx === 'timeout') {
        var t = state.session.timeout;
        t.back[p] = true;
        if (t.back.A && t.back.B) state.session.timeout = null;
        return;
      }
      state.partners[p].role = null;
    },
    answer: function (p, el) { state.partners[p].safety[el.dataset.q] = el.dataset.v; },
    submitSafety: function (p) {
      var me = state.partners[p];
      // Conservative rule: a flagged answer OR "prefer not to say" routes to support.
      var flagged = C.safetyQuestions.some(function (q) {
        var a = me.safety[q.id];
        return a === q.flagOn || a === 'skip';
      });
      me.safetyResult = flagged ? 'flag' : 'clear';
    },
    retakeSafety: function (p) {
      state.partners[p].safetyResult = null;
      state.partners[p].safety = {};
    },
    quickExit: function (p) { state.partners[p].quickExit = true; },
    unexit: function (p) { state.partners[p].quickExit = false; },
    pickTopic: function (p, el) { state.topic = { text: el.dataset.t, by: p, accepted: false }; },
    customTopic: function (p) {
      var t = (state.ui[p].customTopic || '').trim();
      if (t) state.topic = { text: t, by: p, accepted: false };
    },
    acceptTopic: function () { state.topic.accepted = true; },
    withdrawTopic: function () { state.topic = { text: '', by: null, accepted: false }; },
    prepDone: function (p) { state.partners[p].prepDone = true; },
    editPrep: function (p) { state.partners[p].prepDone = false; },
    ready: function (p) {
      state.partners[p].ready = true;
      if (state.partners.A.ready && state.partners.B.ready) state.session.phase = 'appreciate';
    },
    thank: function (p) {
      state.session.thanked[p] = true;
      if (state.session.thanked.A && state.session.thanked.B) state.session.phase = 'floor';
    },
    spoke: function () { state.session.step = 'paraphrase'; },
    submitParaphrase: function () {
      if (!state.session.paraphrase.trim()) return;
      state.session.step = 'confirm';
    },
    confirmNo: function () {
      var s = state.session;
      s.tries += 1; s.step = 'speak'; s.paraphrase = ''; s.validation = '';
    },
    confirmYes: function () {
      var s = state.session;
      s.paraphrase = ''; s.validation = ''; s.tries = 0; s.step = 'speak';
      if (s.turnIndex === 0) s.turnIndex = 1;
      else s.phase = 'pattern';
    },
    patternOk: function (p) {
      state.session.patternOk[p] = true;
      if (state.session.patternOk.A && state.session.patternOk.B) state.session.phase = 'agree';
    },
    agree: function (p) {
      var s = state.session;
      if (!s.agreements[p].trim()) return;
      s.agreed[p] = true;
      if (s.agreed.A && s.agreed.B) s.phase = 'done';
    },
    pause: function (p) {
      state.ui[p].pausePicker = !state.ui[p].pausePicker;
    },
    startTimeout: function (p, el) {
      var mins = Number(el.dataset.m);
      state.session.timeout = { by: p, until: Date.now() + mins * 60000, back: { A: false, B: false } };
      state.ui.A.pausePicker = state.ui.B.pausePicker = false;
    },
    skipTimer: function () { state.session.timeout.until = Date.now(); },
    rate: function (p, el) { state.partners[p].debrief[el.dataset.k] = Number(el.dataset.n); },
    debriefDone: function (p) { state.partners[p].debriefDone = true; },
    newTalk: function () {
      state.topic = { text: '', by: null, accepted: false };
      state.session = blankSession();
      ['A', 'B'].forEach(function (k) {
        var pr = state.partners[k];
        pr.prep = { fact: '', feel: '', need: '', pattern: '', appreciate: '' };
        pr.prepDone = false; pr.ready = false; pr.debriefDone = false;
        pr.debrief = { feel: 0, heard: 0, note: '' };
      });
    },
    toggleWhy: function (p, el) {
      state.ui[p].why = state.ui[p].why === el.dataset.key ? null : el.dataset.key;
    }
  };

  function pausePicker(p) {
    if (!state.ui[p].pausePicker || screenFor(p) === 'timeout') return '';
    return '<div class="sheet"><div class="sheet-inner">' +
      '<h4>Take a break?</h4><p>Pick when you\u2019ll come back. Both phones will pause.</p>' +
      TIMEOUT_CHOICES.map(function (m) {
        return '<button class="secondary" data-act="startTimeout" data-m="' + m + '">' + m + ' minutes</button>';
      }).join('') +
      '<button class="link" data-act="pause">Keep going</button>' +
      '<p class="small muted">' + esc(C.why.timeout) + '</p></div></div>';
  }

  // ---------- render ----------
  function render() {
    ['A', 'B'].forEach(function (p) {
      var el = document.getElementById('screen-' + p);
      var name = screenFor(p);
      var scroll = el.scrollTop;
      var sameScreen = el.dataset.screen === name;
      el.dataset.screen = name;
      el.innerHTML = '<div class="screen-body">' + screens[name](p) + '</div>' + pausePicker(p);
      el.scrollTop = sameScreen ? scroll : 0;
    });
  }

  function partnerOf(el) {
    var dev = el.closest('[data-device]');
    return dev && dev.dataset.device;
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (t && !t.disabled) {
      var p = partnerOf(t);
      var fn = actions[t.dataset.act];
      if (p && fn) { fn(p, t); save(); render(); }
      return;
    }
    var g = e.target.closest('[data-global]');
    if (g) {
      if (g.dataset.global === 'reset') { state = blankState(); }
      if (g.dataset.global === 'sample') { fillSample(); }
      save(); render();
      return;
    }
    var tab = e.target.closest('[data-tab]');
    if (tab) {
      document.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('active', b === tab); });
      document.body.dataset.show = tab.dataset.tab;
    }
  });

  // Text inputs update state without re-rendering (keeps focus and cursor).
  document.addEventListener('input', function (e) {
    var path = e.target.dataset.bind;
    if (!path) return;
    setPath(path, e.target.value);
    save();
    var p = partnerOf(e.target);
    var prev = document.querySelector('[data-preview="' + p + '"]');
    if (prev) {
      var txt = softStartup(p);
      prev.innerHTML = txt ? esc(txt) : '<i>Fill in the boxes above to build it.</i>';
    }
  });

  // Keep both phones in sync if the prototype is open in two tabs.
  window.addEventListener('storage', function (e) {
    if (e.key === STORE_KEY && e.newValue) {
      var active = document.activeElement;
      if (active && active.dataset && active.dataset.bind) return; // don't clobber typing
      state = JSON.parse(e.newValue);
      render();
    }
  });

  // Countdown tick during a timeout.
  setInterval(function () {
    if (!state.session.timeout) return;
    var left = state.session.timeout.until - Date.now();
    document.querySelectorAll('[data-countdown]').forEach(function (n) { n.textContent = fmtCountdown(left); });
  }, 1000);

  function fillSample() {
    var A = state.partners.A, B = state.partners.B;
    if (!A.name) A.name = 'Sam';
    if (!B.name) B.name = 'Alex';
    A.prep = {
      fact: 'the dishes being left in the sink overnight',
      feel: 'tired and a bit taken for granted',
      need: 'us to clear up together after dinner',
      pattern: 'go quiet, then do it all myself and stew',
      appreciate: 'how you always make me laugh after a long day'
    };
    B.prep = {
      fact: 'getting reminders about the dishes as soon as I sit down',
      feel: 'nagged and like I can never relax',
      need: 'a bit of downtime before chores, and to plan them together',
      pattern: 'get defensive and say I\u2019ll do it later',
      appreciate: 'how much you care about our home feeling calm'
    };
    ['A', 'B'].forEach(function (k) {
      C.safetyQuestions.forEach(function (q) {
        if (!state.partners[k].safety[q.id]) state.partners[k].safety[q.id] = q.flagOn === 'yes' ? 'no' : 'yes';
      });
    });
    if (!state.session.agreements.A) state.session.agreements.A = 'Say what I need early, instead of going quiet';
    if (!state.session.agreements.B) state.session.agreements.B = 'Do the dishes by 8pm on weeknights';
  }

  document.body.dataset.show = 'A';
  render();
})();
