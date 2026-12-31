// 스크롤에 맞춰 종이 한 장이 앱의 실제 흐름을 따라간다: 놓임, 테두리 찾기, 찍기, 펴기, 필터, 묶음, 고르기.
(() => {
  const story = document.querySelector('.story'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!story || calm) return;
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return;
  document.documentElement.classList.add('live');
  const $ = (s, all) => all ? [...story.querySelectorAll(s)] : story.querySelector(s);
  const pin = $('.pin'), stage = $('.stage'), phone = $('.phone'), white = $('.white'), steps = $('.step', true);
  stage.append(canvas);

  // ---- 종이 ----
  const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `#version 300 es
    in vec2 uv; in vec3 fold; uniform mat3 toScreen; uniform vec2 size, nudge; uniform float crumple, sweep, ratio, raw; out vec2 at; out vec3 sheet; out float wild;
    void main(){ wild = crumple * smoothstep(sweep - .10, sweep + .04, uv.y);
      vec2 p = uv + fold.xy * wild; vec3 q = toScreen * vec3(p, 1.); vec2 s = q.xy / q.z + nudge * (.35 + wild);
      at = uv; wild = max(wild, raw * .8); sheet = vec3(uv.x * ratio, uv.y, fold.z * wild);
      gl_Position = vec4(s.x / size.x * 2. - 1., 1. - s.y / size.y * 2., 0., 1.); }`));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec2 at; in vec3 sheet; in float wild; uniform sampler2D page; uniform float shadow, gray; out vec4 color;
    void main(){ if (shadow > 0.) { color = vec4(0., 0., 0., shadow * (.25 + wild)); return; }
      vec3 c = texture(page, at).rgb; vec3 n = normalize(cross(dFdx(sheet), dFdy(sheet))); if (n.z < 0.) n = -n;
      float light = dot(n, normalize(vec3(-.55, -.62, .78))) / .70;
      vec3 photo = c * vec3(.95, .92, .85) * clamp(.30 + .70 * light, .50, 1.10) * (1. - .16 * at.y);
      c = mix(c, photo, clamp(wild * 1.4, 0., 1.));
      float g = dot(c, vec3(.3, .59, .11)); c = mix(c, vec3(smoothstep(.12, .92, g)), gray);
      color = vec4(c, 1.); }`));
  gl.linkProgram(program); gl.useProgram(program);
  const U = name => gl.getUniformLocation(program, name), u = {};
  ['toScreen', 'size', 'nudge', 'crumple', 'sweep', 'ratio', 'raw', 'page', 'shadow', 'gray'].forEach(n => u[n] = U(n));

  let seed = 20261231; const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cols = 13, rows = 25, points = [];
  // 큰 구김 위에 잔구김을 얹는다
  const wide = Array.from({ length: 6 * 9 }, random), height = (x, y) => { const gx = Math.min(x * 4, 3.999), gy = Math.min(y * 7, 6.999), i = gx | 0, j = gy | 0, u = gx - i, v = gy - j, z = (a, b) => wide[b * 6 + a];
    return u + v < 1 ? z(i, j) + u * (z(i + 1, j) - z(i, j)) + v * (z(i, j + 1) - z(i, j)) : z(i + 1, j + 1) + (1 - u) * (z(i, j + 1) - z(i + 1, j + 1)) + (1 - v) * (z(i + 1, j) - z(i + 1, j + 1)); };
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const inX = c > 0 && c < cols, inY = r > 0 && r < rows;
    const x = (c + (inX ? (random() - .5) * .85 : 0)) / cols, y = (r + (inY ? (random() - .5) * .85 : 0)) / rows;
    const pull = .055;
    points.push([x, y, (height(y, x) - .5) * .05 + (random() - .5) * .012 + (inX ? 0 : (c ? -1 : 1) * random() * pull), (height(x, 1 - y) - .5) * .022 + (random() - .5) * .006 + (inY ? 0 : (r ? -1 : 1) * random() * pull * .45), (height(x, y) - .5) * .125 + (random() - .5) * .026]);
  }
  const data = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = points[r * (cols + 1) + c], b = points[r * (cols + 1) + c + 1], d = points[(r + 1) * (cols + 1) + c], e = points[(r + 1) * (cols + 1) + c + 1];
    (random() > .5 ? [a, b, e, a, e, d] : [a, b, d, b, e, d]).forEach(p => data.push(...p));
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  [['uv', 2, 0], ['fold', 3, 8]].forEach(([n, k, o]) => { const l = gl.getAttribLocation(program, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 20, o); });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const papers = $('.fly', true), main = papers[0];
  let ready = false;
  const load = () => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, main); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
    ready = true; measure();
  };

  // 단위 사각형을 네 꼭짓점으로 옮기는 행렬
  const homography = q => {
    const [a, b, c, d] = q, sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
    const x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1], k = x1 * y2 - x2 * y1;
    const g = (sx * y2 - x2 * sy) / k, h = (x1 * sy - sx * y1) / k;
    return [b[0] - a[0] + g * b[0], b[1] - a[1] + g * b[1], g, d[0] - a[0] + h * d[0], d[1] - a[1] + h * d[1], h, a[0], a[1], 1];
  };
  const draw = (quad, crumple, sweep, gray, raw, depth) => {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!quad || !ready) return;
    gl.uniformMatrix3fv(u.toScreen, false, homography(quad)); gl.uniform2f(u.size, W, H);
    gl.uniform1f(u.crumple, crumple); gl.uniform1f(u.sweep, sweep); gl.uniform1f(u.ratio, ratio(main)); gl.uniform1f(u.gray, gray); gl.uniform1f(u.raw, raw);
    if (depth > 0) { gl.uniform2f(u.nudge, depth * .6, depth); gl.uniform1f(u.shadow, .22); gl.drawArrays(gl.TRIANGLES, 0, data.length / 5); }
    gl.uniform2f(u.nudge, 0, 0); gl.uniform1f(u.shadow, 0); gl.drawArrays(gl.TRIANGLES, 0, data.length / 5);
  };

  // ---- 자리 재기 ----
  // 폰 화면은 실제 앱을 찍은 그림이다. map에는 그 그림 안에서 종이가 놓일 자리가 비율로 적혀 있다.
  const map = JSON.parse(phone.dataset.map), shots = Object.fromEntries($('.shot', true).map(i => [i.dataset.name, i]));
  let W = 0, H = 0, at = {}, small = false;
  const ratio = img => img.naturalWidth / img.naturalHeight;
  const box = el => { const r = el.getBoundingClientRect(), s = pin.getBoundingClientRect(); return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }; };
  const corners = (r, tilt = 0) => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2, c = Math.cos(tilt), s = Math.sin(tilt);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * r.w / 2, y = b * r.h / 2; return [cx + x * c - y * s, cy + x * s + y * c]; }); };
  function measure() {
    W = pin.clientWidth; H = pin.clientHeight; small = W <= 820;
    const d = Math.min(devicePixelRatio || 1, 2); canvas.width = W * d; canvas.height = H * d;
    phone.style.transform = '';
    const f = box(phone), spot = ([x, y, w, h]) => ({ x: f.x + x * f.w, y: f.y + y * f.h, w: w * f.w, h: h * f.h });
    at = { phone: f, finder: spot(map.finder), page: spot(map.page), many: spot(map.many), strip: map.strip.map(spot), cells: map.cells.map(spot), save: spot(map.save), choose: spot(map.choose) };
    const h = small ? H * .62 : H * .86, k = ratio(main) || .49;
    at.hero = corners({ x: (small ? W * .62 : W * .77) - h * k / 2, y: small ? Math.max(H * .36, 285) : H * .09, w: h * k, h }, small ? .17 : .13);
    // 비스듬히 놓인 종이. 앱의 예시 사진과 같은 자리다.
    at.seen = [[.25, .10], [.75, .13], [.81, .90], [.18, .87]].map(([x, y]) => [at.finder.x + x * at.finder.w, at.finder.y + y * at.finder.h]);
    dirty = true;
  }

  // ---- 진행 ----
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), span = (p, a, b) => clamp((p - a) / (b - a));
  const ease = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  const mixQuad = (a, b, t) => a.map((p, i) => [mix(p[0], b[i][0], t), mix(p[1], b[i][1], t)]);
  const mixBox = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });
  const show = (el, o) => { el.style.opacity = o.toFixed(3); };
  // 글마다 나타나는 구간
  const times = [[-1, .10], [.115, .335], [.40, .55], [.555, .66], [.665, .80], [.805, 1.1]];
  const edge = $('.edges path'), outline = $('.edges'), blanks = Object.fromEntries($('.blank', true).map(b => [b.dataset.name, b])), dot = $('.dot'), flash = $('.flash'), hint = $('.hint');
  let p = -1, goal = 0, dirty = true;

  function render() {
    // 1. 아이폰이 올라와 종이를 비춘다
    const arrive = ease(span(p, .06, .19)), landed = ease(span(p, .05, .19));
    phone.style.transform = `translateY(${(1 - arrive) * (H - at.phone.y + 60)}px)`;
    // 2. 테두리를 찾고 3. 찍는다
    const found = ease(span(p, .20, .27)), press = span(p, .315, .335) - span(p, .335, .355), shot = p > .335;
    show(flash, press * .95);
    // 4. 위에서부터 펴진다. 바탕도 함께 바뀐다
    const flat = span(p, .36, .50), sweep = mix(-.12, 1.14, flat), rise = ease(span(p, .345, .43));
    white.style.clipPath = `inset(0 0 ${((1 - ease(flat)) * 100).toFixed(2)}% 0)`;
    pin.classList.toggle('crisp', flat > .1);
    // 다 펴진 뒤로는 실제 화면만 보여 준다
    const loose = p < .505, quad = mixQuad(mixQuad(at.hero, at.seen, landed), corners(at.page), rise);
    draw(loose ? quad : null, 1, sweep, 0, 0, mix(26, 0, rise) * mix(1, .35, landed));
    show(outline, found * (1 - span(p, .335, .345)));
    if (found > 0 && !shot) { const m = [(quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2];
      edge.setAttribute('d', 'M' + quad.map(c => [mix(m[0], c[0], .82 + .18 * found), mix(m[1], c[1], .82 + .18 * found)].join()).join('L') + 'Z'); }
    // 5. 필터 6. 여러 장 7. 보관함에서 고르고 저장한다
    const f = span(p, .56, .655), into = ease(span(p, .79, .835)), go = span(p, .875, .945);
    const reach = [0, 1, 2, 3, 6][Math.min(4, go <= 0 ? 0 : 1 + Math.floor(go * 3.35 + .15))];
    const now = !shot ? 'camera' : p < .56 ? 'color' : p < .665 ? (f < .10 ? 'color' : f < .42 ? 'original' : f < .80 ? 'mono' : 'color') : into < 1 ? 'batch' : p < .862 || p > .975 ? 'library' : `pick${reach}`;
    for (const name in shots) shots[name].classList.toggle('on', name === now);
    blanks.finder.style.opacity = now === 'camera' ? 1 : 0; blanks.page.style.opacity = shot && loose ? 1 : 0;
    blanks.many.style.opacity = now === 'batch' && (p < .688 || into > 0) ? 1 : 0;
    // 다른 문서들이 날아와 아래쪽 작은 그림 줄에 들어가고, 모두 보관함 첫 칸으로 모인다
    papers.forEach((img, i) => {
      const begin = .672 + i * .014, fly = i ? ease(span(p, begin, begin + .052)) : ease(span(p, .665, .688)), land = i ? ease(span(p, begin + .05, begin + .075)) : 0, slot = at.strip[i];
      const k = ratio(img) || .7, h = at.many.h * .8, w = h * k, middle = { x: at.many.x + (at.many.w - w) / 2, y: at.many.y + (at.many.h - h) / 2, w, h };
      // 제목을 가리지 않게 오른쪽과 아래에서 들어온다
      const away = i % 2 ? { x: W + 60, y: middle.y + (i > 2 ? 140 : -120), w, h } : { x: middle.x + w * (i > 2 ? .9 : .35), y: H + 60, w, h };
      let r = i ? mixBox(mixBox(away, middle, fly), slot, land) : mixBox(at.page, at.many, fly), angle = i ? [0, .22, -.18, .12, -.25][i] * (1 - fly) + [0, .05, -.05, .03, -.06][i] * (1 - land) * fly : 0;
      if (into > 0) r = mixBox(i ? slot : at.many, at.cells[0], into);
      blanks['strip' + i].style.opacity = now === 'batch' && (into > 0 || (i && land < 1)) ? 1 : 0;
      const seen = now === 'batch' && (into > 0 || (i ? fly > 0 && land < 1 : fly < 1));
      img.style.visibility = seen ? 'visible' : 'hidden'; img.style.zIndex = i ? 7 : 6 + (into > 0 ? 2 : 0);
      img.style.width = r.w + 'px'; img.style.height = r.h + 'px'; img.style.borderRadius = Math.max(land * .1 * slot.w, into * .06 * at.cells[0].w) + 'px';
      img.style.transform = `translate(${r.x}px,${r.y}px) rotate(${angle}rad)`;
    });
    // 손가락
    const c = at.cells.map(r => [r.x + r.w * .52, r.y + r.h * .55]), along = go * 3, k = Math.min(2, Math.floor(along)), t = ease(clamp(along - k)), way = [c[0], c[1], c[2], c[5]];
    const start = [at.choose.x + at.choose.w / 2, at.choose.y + at.choose.h / 2], end = [at.save.x + at.save.w / 2, at.save.y + at.save.h / 2], down = ease(span(p, .862, .876)), tap = ease(span(p, .948, .966));
    let q = [mix(way[k][0], way[k + 1][0], t), mix(way[k][1], way[k + 1][1], t)];
    if (go <= 0) q = [mix(start[0], c[0][0], down), mix(start[1], c[0][1], down)];
    if (tap > 0) q = [mix(c[5][0], end[0], tap), mix(c[5][1], end[1], tap)];
    dot.style.transform = `translate(${q[0]}px,${q[1]}px)`; show(dot, span(p, .845, .855) * (1 - span(p, .978, .985)));

    steps.forEach((el, i) => { const [a, b] = times[i], last = i === steps.length - 1, o = last ? span(p, a, a + .025) : Math.min(span(p, a, a + .025), 1 - span(p, b - .02, b)); show(el, o); el.style.visibility = o > 0 ? 'visible' : 'hidden'; });
    show(hint, 1 - span(p, .01, .04));
  }

  const read = () => { const r = story.getBoundingClientRect(); goal = clamp(-r.top / (story.offsetHeight - innerHeight)); };
  function tick() {
    if (ready) { const next = p < 0 ? goal : Math.abs(goal - p) < .0004 ? goal : p + (goal - p) * .16; if (next !== p || dirty) { p = next; dirty = false; render(); } }
    requestAnimationFrame(tick);
  }
  addEventListener('scroll', read, { passive: true });
  addEventListener('resize', () => { measure(); read(); });
  document.fonts.ready.then(() => { if (ready) measure(); });
  Promise.all([...papers, ...Object.values(shots)].map(i => i.decode().catch(() => {}))).then(load);
  read(); tick();
  window.storyAt = x => { goal = p = x; dirty = true; render(); }; // 화면을 확인할 때 쓴다
})();

// 문서마다: 사진이 올라오고, 사진 속 종이가 그 자리에서 떠올라 반듯하게 앞으로 나온다.
(() => {
  const real = document.querySelector('.real'), buttons = [...real.querySelectorAll('.names button')], first = real.querySelector('.pair');
  const choose = index => buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === index));
  if (!document.documentElement.classList.contains('live')) {
    const photo = first.querySelector('.photo'), scan = first.querySelector('.scan');
    buttons.forEach((button, i) => button.addEventListener('click', () => { choose(i); photo.src = button.dataset.photo; scan.src = button.dataset.scan; }));
    return;
  }
  // 앱의 예시 사진에서 종이가 놓인 자리(DemoPapers.swift)
  const quads = [[.25, .10, .75, .13, .81, .90, .18, .87], [.13, .13, .85, .10, .90, .86, .09, .90], [.16, .16, .86, .13, .84, .84, .13, .87], [.12, .17, .88, .14, .90, .83, .10, .86], [.28, .12, .74, .10, .78, .88, .22, .90]];
  const hold = real.querySelector('.hold'), area = first.parentElement;
  const pairs = buttons.map((button, i) => { const pair = i === 1 ? first : first.cloneNode(true), [photo, scan] = pair.children;
    photo.src = button.dataset.photo; scan.src = button.dataset.scan; photo.alt = `${button.textContent} - ${photo.dataset.alt}`; scan.alt = `${button.textContent} - ${scan.dataset.alt}`;
    area.append(pair); return { pair, photo, scan }; });
  const clamp = x => Math.min(1, Math.max(0, x)), ease = t => t * t * (3 - 2 * t), span = (p, a, b) => clamp((p - a) / (b - a)), mix = (a, b, t) => a + (b - a) * t;
  const n = pairs.length; let W, H, p = -1, goal = 0, dirty = true, now = -1;
  const measure = () => { W = area.clientWidth; H = area.clientHeight; dirty = true; };
  const matrix = (q, w, h) => { const [ax, ay, bx, by, cx, cy, dx, dy] = q, sx = ax - bx + cx - dx, sy = ay - by + cy - dy, x1 = bx - cx, x2 = dx - cx, y1 = by - cy, y2 = dy - cy, k = x1 * y2 - x2 * y1;
    const g = (sx * y2 - x2 * sy) / k, e = (x1 * sy - sx * y1) / k;
    return `matrix3d(${(bx - ax + g * bx) / w},${(by - ay + g * by) / w},0,${g / w},${(dx - ax + e * dx) / h},${(dy - ay + e * dy) / h},0,${e / h},0,0,1,0,${ax},${ay},0,1)`; };
  function render() {
    const wide = W > 560, at = p * (n - .35), active = Math.min(n - 1, Math.floor(at + .12));
    if (active !== now) choose(now = active);
    pairs.forEach(({ pair, photo, scan }, i) => {
      const t = at - i, enter = i ? ease(span(t, -.30, .0)) : 1, leave = i < n - 1 ? ease(span(t, .70, 1.0)) : 0, lift = ease(span(t, i ? .04 : .06, .46));
      pair.style.visibility = enter > 0 && leave < 1 ? 'visible' : 'hidden';
      if (enter <= 0 || leave >= 1) return;
      pair.style.transform = `translateY(${(1 - enter) * innerHeight - leave * innerHeight}px)`;
      const ph = Math.min(H * (wide ? .86 : .80), W * (wide ? .62 : .80) / .75), pw = ph * .75;
      photo.style.width = pw + 'px'; photo.style.height = ph + 'px';
      const k = scan.naturalWidth / scan.naturalHeight || .7, sh = Math.min(H * (wide ? .92 : .84), W * (wide ? .50 : .62) / k), sw = sh * k, x = W - sw - 2, y = H - sh - 2;
      const from = quads[i].map((v, j) => v * (j % 2 ? ph : pw)), to = [x, y, x + sw, y, x + sw, y + sh, x, y + sh];
      scan.style.width = sw + 'px'; scan.style.height = sh + 'px'; scan.style.opacity = span(lift, 0, .10);
      scan.style.transform = matrix(from.map((v, j) => mix(v, to[j], lift)), sw, sh);
      scan.style.boxShadow = `${-14 * Math.min(1, lift * 1.2)}px ${14 * Math.min(1, lift * 1.2)}px 0 rgba(22,22,22,.14)`;
    });
  }
  const read = () => { const r = real.getBoundingClientRect(); goal = clamp(-r.top / (real.offsetHeight - innerHeight)); };
  const tick = () => { const next = p < 0 ? goal : Math.abs(goal - p) < .0004 ? goal : p + (goal - p) * .16; if (next !== p || dirty) { p = next; dirty = false; render(); } requestAnimationFrame(tick); };
  buttons.forEach((button, i) => button.addEventListener('click', () => scrollTo({ top: real.getBoundingClientRect().top + scrollY + (i + .56) / (n - .35) * (real.offsetHeight - innerHeight), behavior: 'smooth' })));
  addEventListener('scroll', read, { passive: true }); addEventListener('resize', () => { measure(); read(); });
  Promise.all(pairs.map(x => x.scan.decode().catch(() => {}))).then(measure);
  document.fonts.ready.then(measure);
  measure(); read(); tick();
})();
