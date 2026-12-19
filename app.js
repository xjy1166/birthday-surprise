(() => {
  const CFG = window.BIRTHDAY_CONFIG || {};
  const IS_MOBILE = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
  const REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (window.location.protocol === "file:") {
    document.getElementById("protocol-warning").style.display = "block";
  }

  // --- 状态定义 ---
  const STATE = {
    INTRO: "INTRO",
    AWAKEN: "AWAKEN",
    COUNTDOWN: "COUNTDOWN",
    LIGHTING: "LIGHTING",
    BLOWING: "BLOWING",
    SURPRISE: "SURPRISE",
    CELEBRATION: "CELEBRATION",
  };

  let currentState = STATE.INTRO;
  let cameraModeEnabled = false;
  let activeShape = "galaxy";
  let shapeCache = {};
  let scene, camera, renderer, composer, bloomPass, particleSystem, bgPoints, glowTexture;
  const burstPool = [];
  const MAX_BURST_POINTS = 960;
  let burstPositions, burstColors, burstGeometry;

  let simTime = 0;
  let lastFrameTime = performance.now();

  // 粒子物理状态缓冲区
  let currentPos, currentCol, currentSizes, currentFlameLit, velocities;
  let targetPos, targetCol, targetSizes, particleMeta;
  let morphCurl = 0;
  let targetCollapse = 0;
  let currentCollapse = 0;

  // 蛋糕与蜡烛状态
  const CAKE_THEME = {
    bottom: CFG.cakeTheme?.bottom || "#E11D74",
    top: CFG.cakeTheme?.top || "#FB7185",
    cream: CFG.cakeTheme?.cream || "#FFF3DB",
  };
  let cakeThemeOverridden = false;
  let cakeRevealing = false;
  let cakeRevealStart = 0;
  let cakeRevealProgress = 1;
  const CAKE_REVEAL_DURATION = 3400; // 倒计时后蛋糕从下往上旋转出现时长 (ms)
  const CANDLE_DEFS = [
    { x: -0.32, z: 0.14, h: 0.58, tipY: 1.24 },
    { x: 0.0, z: -0.26, h: 0.64, tipY: 1.30 },
    { x: 0.32, z: 0.14, h: 0.58, tipY: 1.24 },
  ];
  let litCandles = [false, false, false];
  let candleLitOrder = 0;

  // 吹蜡烛 & 交互变量
  let blowProgress = 0;
  let isSpacePressed = false;
  let isTouchBlowing = false;
  let isFistCharging = false;
  let fistChargePower = 0;
  let lastFistTime = 0;
  let peakFistCharge = 0;
  let sandboxShapeIdx = 3; // 0: name, 1: rose, 2: greet, 3: cake
  let touchHoldTimer = null;

  // 旋转与拖拽
  let targetRotY = 0;
  let targetRotX = 0;
  let rotationVelocity = 0;
  let autoRotateSpeed = 0.14;
  let isDraggingCake = false;
  let dragMoved = false;
  let prevPointerX = 0;
  let prevPointerY = 0;

  // 手势状态
  let lastHandX = 0.5;
  let currentGesture = "NONE";
  let prevGesture = "NONE";
  let lastGestureTriggerTime = 0;
  let handPointer = { active: false, x: 0, y: 0 };
  let autoAwakenTimer = null;
  let prewarmHandsPromise = null;
  let prewarmedHands = null;
  let handsModelState = "idle"; // "idle" | "loading" | "ready" | "failed"
  let onHandsReadyHook = null;
  let modelWaitFallbackTimer = null;

  // 音频
  let audioCtx = null;
  let analyser = null;
  let freqData = null;
  const bgm = document.getElementById("bgm");

  // 2D 特效画布
  const fxCanvas = document.getElementById("fx-canvas");
  const fxCtx = fxCanvas.getContext("2d");
  const fxParticles = [];
  const fxRockets = [];
  const fxStreaks = [];
  const fxFlashes = [];
  let wandTrail = [];
  let fxHasDrawn = false;
  let fxFlashSprite = null;
  let fxWandSprite = null;
  const fxColorBuckets = new Map();
  const fxParticleBuckets = new Map();

  // 卡片与打字机状态
  let currentCardPage = 0;
  let typewriterTimeout = null;
  let whisperTimer = null;

  // UI 缓存
  const ui = {
    startOverlay: document.getElementById("start-overlay"),
    startCameraBtn: document.getElementById("start-camera-btn"),
    startTouchBtn: document.getElementById("start-touch-btn"),
    loadingText: document.getElementById("loading-text"),
    uiLayer: document.getElementById("ui-layer"),
    statusDot: document.getElementById("status-dot"),
    statusText: document.getElementById("status-text"),
    candleProgress: document.getElementById("candle-progress"),
    candleDots: Array.from(document.querySelectorAll(".candle-dot")),
    topBanner: document.getElementById("top-banner"),
    centerInstruction: document.getElementById("center-instruction"),
    handIcon: document.getElementById("hand-icon"),
    instructionText: document.getElementById("instruction-text"),
    subInstruction: document.getElementById("sub-instruction"),
    autoCountdownText: document.getElementById("auto-countdown-text"),
    whisperToast: document.getElementById("whisper-toast"),
    camPreviewContainer: document.getElementById("cam-preview-container"),
    camToggleBtn: document.getElementById("cam-toggle-btn"),
    camStatusDot: document.getElementById("cam-status-dot"),
    camStatusText: document.getElementById("cam-status-text"),
    gestureBadge: document.getElementById("gesture-badge"),
    stageCtaWrap: document.getElementById("stage-cta-wrap"),
    stageCtaBtn: document.getElementById("stage-cta-btn"),
    blowPanel: document.getElementById("blow-panel"),
    blowHintText: document.getElementById("blow-hint-text"),
    blowBar: document.getElementById("blow-meter-bar"),
    touchBlowBtn: document.getElementById("touch-blow-btn"),
    sandboxActions: document.getElementById("sandbox-actions"),
    fxFireworkBtn: document.getElementById("fx-firework-btn"),
    fxMorphBtn: document.getElementById("fx-morph-btn"),
    fxRoseBtn: document.getElementById("fx-rose-btn"),
    fxCakeBtn: document.getElementById("fx-cake-btn"),
    floatingGiftBtn: document.getElementById("floating-gift-btn"),
    settingsToggle: document.getElementById("settings-toggle"),
    settingsPanel: document.getElementById("settings-panel"),
    musicBtn: document.getElementById("music-btn"),
    surpriseLayer: document.getElementById("surprise-layer"),
    revealWrap: document.getElementById("reveal-wrap"),
    revealBtn: document.getElementById("reveal-btn"),
    revealGestureHint: document.getElementById("reveal-gesture-hint"),
    flipCardContainer: document.getElementById("flip-card-container"),
    nextSurpriseBtn: document.getElementById("next-surprise-btn"),
    prevPageBtn: document.getElementById("prev-page-btn"),
    nextPageBtn: document.getElementById("next-page-btn"),
    closeCardBtn: document.getElementById("close-card-btn"),
    cardPageIndicator: document.getElementById("card-page-indicator"),
    cardSenderTag: document.getElementById("card-sender-tag"),
    cardPageBadge: document.getElementById("card-page-badge"),
    cardPageTitle: document.getElementById("card-page-title"),
    typewriterContainer: document.getElementById("typewriter-container"),
    cardBackSwipeArea: document.getElementById("card-back-swipe-area"),
    wishCapsulesLayer: document.getElementById("wish-capsules-layer"),
  };

  // --- 初始化配置文案 ---
  function applyConfigToDOM() {
    const friendName = CFG.friendName || "朋友";
    document.title = `Happy Birthday, ${friendName} ✨`;
    document.getElementById("start-title").textContent = CFG.heroTitle || "Happy Birthday";
    document.getElementById("start-subtitle").textContent = `${CFG.heroSubtitle || "送给最闪亮的你"} · To ${friendName}`;
    document.getElementById("banner-title").textContent = CFG.heroTitle || "Happy Birthday";
    document.getElementById("banner-subtitle").textContent = `HAPPY BIRTHDAY TO ${friendName.toUpperCase()}`;

    if (CFG.bgmUrl) {
      const source = document.createElement("source");
      source.src = CFG.bgmUrl;
      source.type = "audio/mpeg";
      bgm.appendChild(source);
    }

    document.getElementById("picker-bottom").value = CAKE_THEME.bottom;
    document.getElementById("picker-top").value = CAKE_THEME.top;
    document.getElementById("picker-cream").value = CAKE_THEME.cream;

    // 卡片封面
    const cardCfg = CFG.card || {};
    document.getElementById("card-cover-caption").textContent = cardCfg.frontPhotoCaption || "Happy Birthday!";
    document.getElementById("card-front-subtitle").textContent = cardCfg.frontSubtitle || "送给你一份专属电子惊喜。";
    document.getElementById("card-cover-name").textContent = `To ${friendName}`;
    ui.cardSenderTag.textContent = `From ${CFG.senderName || "你的朋友"}`;

    if (cardCfg.coverImage) {
      const img = document.getElementById("card-cover-img");
      img.src = cardCfg.coverImage;
      img.classList.remove("hidden");
      document.getElementById("card-cover-art").classList.add("hidden");
    }
  }

  // --- 3D Three.js 粒子舞台（Bokeh 景深 + Curl Noise + UnrealBloom）---
  const PARTICLE_COUNT = IS_MOBILE ? 30000 : 38000;
  const FLAME_PARTICLE_COUNT = IS_MOBILE ? 710 : 900;
  const BODY_PARTICLE_COUNT = PARTICLE_COUNT - FLAME_PARTICLE_COUNT;

  const PALETTE = {
    gold: [0.98, 0.84, 0.55],
    champagne: [1.0, 0.91, 0.74],
    cream: [1.0, 0.94, 0.86],
    pearl: [0.98, 0.96, 1.0],
    rose: [0.97, 0.56, 0.71],
    blush: [0.99, 0.74, 0.84],
    lavender: [0.73, 0.66, 1.0],
    cyan: [0.3, 0.85, 1.0],
    amber: [1.0, 0.7, 0.3],
  };

  const VERTEX_SHADER = `
    attribute float aSize;
    attribute float aSeed;
    attribute float aIsFlame;
    attribute float aFlameLit;

    uniform float uTime;
    uniform float uPixelRatio;
    uniform float uIsCakeShape;
    uniform float uCollapse;
    uniform float uMorphCurl;
    uniform float uFocalDist;

    varying vec3 vColor;
    varying float vAlpha;
    varying float vBokeh;

    // 3D Simplex Noise + Curl Noise 丝绸流场
    vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

    float snoise(vec3 v) {
      const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod(i, 289.0);
      vec4 p = permute(permute(permute(
                i.z + vec4(0.0, i1.z, i2.z, 1.0))
              + i.y + vec4(0.0, i1.y, i2.y, 1.0))
              + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 1.0 / 7.0;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0) * 2.0 + 1.0;
      vec4 s1 = floor(b1) * 2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }

    vec3 curlField(vec3 p) {
      float e = 0.12;
      float nx1 = snoise(p + vec3(0.0, e, 0.0));
      float nx2 = snoise(p - vec3(0.0, e, 0.0));
      float ny1 = snoise(p + vec3(0.0, 0.0, e));
      float ny2 = snoise(p - vec3(0.0, 0.0, e));
      float nz1 = snoise(p + vec3(e, 0.0, 0.0));
      float nz2 = snoise(p - vec3(e, 0.0, 0.0));
      float x = (ny1 - ny2) - (nz1 - nz2);
      float y = (nz1 - nz2) - (nx1 - nx2);
      float z = (nx1 - nx2) - (ny1 - ny2);
      return normalize(vec3(x, y, z) + vec3(0.0001));
    }

    void main() {
      vColor = color;
      vec3 pos = position;
      float activeFlame = aIsFlame * uIsCakeShape;

      // 3D Curl Noise 丝绸流场扰动
      vec3 flowSample = pos * 0.72 + vec3(uTime * 0.14, uTime * 0.09, -uTime * 0.11);
      vec3 curl = curlField(flowSample);
      float curlAmp = 0.026 + uMorphCurl * 0.42;
      if (activeFlame < 0.5) {
        pos += curl * curlAmp;
      }

      // 握拳聚能向心收缩
      pos *= mix(1.0, 0.75, uCollapse);

      // 蜡烛火焰摇曳与点亮控制
      if (activeFlame > 0.5) {
        float flicker = sin(uTime * 10.5 + aSeed * 20.0) * 0.022;
        pos.x += flicker * aFlameLit;
        pos.y += (sin(uTime * 7.2 + aSeed * 15.0) * 0.04 + 0.03) * aFlameLit;
        vAlpha = mix(0.08, 1.0, aFlameLit);
      } else {
        float twinkle = 0.74 + 0.26 * sin(uTime * 2.1 + aSeed * 31.4);
        vAlpha = twinkle;
      }

      vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mvPosition;

      // 电影感景深 Bokeh 散景因子
      float depthDist = abs(-mvPosition.z - uFocalDist);
      float bokeh = smoothstep(0.55, 2.8, depthDist);
      vBokeh = bokeh;

      if (aSize <= 0.01) {
        gl_PointSize = 0.0;
        vAlpha = 0.0;
      } else {
        float sizeBoost = activeFlame > 0.5 ? mix(0.35, 1.55, aFlameLit) : (1.0 + bokeh * 1.45);
        float rawSize = aSize * sizeBoost * uPixelRatio * (12.8 / max(1.4, -mvPosition.z));
        gl_PointSize = clamp(rawSize, 1.5, 24.0);
      }
    }
  `;

  const FRAGMENT_SHADER = `
    varying vec3 vColor;
    varying float vAlpha;
    varying float vBokeh;

    void main() {
      if (vAlpha <= 0.002) discard;
      vec2 uv = gl_PointCoord - vec2(0.5);
      float dist = length(uv);
      if (dist > 0.5) discard;

      // 焦内锐利星点，焦外柔和散景光斑
      float sharpness = mix(20.0, 5.2, vBokeh);
      float glow = exp(-dist * dist * sharpness);
      float edgeFade = smoothstep(0.5, 0.22, dist);

      // 保留通透晶莹光辉，交由 OutputPass ACESFilmic + sRGB 提亮调暖
      float energy = mix(0.41, 0.17, vBokeh);
      vec3 litColor = vColor * (1.16 + glow * 0.24);

      gl_FragColor = vec4(litColor, glow * edgeFade * vAlpha * energy);
    }
  `;

  function getFxFlashSprite() {
    if (fxFlashSprite) return fxFlashSprite;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 250, 232, 0.92)");
    grad.addColorStop(0.35, "rgba(255, 196, 120, 0.45)");
    grad.addColorStop(1, "rgba(255, 120, 180, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    fxFlashSprite = c;
    return c;
  }

  function getFxWandSprite() {
    if (fxWandSprite) return fxWandSprite;
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    grad.addColorStop(0, "rgba(255, 224, 130, 0.92)");
    grad.addColorStop(1, "rgba(255, 105, 180, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 48, 48);
    fxWandSprite = c;
    return c;
  }

  function createGlowTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.28, "rgba(255,255,255,0.65)");
    grad.addColorStop(0.65, "rgba(255,255,255,0.14)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  const OutputShader = {
    uniforms: {
      tDiffuse: { value: null },
      uExposure: { value: 1.34 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uExposure;
      varying vec2 vUv;

      vec3 acesFit(vec3 v) {
        vec3 a = v * (v + 0.0245786) - 0.000090537;
        vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
        return a / b;
      }

      vec3 acesMap(vec3 color) {
        const mat3 inMat = mat3(
          vec3(0.59719, 0.07600, 0.02840),
          vec3(0.35458, 0.90834, 0.13383),
          vec3(0.04823, 0.01566, 0.83777)
        );
        const mat3 outMat = mat3(
          vec3(1.60475, -0.10208, -0.00327),
          vec3(-0.53108, 1.10813, -0.07276),
          vec3(-0.07367, -0.00605, 1.07602)
        );
        color *= uExposure / 0.6;
        color = inMat * color;
        color = acesFit(color);
        color = outMat * color;
        return clamp(color, 0.0, 1.0);
      }

      vec3 toSRGB(vec3 c) {
        vec3 higher = vec3(1.055) * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - vec3(0.055);
        vec3 lower = c * vec3(12.92);
        return mix(lower, higher, step(vec3(0.0031308), c));
      }

      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        vec3 mapped = acesMap(texel.rgb);
        gl_FragColor = vec4(toSRGB(mapped), texel.a);
      }
    `,
  };

  function createBackgroundStarfield() {
    const count = 1300;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      pos[i3] = (Math.random() - 0.5) * 20;
      pos[i3 + 1] = (Math.random() - 0.5) * 20;
      pos[i3 + 2] = -2 - Math.random() * 14;
      const warm = Math.random() < 0.42;
      col[i3] = warm ? 0.96 : 0.82;
      col[i3 + 1] = warm ? 0.85 : 0.84;
      col[i3 + 2] = warm ? 0.72 : 1.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.125,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Points(geo, mat);
  }

  function initThree() {
    const container = document.getElementById("canvas-container");
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0818).convertSRGBToLinear();

    camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 50);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.34;
    container.appendChild(renderer.domElement);

    updateCameraDistance();

    // UnrealBloom + OutputPass (ACESFilmic 1.34 + sRGB)，与原项目渲染管线一致
    if (
      typeof THREE.EffectComposer === "function" &&
      typeof THREE.RenderPass === "function" &&
      typeof THREE.UnrealBloomPass === "function"
    ) {
      composer = new THREE.EffectComposer(renderer);
      composer.addPass(new THREE.RenderPass(scene, camera));
      bloomPass = new THREE.UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.62,
        0.62,
        0.3
      );
      if (typeof THREE.ShaderPass === "function") {
        bloomPass.renderToScreen = false;
        composer.addPass(bloomPass);
        const outputPass = new THREE.ShaderPass(OutputShader);
        outputPass.renderToScreen = true;
        composer.addPass(outputPass);
      } else {
        bloomPass.renderToScreen = true;
        composer.addPass(bloomPass);
      }
    }

    glowTexture = createGlowTexture();

    resizeFxCanvas();
    createParticles();
    preloadShapes();

    window.addEventListener("resize", () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = w / h;
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.setSize(w, h);
      if (particleSystem?.material?.uniforms?.uPixelRatio) {
        particleSystem.material.uniforms.uPixelRatio.value = nextDpr;
      }
      updateCameraDistance();
      resizeFxCanvas();
    });
  }

  function updateCameraDistance() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const isPortrait = aspect < 0.78;
    camera.aspect = aspect;
    camera.position.z = isPortrait ? 7.05 : 4.85;
    if (particleSystem) {
      particleSystem.position.y = isPortrait ? 0.36 : 0.18;
    }
    if (particleSystem?.material?.uniforms?.uFocalDist) {
      particleSystem.material.uniforms.uFocalDist.value = camera.position.z;
    }
    camera.updateProjectionMatrix();
  }

  function resizeFxCanvas() {
    const dpr = IS_MOBILE ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2);
    fxCanvas.width = Math.floor(window.innerWidth * dpr);
    fxCanvas.height = Math.floor(window.innerHeight * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createParticles() {
    const initial = buildGalaxyShape();
    shapeCache["galaxy"] = initial;

    currentPos = new Float32Array(initial.positions);
    currentCol = new Float32Array(initial.colors);
    currentSizes = new Float32Array(initial.sizes);
    currentFlameLit = new Float32Array(PARTICLE_COUNT);
    velocities = new Float32Array(PARTICLE_COUNT * 3);

    targetPos = new Float32Array(initial.positions);
    targetCol = new Float32Array(initial.colors);
    targetSizes = new Float32Array(initial.sizes);
    particleMeta = initial.meta;

    const seeds = new Float32Array(PARTICLE_COUNT);
    const isFlame = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      seeds[i] = Math.random();
      isFlame[i] = i >= BODY_PARTICLE_COUNT ? 1.0 : 0.0;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(currentPos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(currentCol, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(currentSizes, 1));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute("aIsFlame", new THREE.BufferAttribute(isFlame, 1));
    geometry.setAttribute("aFlameLit", new THREE.BufferAttribute(currentFlameLit, 1));

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uIsCakeShape: { value: 0 },
        uCollapse: { value: 0 },
        uMorphCurl: { value: 0 },
        uFocalDist: { value: camera.position.z },
      },
    });

    particleSystem = new THREE.Points(geometry, material);
    const isPortrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.78;
    particleSystem.position.y = isPortrait ? 0.36 : 0.18;
    scene.add(particleSystem);

    bgPoints = createBackgroundStarfield();
    scene.add(bgPoints);

    // 柔美紫玫瑰月光光晕背景（linear 转换以匹配 OutputPass）
    const auraMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: new THREE.Color(0x6b3e82).convertSRGBToLinear(),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const auraSprite = new THREE.Sprite(auraMat);
    auraSprite.position.set(0, 0.55, -2.5);
    auraSprite.scale.set(9.5, 9.5, 1);
    scene.add(auraSprite);

    // 3D 触屏/点击烟花粒子池
    burstPositions = new Float32Array(MAX_BURST_POINTS * 3);
    burstColors = new Float32Array(MAX_BURST_POINTS * 3);
    burstGeometry = new THREE.BufferGeometry();
    burstGeometry.setAttribute("position", new THREE.BufferAttribute(burstPositions, 3));
    burstGeometry.setAttribute("color", new THREE.BufferAttribute(burstColors, 3));
    burstGeometry.setDrawRange(0, 0);
    const burstMat = new THREE.PointsMaterial({
      size: 0.19,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.Points(burstGeometry, burstMat));
  }

  function writeColor(colors, index, rgb, jitter = 0.07) {
    const i3 = index * 3;
    colors[i3] = Math.min(1, Math.max(0, rgb[0] + (Math.random() - 0.5) * jitter));
    colors[i3 + 1] = Math.min(1, Math.max(0, rgb[1] + (Math.random() - 0.5) * jitter));
    colors[i3 + 2] = Math.min(1, Math.max(0, rgb[2] + (Math.random() - 0.5) * jitter));
  }

  function buildGalaxyShape() {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const meta = new Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const arm = i % 4;
      const t = Math.pow(Math.random(), 0.78);
      const radius = 0.22 + t * 3.65;
      const angle = radius * 1.65 + (arm * Math.PI) / 2 + (Math.random() - 0.5) * (0.35 + t * 0.35);

      const spread = (1 - t * 0.42) * 0.36;
      positions[i3] = Math.cos(angle) * radius + (Math.random() - 0.5) * spread;
      positions[i3 + 1] = (Math.random() - 0.5) * (0.45 + (1 - t) * 0.55);
      positions[i3 + 2] = Math.sin(angle) * radius + (Math.random() - 0.5) * spread;

      // 电影感倾斜角度
      const y = positions[i3 + 1];
      const z = positions[i3 + 2];
      positions[i3 + 1] = y * 0.84 - z * 0.38;
      positions[i3 + 2] = y * 0.38 + z * 0.84;

      const pick = Math.random();
      if (pick < 0.34) writeColor(colors, i, PALETTE.gold);
      else if (pick < 0.64) writeColor(colors, i, PALETTE.rose);
      else if (pick < 0.84) writeColor(colors, i, PALETTE.lavender);
      else writeColor(colors, i, PALETTE.pearl);

      sizes[i] = 0.55 + Math.random() * 1.15;
      meta[i] = { normY: 0, layer: null, candleIndex: -1, shadeFactor: 1 };
    }
    return { positions, colors, sizes, meta };
  }

  function buildCakeShape() {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const meta = new Array(PARTICLE_COUNT);

    const sampleSphereCluster = (idx, cx, cy, cz, radius, rgb, ptSize, layerTag = null) => {
      const i3 = idx * 3;
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = Math.cbrt(Math.random()) * radius;
      positions[i3] = cx + r * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = cy + r * Math.sin(phi) * Math.sin(theta);
      positions[i3 + 2] = cz + r * Math.cos(phi);
      writeColor(colors, idx, rgb, 0.06);
      sizes[idx] = ptSize;
      meta[idx] = { normY: 0, layer: layerTag, candleIndex: -1, shadeFactor: 1 };
    };

    for (let i = 0; i < BODY_PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const r = Math.random();
      let layerTag = null;
      let shadeFactor = 1;

      if (r < 0.09) {
        // 1. 优雅高脚蛋糕托盘底座（托盘边沿 + 曲柄支柱 + 底座环）
        const part = Math.random();
        const theta = Math.random() * Math.PI * 2;
        if (part < 0.62) {
          const isEdge = Math.random() < 0.55;
          const rr = isEdge ? 1.65 : Math.sqrt(Math.random()) * 1.62;
          positions[i3] = Math.cos(theta) * rr;
          positions[i3 + 1] = -1.24 + (isEdge ? Math.sin(theta * 24) * 0.02 + 0.03 : 0);
          positions[i3 + 2] = Math.sin(theta) * rr;
          writeColor(colors, i, PALETTE.gold, 0.05);
          sizes[i] = isEdge ? 1.0 : 0.65;
        } else if (part < 0.82) {
          const s = Math.random();
          const rad = 0.18 + Math.pow(s - 0.45, 2) * 0.72;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = -1.24 - s * 0.44;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.champagne, 0.05);
          sizes[i] = 0.78;
        } else {
          const rad = Math.sqrt(Math.random()) * 0.76;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = -1.68 + (Math.random() - 0.5) * 0.025;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.gold, 0.05);
          sizes[i] = 0.85;
        }
      } else if (r < 0.34) {
        // 2. 第一层（底层波浪奶油 + 内部体积柔光）
        layerTag = "bottom";
        const theta = Math.random() * Math.PI * 2;
        const mode = Math.random();
        if (mode < 0.66) {
          const flute = Math.sin(theta * 28) * 0.022;
          const rad = 1.44 + flute;
          const tY = Math.random();
          const y = -1.21 + tY * 0.64;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = y;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, y < -1.08 ? PALETTE.gold : PALETTE.champagne);
          sizes[i] = 0.84;
          shadeFactor = 0.76 + tY * 0.32;
        } else if (mode < 0.84) {
          layerTag = "cream";
          const rad = Math.sqrt(Math.random()) * 1.44;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = -0.57 + (Math.random() - 0.5) * 0.02;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.cream);
          sizes[i] = 0.72;
        } else {
          const rad = Math.sqrt(Math.random()) * 1.32;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = -1.18 + Math.random() * 0.58;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.champagne, 0.06);
          sizes[i] = 0.55;
        }
      } else if (r < 0.56) {
        // 3. 第二层（中层腮红粉天鹅绒 + 体积填充）
        layerTag = "top";
        const theta = Math.random() * Math.PI * 2;
        const mode = Math.random();
        if (mode < 0.66) {
          const flute = Math.sin(theta * 22) * 0.018;
          const rad = 1.04 + flute;
          const tY = Math.random();
          const y = -0.57 + tY * 0.56;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = y;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, y > -0.14 ? PALETTE.blush : PALETTE.pearl);
          sizes[i] = 0.82;
          shadeFactor = 0.78 + tY * 0.3;
        } else if (mode < 0.84) {
          layerTag = "cream";
          const rad = Math.sqrt(Math.random()) * 1.04;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = -0.01 + (Math.random() - 0.5) * 0.02;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.pearl);
          sizes[i] = 0.72;
        } else {
          const rad = Math.sqrt(Math.random()) * 0.94;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = -0.54 + Math.random() * 0.5;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.blush, 0.06);
          sizes[i] = 0.54;
        }
      } else if (r < 0.71) {
        // 4. 第三层（顶层珍珠粉玫瑰皇冠）
        layerTag = "top";
        const theta = Math.random() * Math.PI * 2;
        const mode = Math.random();
        if (mode < 0.68) {
          const rad = 0.68 + Math.sin(theta * 16) * 0.014;
          const y = -0.01 + Math.random() * 0.48;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = y;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.pearl);
          sizes[i] = 0.82;
        } else {
          layerTag = "cream";
          const rad = Math.sqrt(Math.random()) * 0.68;
          positions[i3] = Math.cos(theta) * rad;
          positions[i3 + 1] = 0.47 + (Math.random() - 0.5) * 0.02;
          positions[i3 + 2] = Math.sin(theta) * rad;
          writeColor(colors, i, PALETTE.cream);
          sizes[i] = 0.74;
        }
      } else if (r < 0.8) {
        // 5. 三层丝滑玫瑰金淋面滴落
        const tier = i % 3;
        const theta = Math.random() * Math.PI * 2;
        const rad = tier === 0 ? 1.46 : tier === 1 ? 1.06 : 0.7;
        const topY = tier === 0 ? -0.57 : tier === 1 ? -0.01 : 0.47;
        const dripLen =
          0.1 +
          Math.pow(Math.abs(Math.sin(theta * 5.0 + tier)), 1.6) * 0.22 +
          Math.abs(Math.cos(theta * 9.0)) * 0.08;
        const y = topY - Math.random() * dripLen;
        positions[i3] = Math.cos(theta) * rad;
        positions[i3 + 1] = y;
        positions[i3 + 2] = Math.sin(theta) * rad;
        writeColor(colors, i, tier === 1 ? PALETTE.gold : PALETTE.rose, 0.05);
        sizes[i] = 0.96;
        layerTag = "cream";
      } else if (r < 0.87) {
        // 6. 裱花奶油花嘴 & 草莓马卡龙球簇
        const zone = i % 3;
        if (zone === 0) {
          const isLower = Math.random() < 0.58;
          const count = isLower ? 18 : 14;
          const k = Math.floor(Math.random() * count);
          const ang = (k / count) * Math.PI * 2;
          const rad = isLower ? 1.42 : 1.02;
          const y = isLower ? -1.16 : -0.52;
          sampleSphereCluster(
            i,
            Math.cos(ang) * rad,
            y,
            Math.sin(ang) * rad,
            0.075,
            isLower ? PALETTE.gold : PALETTE.pearl,
            0.95,
            "cream"
          );
          continue;
        } else if (zone === 1) {
          const isLowerShelf = Math.random() < 0.55;
          const count = isLowerShelf ? 10 : 8;
          const k = Math.floor(Math.random() * count);
          const ang = ((k + 0.5) / count) * Math.PI * 2;
          const rad = isLowerShelf ? 1.24 : 0.86;
          const y = isLowerShelf ? -0.49 : 0.07;
          sampleSphereCluster(
            i,
            Math.cos(ang) * rad,
            y,
            Math.sin(ang) * rad,
            0.09,
            k % 2 === 0 ? PALETTE.rose : PALETTE.blush,
            1.0
          );
          continue;
        } else {
          const count = 10;
          const k = Math.floor(Math.random() * count);
          const ang = (k / count) * Math.PI * 2;
          sampleSphereCluster(
            i,
            Math.cos(ang) * 0.54,
            0.52,
            Math.sin(ang) * 0.54,
            0.068,
            k % 2 === 0 ? PALETTE.rose : PALETTE.gold,
            1.02
          );
          continue;
        }
      } else if (r < 0.92) {
        // 7. 正面丝缎蝴蝶结 + 飘带 + 顶部爱心装饰
        const sub = Math.random();
        if (sub < 0.58) {
          const t = Math.random() * Math.PI * 2;
          const scale = 0.28;
          positions[i3] = Math.sin(t) * scale * 1.45 + (Math.random() - 0.5) * 0.02;
          positions[i3 + 1] = -0.32 + Math.sin(t * 2) * scale * 0.62 + (Math.random() - 0.5) * 0.02;
          positions[i3 + 2] = 1.08 + Math.cos(t) * 0.04;
          writeColor(colors, i, PALETTE.rose);
          sizes[i] = 1.02;
        } else if (sub < 0.84) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const s = Math.random();
          positions[i3] = side * (0.04 + s * 0.26) + (Math.random() - 0.5) * 0.02;
          positions[i3 + 1] = -0.34 - s * 0.34;
          positions[i3 + 2] = 1.08 + s * 0.16;
          writeColor(colors, i, PALETTE.blush);
          sizes[i] = 0.95;
        } else {
          const t = Math.random() * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
          const fill = 0.4 + Math.random() * 0.6;
          positions[i3] = (hx / 18) * 0.18 * fill;
          positions[i3 + 1] = 0.72 + (hy / 18) * 0.18 * fill;
          positions[i3 + 2] = (Math.random() - 0.5) * 0.03;
          writeColor(colors, i, PALETTE.gold, 0.04);
          sizes[i] = 1.05;
        }
      } else if (r < 0.96) {
        // 8. 环绕蛋糕的双股金紫星光丝带
        const ribbon = i % 2;
        const t = Math.random();
        const ang = t * Math.PI * 3.2 + ribbon * Math.PI;
        const rad = 1.72 + Math.sin(t * Math.PI) * 0.42 + (Math.random() - 0.5) * 0.08;
        positions[i3] = Math.cos(ang) * rad;
        positions[i3 + 1] = -1.35 + t * 2.55 + (Math.random() - 0.5) * 0.06;
        positions[i3 + 2] = Math.sin(ang) * rad;
        writeColor(colors, i, ribbon === 0 ? PALETTE.gold : PALETTE.lavender, 0.08);
        sizes[i] = 0.7 + Math.random() * 0.75;
      } else {
        // 9. 顶层 3 支条纹细蜡烛（对应互动点亮蜡烛索引 0/1/2）
        const cIdx = i % CANDLE_DEFS.length;
        const cd = CANDLE_DEFS[cIdx];
        const theta = Math.random() * Math.PI * 2;
        const rad = Math.random() * 0.04;
        const h = Math.random() * cd.h;
        positions[i3] = cd.x + Math.cos(theta) * rad;
        positions[i3 + 1] = 0.47 + h;
        positions[i3 + 2] = cd.z + Math.sin(theta) * rad;
        writeColor(colors, i, Math.sin(h * 28 + theta) > 0 ? PALETTE.rose : PALETTE.pearl, 0.04);
        sizes[i] = 0.92;
      }

      meta[i] = { normY: 0, layer: layerTag, candleIndex: -1, shadeFactor };
    }

    // 3 支蜡烛专属泪滴形烛火与温暖火星
    for (let j = 0; j < FLAME_PARTICLE_COUNT; j++) {
      const idx = BODY_PARTICLE_COUNT + j;
      const i3 = idx * 3;
      const cIdx = j % CANDLE_DEFS.length;
      const cd = CANDLE_DEFS[cIdx];
      const h = Math.random();
      const taper = Math.sin(Math.pow(h, 0.75) * Math.PI) * 0.082;
      const theta = Math.random() * Math.PI * 2;

      positions[i3] = cd.x + Math.cos(theta) * taper;
      positions[i3 + 1] = 0.47 + cd.h + 0.02 + h * 0.34;
      positions[i3 + 2] = cd.z + Math.sin(theta) * taper;

      writeColor(colors, idx, h < 0.3 ? PALETTE.pearl : PALETTE.amber, 0.04);
      sizes[idx] = 1.48 - h * 0.6;
      meta[idx] = { normY: 0, layer: null, candleIndex: cIdx, shadeFactor: 1 };
    }

    // 归一化高度 normY (0 = 托盘底 -1.72, 1 = 烛火尖 +1.50)，用于倒计时后由下至上螺旋显现
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const y = positions[i * 3 + 1];
      meta[i].normY = Math.max(0, Math.min(1, (y + 1.72) / 3.22));
    }

    return { positions, colors, sizes, meta };
  }

  function buildRoseShape() {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const meta = new Array(PARTICLE_COUNT);

    // 还原白底单支红玫瑰照片：深邃酒红内芯 + 饱满正红天鹅绒瓣 + 外翻亮红唇边 + 壶形花托 + 紫红叶柄 + 光泽深绿四叶
    const colCoreShadow = [0.42, 0.008, 0.02];
    const colDeepCrimson = [0.76, 0.02, 0.045];
    const colVelvetRed = [0.98, 0.038, 0.082];
    const colLipHighlight = [1.0, 0.25, 0.2];
    const colStemOlive = [0.14, 0.56, 0.16];
    const colPetioleRed = [0.58, 0.16, 0.22];
    const colLeafDeep = [0.06, 0.38, 0.12];
    const colLeafVein = [0.34, 0.86, 0.4];
    const colLeafSheen = [0.48, 0.92, 0.54];

    const lerpCol = (a, b, t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];

    const stemCenterAt = (s) => ({
      x: Math.sin(s * Math.PI) * 0.025,
      y: -0.18 - s * 1.44,
      z: Math.cos(s * Math.PI * 0.8) * 0.015 - 0.01,
    });

    // 精准对应照片中的四片宽厚光泽锯齿叶（左二斜展、右二上下错落）
    const leaves = [
      // 左上大叶
      { sx: 0.01, sy: -0.74, sz: 0.0, bx: -0.18, by: -0.58, bz: 0.04, dx: -0.44, dy: 0.34, dz: 0.1, len: 0.56, wid: 0.25, sheen: true },
      // 左下平展小叶
      { sx: 0.01, sy: -0.78, sz: 0.0, bx: -0.18, by: -0.8, bz: -0.02, dx: -0.46, dy: -0.06, dz: -0.06, len: 0.46, wid: 0.21, sheen: false },
      // 右上宽叶
      { sx: 0.02, sy: -0.68, sz: 0.0, bx: 0.16, by: -0.62, bz: 0.02, dx: 0.44, dy: 0.28, dz: 0.08, len: 0.54, wid: 0.25, sheen: true },
      // 右下圆润叶
      { sx: 0.01, sy: -1.04, sz: 0.0, bx: 0.14, by: -1.06, bz: 0.04, dx: 0.42, dy: -0.12, dz: 0.06, len: 0.44, wid: 0.22, sheen: false },
    ];

    const petalCount = 34;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const bloomCount = Math.floor(PARTICLE_COUNT * 0.68);
    const foliageCount = Math.floor(PARTICLE_COUNT * 0.27);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      if (i < bloomCount) {
        // 1. 外阔内收莲座杯形红玫瑰：外层大瓣斜展微翘，中层拱抱花冠，花心深收于内
        const pIdx = i % petalCount;
        const layer = pIdx / (petalCount - 1);
        const baseAngle = pIdx * goldenAngle;

        const isEdgeDraw = i % 13 < 5;
        let u;
        let v;
        if (isEdgeDraw) {
          if (Math.random() < 0.8) {
            u = Math.random() * 2 - 1;
            v = 0.88 + Math.random() * 0.12;
          } else {
            u = (Math.random() < 0.5 ? -1 : 1) * (0.87 + Math.random() * 0.13);
            v = 0.24 + Math.random() * 0.76;
          }
        } else {
          u = Math.random() * 2 - 1;
          v = Math.pow(Math.random(), 0.9);
        }

        const halfSpan = (0.56 + layer * 0.5) * Math.pow(Math.sin(v * Math.PI * 0.88), 0.58);
        const spiralTwist = (1 - layer) * v * 0.58;
        const localTheta = baseAngle + u * halfSpan + spiralTwist;

        // 外层花瓣从窄花托斜向上大舒展 (r ≈ 0.86) 并微微翻卷，中层拱抱，花心内收
        const isOuter = layer > 0.65;
        const outerMix = isOuter ? (layer - 0.65) / 0.35 : 0;
        const baseAttach = 0.03 + layer * 0.11;
        const diagonalFlare = Math.pow(v, 0.85) * (0.08 + Math.pow(layer, 0.95) * 0.56);
        const midInwardCup = layer <= 0.72 ? -Math.pow(v, 1.85) * (0.065 - layer * 0.03) : 0;
        // 外层大花瓣上缘带有优雅斜出微翘的三角唇尖 (u ≈ 0 处轻折向外)
        const pointLip = Math.max(0, Math.cos(u * 1.55));
        const outerLipFlare =
          v > 0.72
            ? Math.pow((v - 0.72) / 0.28, 1.55) * (0.03 + outerMix * 0.18 * (0.55 + 0.45 * pointLip))
            : 0;
        const r = Math.max(0.025, baseAttach + diagonalFlare + midInwardCup + outerLipFlare);

        // 高度曲线：花心深收内凹 (~0.62)，中层花瓣拱起成最高圆冠 (~0.82)，外层大瓣斜展托举 (~0.46..0.64)
        const midCrownArch = Math.sin(Math.pow(layer, 0.82) * Math.PI) * 0.22;
        const petalBottom = 0.14 - layer * 0.14;
        const centerDip = Math.cos(u * 1.35) * 0.025 - outerMix * pointLip * 0.045;
        const petalHeight = 0.48 + layer * 0.22 + midCrownArch + centerDip;
        const cupY = petalBottom + Math.pow(v, 0.78) * petalHeight - outerLipFlare * 0.52;

        positions[i3] = Math.cos(localTheta) * r + (Math.random() - 0.5) * 0.008;
        positions[i3 + 1] = cupY + (Math.random() - 0.5) * 0.008;
        positions[i3 + 2] = Math.sin(localTheta) * r + (Math.random() - 0.5) * 0.008;

        const isRim = v > 0.88 || Math.abs(u) > 0.88;
        if (isRim) {
          const rimT = Math.min(1, 0.25 + layer * 0.75);
          writeColor(colors, i, lerpCol(colVelvetRed, colLipHighlight, rimT), 0.03);
          sizes[i] = 0.78;
        } else {
          // 花心内壁深酒红暗影 + 花瓣受光面鲜亮正红
          const lit = Math.pow(v, 0.9) * (0.35 + layer * 0.65);
          const bodyCol =
            lit < 0.35
              ? lerpCol(colCoreShadow, colDeepCrimson, lit / 0.35)
              : lerpCol(colDeepCrimson, colVelvetRed, (lit - 0.35) / 0.65);
          writeColor(colors, i, bodyCol, 0.035);
          sizes[i] = 0.58 + Math.random() * 0.24;
        }
      } else if (i < bloomCount + foliageCount) {
        const rel = (i - bloomCount) / foliageCount;
        if (rel < 0.15) {
          // 2. 圆润绿色壶形花托 + 5 片外下方优雅微翘的细长花萼
          if (i % 3 === 0) {
            // 壶形花托 (y = 0.0 -> -0.20)
            const t = Math.random();
            const ang = Math.random() * Math.PI * 2;
            const rad = (0.042 + Math.sin(t * Math.PI * 0.85) * 0.088) * Math.sqrt(Math.random() * 0.35 + 0.65);
            positions[i3] = Math.cos(ang) * rad;
            positions[i3 + 1] = -t * 0.2;
            positions[i3 + 2] = Math.sin(ang) * rad;
            writeColor(colors, i, colStemOlive, 0.04);
            sizes[i] = 0.74;
          } else {
            // 5 片细长带微翘尖的花萼
            const sIdx = i % 5;
            const baseAng = (sIdx / 5) * Math.PI * 2 + 0.25;
            const sv = Math.random();
            const su = (Math.random() * 2 - 1) * (1 - sv) * 0.16;
            const ang = baseAng + su;
            const rad = 0.1 + sv * 0.36;
            const curlUp = sv > 0.7 ? Math.pow((sv - 0.7) / 0.3, 2) * 0.05 : 0;
            positions[i3] = Math.cos(ang) * rad;
            positions[i3 + 1] = -0.02 - Math.pow(sv, 1.15) * 0.22 + curlUp;
            positions[i3 + 2] = Math.sin(ang) * rad;
            writeColor(colors, i, sv > 0.65 ? colLeafVein : colStemOlive, 0.04);
            sizes[i] = 0.7;
          }
        } else if (rel < 0.33) {
          // 3. 笔直修长橄榄绿花茎 + 紫红叶柄支梗（去掉突兀大刺）
          if (Math.random() < 0.78) {
            const s = Math.random();
            const c = stemCenterAt(s);
            const rad = Math.random() * 0.036;
            const ang = Math.random() * Math.PI * 2;
            positions[i3] = c.x + Math.cos(ang) * rad;
            positions[i3 + 1] = c.y;
            positions[i3 + 2] = c.z + Math.sin(ang) * rad;
            writeColor(colors, i, colStemOlive, 0.035);
            sizes[i] = 0.75;
          } else {
            const lf = leaves[i % leaves.length];
            const t = Math.random();
            positions[i3] = lf.sx + (lf.bx - lf.sx) * t + (Math.random() - 0.5) * 0.012;
            positions[i3 + 1] = lf.sy + (lf.by - lf.sy) * t + (Math.random() - 0.5) * 0.012;
            positions[i3 + 2] = lf.sz + (lf.bz - lf.sz) * t + (Math.random() - 0.5) * 0.012;
            writeColor(colors, i, t < 0.65 ? colPetioleRed : colStemOlive, 0.04);
            sizes[i] = 0.68;
          }
        } else {
          // 4. 四片宽厚锯齿绿叶 + 清晰网状叶脉 + 蜡质叶面光泽
          const lf = leaves[i % leaves.length];
          const dirLen = Math.hypot(lf.dx, lf.dy, lf.dz) || 1;
          const ux = lf.dx / dirLen;
          const uy = lf.dy / dirLen;
          const uz = lf.dz / dirLen;
          let px = -uy;
          let py = ux;
          let pz = 0.22;
          const pLen = Math.hypot(px, py, pz) || 1;
          px /= pLen;
          py /= pLen;
          pz /= pLen;

          const lv = Math.pow(Math.random(), 0.85);
          const halfW = Math.sin(Math.pow(lv, 0.65) * Math.PI) * lf.wid;

          const pick = i % 10;
          let lu;
          let leafCol = colLeafDeep;
          let ptSize = 0.7;
          if (pick === 0) {
            lu = 0;
            leafCol = lf.sheen ? colLeafSheen : colLeafVein;
            ptSize = 0.76;
          } else if (pick === 1 || pick === 2) {
            const veinIdx = 1 + (i % 5);
            const baseLv = veinIdx / 6;
            const side = pick === 1 ? 1 : -1;
            const vt = Math.random();
            const veinLv = Math.min(0.95, baseLv + vt * 0.13);
            const maxVW = Math.sin(Math.pow(veinLv, 0.65) * Math.PI) * lf.wid;
            lu = side * vt * maxVW * 0.92;
            positions[i3] = lf.bx + ux * (veinLv * lf.len) + px * lu;
            positions[i3 + 1] = lf.by + uy * (veinLv * lf.len) + py * lu - Math.pow(veinLv, 2) * 0.035;
            positions[i3 + 2] = lf.bz + uz * (veinLv * lf.len) + pz * lu;
            writeColor(colors, i, lf.sheen && vt < 0.75 ? colLeafSheen : colLeafVein, 0.04);
            sizes[i] = 0.72;
            meta[i] = { normY: 0, layer: null, candleIndex: -1, shadeFactor: 1 };
            continue;
          } else if (pick === 3) {
            const serration = 1 + Math.sin(lv * Math.PI * 18) * 0.055;
            lu = (Math.random() < 0.5 ? -1 : 1) * halfW * serration;
            leafCol = colLeafVein;
            ptSize = 0.74;
          } else {
            lu = (Math.random() * 2 - 1) * halfW;
            if (lf.sheen && lv > 0.25 && lv < 0.8 && Math.abs(lu) < halfW * 0.55) {
              leafCol = lerpCol(colLeafDeep, colLeafSheen, 0.38);
            }
          }

          positions[i3] = lf.bx + ux * (lv * lf.len) + px * lu;
          positions[i3 + 1] = lf.by + uy * (lv * lf.len) + py * lu - Math.pow(lv, 2) * 0.035;
          positions[i3 + 2] = lf.bz + uz * (lv * lf.len) + pz * lu;
          writeColor(colors, i, leafCol, 0.04);
          sizes[i] = ptSize;
        }
      } else {
        // 5. 极轻柔星光点缀
        const theta = Math.random() * Math.PI * 2;
        const rad = 1.68 + Math.random() * 1.15;
        positions[i3] = Math.cos(theta) * rad;
        positions[i3 + 1] = -0.2 + (Math.random() - 0.5) * 2.5;
        positions[i3 + 2] = Math.sin(theta) * rad;
        writeColor(colors, i, Math.random() < 0.6 ? PALETTE.gold : PALETTE.rose, 0.04);
        sizes[i] = 0.42 + Math.random() * 0.4;
      }
      meta[i] = { normY: 0, layer: null, candleIndex: -1, shadeFactor: 1 };
    }
    return { positions, colors, sizes, meta };
  }

  function buildNameShape(nameText = "小星") {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const meta = new Array(PARTICLE_COUNT);

    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    const sampled = [];

    if (ctx) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const len = (nameText || "").length;
      const fontSize = len <= 2 ? 235 : len <= 4 ? 175 : 132;
      ctx.fillStyle = "#ffffff";
      ctx.font = `600 ${fontSize}px "Noto Serif SC", "Songti SC", "STSong", serif`;
      ctx.fillText(nameText, canvas.width / 2, canvas.height * 0.4);

      ctx.fillStyle = "#ffd6e6";
      ctx.font = '500 52px "Cormorant Garamond", Georgia, serif';
      ctx.fillText("HAPPY BIRTHDAY", canvas.width / 2, canvas.height * 0.72);

      const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const step = 3;
      for (let y = 0; y < canvas.height; y += step) {
        for (let x = 0; x < canvas.width; x += step) {
          const idx = (y * canvas.width + x) * 4;
          if (img[idx] > 105) {
            sampled.push({
              x: ((x - canvas.width / 2) / canvas.width) * 3.85,
              y: -((y - canvas.height / 2) / canvas.height) * 2.55,
              isSub: y > canvas.height * 0.58,
            });
          }
        }
      }
    }

    const textQuota = Math.floor(PARTICLE_COUNT * 0.78);
    const wreathQuota = Math.floor(PARTICLE_COUNT * 0.9);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      if (sampled.length > 0 && i < textQuota) {
        const pt = sampled[i % sampled.length];
        positions[i3] = pt.x + (Math.random() - 0.5) * 0.018;
        positions[i3 + 1] = pt.y + (Math.random() - 0.5) * 0.018;
        positions[i3 + 2] = (Math.random() - 0.5) * 0.1;
        writeColor(colors, i, pt.isSub ? PALETTE.rose : PALETTE.gold, 0.06);
        sizes[i] = pt.isSub ? 0.78 : 0.95;
      } else if (i < wreathQuota) {
        // 星月椭圆花环框住名字
        const theta = Math.random() * Math.PI * 2;
        const rx = 2.05 + (Math.random() - 0.5) * 0.14;
        const ry = 1.38 + (Math.random() - 0.5) * 0.12;
        positions[i3] = Math.cos(theta) * rx;
        positions[i3 + 1] = Math.sin(theta) * ry - 0.06;
        positions[i3 + 2] = (Math.random() - 0.5) * 0.25 - 0.15;
        writeColor(colors, i, PALETTE.blush, 0.06);
        sizes[i] = 0.72 + Math.random() * 0.55;
      } else {
        const theta = Math.random() * Math.PI * 2;
        const rad = 1.9 + Math.random() * 1.8;
        positions[i3] = Math.cos(theta) * rad;
        positions[i3 + 1] = (Math.random() - 0.5) * 3.1;
        positions[i3 + 2] = Math.sin(theta) * rad * 0.45 - 0.45;
        writeColor(colors, i, Math.random() < 0.5 ? PALETTE.pearl : PALETTE.lavender);
        sizes[i] = 0.55 + Math.random() * 0.75;
      }
      meta[i] = { normY: 0, layer: null, candleIndex: -1, shadeFactor: 1 };
    }

    return { positions, colors, sizes, meta };
  }

  function buildTextShape(text) {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const meta = new Array(PARTICLE_COUNT);

    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    const sampled = [];

    const len = (text || "").length;
    const isSingleDigit = len <= 1;

    if (ctx) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fontSize = isSingleDigit ? 300 : len <= 3 ? 190 : 148;
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${fontSize}px "Noto Serif SC", "PingFang SC", serif`;
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);

      const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const step = 3;
      const spanX = isSingleDigit ? 3.2 : 3.7;
      const spanY = isSingleDigit ? 2.25 : 2.15;
      for (let y = 0; y < canvas.height; y += step) {
        for (let x = 0; x < canvas.width; x += step) {
          const idx = (y * canvas.width + x) * 4;
          if (img[idx] > 110) {
            sampled.push({
              x: ((x - canvas.width / 2) / canvas.width) * spanX,
              y: -((y - canvas.height / 2) / canvas.height) * spanY,
              nx: x / canvas.width,
              ny: 1 - y / canvas.height,
            });
          }
        }
      }
    }

    // 倒计时与祝福语专属绚丽渐变（低杂色通道防止叠色洗白）
    const lerpRgb = (a, b, t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const gradByStep = {
      "3": [
        [1.0, 0.2, 0.04],
        [1.0, 0.72, 0.05],
      ],
      "2": [
        [1.0, 0.05, 0.36],
        [0.72, 0.14, 1.0],
      ],
      "1": [
        [0.05, 0.56, 1.0],
        [0.36, 0.18, 1.0],
      ],
    };
    const rainbowStops = [
      [1.0, 0.68, 0.05], // 暖金
      [1.0, 0.12, 0.42], // 玫红
      [0.64, 0.14, 1.0], // 紫罗兰
      [0.06, 0.68, 1.0], // 冰蓝
    ];
    const outerConfetti = [
      [1.0, 0.68, 0.06],
      [1.0, 0.14, 0.46],
      [0.1, 0.68, 1.0],
      [0.64, 0.18, 1.0],
    ];

    const textQuota = Math.floor(PARTICLE_COUNT * (isSingleDigit ? 0.58 : 0.7));
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      if (sampled.length > 0 && i < textQuota) {
        const pt = sampled[i % sampled.length];
        positions[i3] = pt.x + (Math.random() - 0.5) * 0.018;
        positions[i3 + 1] = pt.y + (Math.random() - 0.5) * 0.018;
        positions[i3 + 2] = isSingleDigit ? (i % 2 === 0 ? 0.05 : -0.05) : (Math.random() - 0.5) * 0.07;

        let c;
        if (isSingleDigit && gradByStep[text]) {
          const pair = gradByStep[text];
          c = lerpRgb(pair[0], pair[1], Math.min(1, Math.max(0, pt.ny * 1.25 - 0.1)));
        } else {
          // 多字（如“生日快乐”）按横向彩虹极光渐变 + 上下明暗微调
          const tSpan = Math.min(0.999, Math.max(0, (pt.nx - 0.12) / 0.76)) * (rainbowStops.length - 1);
          const seg = Math.floor(tSpan);
          const frac = tSpan - seg;
          c = lerpRgb(rainbowStops[seg], rainbowStops[seg + 1], frac);
        }
        writeColor(colors, i, c, 0.04);
        sizes[i] = isSingleDigit ? 0.84 : 0.78;
      } else {
        const theta = Math.random() * Math.PI * 2;
        const rad = 1.55 + Math.random() * 2.25;
        positions[i3] = Math.cos(theta) * rad;
        positions[i3 + 1] = (Math.random() - 0.5) * 3.3;
        positions[i3 + 2] = Math.sin(theta) * rad * 0.45 - 0.55;
        writeColor(colors, i, outerConfetti[i % outerConfetti.length], 0.06);
        sizes[i] = 0.6 + Math.random() * 0.78;
      }
      meta[i] = { normY: 0, layer: null, candleIndex: -1, shadeFactor: 1 };
    }

    return { positions, colors, sizes, meta };
  }

  function buildShapeByKey(key) {
    if (key === "galaxy") return buildGalaxyShape();
    if (key === "cake") return buildCakeShape();
    if (key === "rose") return buildRoseShape();
    if (key === "name") return buildNameShape(CFG.friendName || "小星");
    if (key === "greet") return buildTextShape(CFG.particleGreeting || "生日快乐");
    return buildTextShape(key);
  }

  function yieldToMain() {
    if (window.scheduler && typeof window.scheduler.yield === "function") {
      return window.scheduler.yield();
    }
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  async function preloadShapes() {
    const keys = ["3", "2", "1", "greet", "cake", "rose", "name"];
    for (const k of keys) {
      if (!shapeCache[k]) {
        shapeCache[k] = buildShapeByKey(k);
        await yieldToMain();
      }
    }
    ui.loadingText.classList.add("hidden");
    // 粒子预生成结束后立即在后台静默预热 MediaPipe 手势模型，缩短点击开启后的等待时间
    prewarmMediaPipeHands();
  }

  function transitionTo(key, impulse = 0.14) {
    if (!shapeCache[key]) {
      shapeCache[key] = buildShapeByKey(key);
    }
    const target = shapeCache[key];
    activeShape = key;
    const isCountdownKey = key === "3" || key === "2" || key === "1" || key === "greet";
    morphCurl = isCountdownKey ? 0.14 : Math.min(1.2, 0.75 + impulse);

    targetPos.set(target.positions);
    targetCol.set(target.colors);
    targetSizes.set(target.sizes);
    particleMeta = target.meta;

    const kickScale = isCountdownKey ? 0.02 : impulse;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      if (isCountdownKey) {
        velocities[i3] *= 0.25;
        velocities[i3 + 1] *= 0.25;
        velocities[i3 + 2] *= 0.25;
      }
      velocities[i3] += (Math.random() - 0.5) * kickScale;
      velocities[i3 + 1] += (Math.random() - 0.5) * kickScale;
      velocities[i3 + 2] += (Math.random() - 0.5) * kickScale;
    }

    const isTextShape = key === "name" || key === "greet" || key === "3" || key === "2" || key === "1";
    autoRotateSpeed = isTextShape ? 0.0 : 0.16;
    if (isTextShape) {
      targetRotY = 0;
      targetRotX = 0;
    } else if (key === "rose") {
      targetRotX = 0.24;
    } else {
      targetRotX = 0;
    }
    if (particleSystem?.material?.uniforms?.uIsCakeShape) {
      particleSystem.material.uniforms.uIsCakeShape.value = key === "cake" ? 1 : 0;
    }
  }

  function spawnThreeBurst(clientX, clientY, customCount = 135) {
    if (!renderer || !camera) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);

    const origin = new THREE.Vector3(ndcX, ndcY, 0.35).unproject(camera);
    const dir = origin.sub(camera.position).normalize();
    const center = camera.position.clone().add(dir.multiplyScalar(camera.position.z - 0.35));

    const count = customCount;
    const palette3d = [
      [1.0, 0.82, 0.28],
      [1.0, 0.34, 0.64],
      [0.34, 0.88, 1.0],
      [0.78, 0.52, 1.0],
      [1.0, 0.96, 0.88],
    ];

    for (let i = 0; i < count; i++) {
      if (burstPool.length >= MAX_BURST_POINTS) {
        burstPool.shift();
      }
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 1.05 + Math.random() * 2.6;
      const c = palette3d[i % palette3d.length];
      burstPool.push({
        x: center.x,
        y: center.y,
        z: center.z,
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.sin(phi) * Math.sin(theta) * speed + 0.45,
        vz: Math.cos(phi) * speed * 0.65,
        life: 0,
        maxLife: 1.15 + Math.random() * 0.7,
        r: c[0],
        g: c[1],
        b: c[2],
      });
    }
  }

  function updateThreeBursts(dt) {
    if (!burstGeometry || burstPool.length === 0) return;

    for (let i = burstPool.length - 1; i >= 0; i--) {
      const p = burstPool[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        const lastIdx = burstPool.length - 1;
        if (i !== lastIdx) burstPool[i] = burstPool[lastIdx];
        burstPool.pop();
        continue;
      }
      p.vy -= 1.25 * dt;
      p.vx *= 0.982;
      p.vz *= 0.982;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    const activeCount = Math.min(burstPool.length, MAX_BURST_POINTS);
    for (let i = 0; i < activeCount; i++) {
      const i3 = i * 3;
      const p = burstPool[i];
      const fade = 1 - p.life / p.maxLife;
      burstPositions[i3] = p.x;
      burstPositions[i3 + 1] = p.y;
      burstPositions[i3 + 2] = p.z;
      burstColors[i3] = p.r * fade;
      burstColors[i3 + 1] = p.g * fade;
      burstColors[i3 + 2] = p.b * fade;
    }

    burstGeometry.setDrawRange(0, activeCount);
    if (activeCount > 0) {
      burstGeometry.attributes.position.needsUpdate = true;
      burstGeometry.attributes.color.needsUpdate = true;
    }
  }

  // --- 2D 特效画布（魔法棒光轨 + 多波次物理拖尾动态烟花秀）---
  const FIREWORK_THEMES = [
    ["#ffd166", "#ff69b4", "#fff3db"],
    ["#38bdf8", "#a855f7", "#fef08a"],
    ["#fb7185", "#fda4af", "#fde68a"],
    ["#34d399", "#38bdf8", "#f472b6"],
    ["#f59e0b", "#fde047", "#fffbeb"],
  ];

  function createStreak(x, y, vx, vy, opts) {
    const cap = opts.maxTrail || 9;
    const px = new Float32Array(cap);
    const py = new Float32Array(cap);
    px[0] = x;
    py[0] = y;
    return {
      x,
      y,
      vx,
      vy,
      px,
      py,
      head: 0,
      count: 1,
      cap,
      gravity: opts.gravity ?? 0.08,
      drag: opts.drag ?? 0.96,
      alpha: 1,
      decay: opts.decay ?? 0.012,
      width: opts.width ?? 2.8,
      color: opts.color || "#ffd166",
      twinkle: !!opts.twinkle,
      crackle: !!opts.crackle,
      crackled: false,
    };
  }

  function explodeFireworkShell(x, y, shellType = "chrysanthemum", colors = FIREWORK_THEMES[0]) {
    if (REDUCED_MOTION) {
      spawnBurst(x, y, 16, colors);
      return;
    }
    const maxAllowed = IS_MOBILE ? 460 : 720;
    if (fxStreaks.length > maxAllowed) {
      fxStreaks.splice(0, fxStreaks.length - maxAllowed);
    }

    // 同步触发轻量 3D Bloom 散射火花与预烘焙夜空爆闪光晕
    spawnThreeBurst(x, y, IS_MOBILE ? 56 : 92);
    fxFlashes.push({
      x,
      y,
      r: 16,
      maxR: shellType === "heart" ? 104 : 86,
      alpha: 0.72,
    });
    spawnBurst(x, y, IS_MOBILE ? 14 : 20, ["#ffffff", colors[0] || "#ffd166", colors[1] || "#ff69b4"]);

    if (shellType === "heart") {
      const count = IS_MOBILE ? 48 : 64;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const sp = 0.44;
        fxStreaks.push(
          createStreak(x, y, hx * sp + (Math.random() - 0.5) * 0.25, hy * sp + (Math.random() - 0.5) * 0.25, {
            maxTrail: 8,
            gravity: 0.048,
            drag: 0.955,
            decay: 0.0125 + Math.random() * 0.005,
            width: 3.1,
            color: i % 2 === 0 ? "#ff69b4" : "#ffd166",
            twinkle: true,
          })
        );
      }
      return;
    }

    if (shellType === "willow") {
      const count = IS_MOBILE ? 46 : 64;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
        const speed = 5.4 + Math.random() * 2.9;
        fxStreaks.push(
          createStreak(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 0.5, {
            maxTrail: 12,
            gravity: 0.135,
            drag: 0.966,
            decay: 0.009 + Math.random() * 0.004,
            width: 2.8,
            color: i % 3 === 0 ? "#fff3db" : "#fbbf24",
            twinkle: Math.random() < 0.55,
          })
        );
      }
      return;
    }

    if (shellType === "double") {
      const outerCount = IS_MOBILE ? 48 : 66;
      for (let i = 0; i < outerCount; i++) {
        const angle = (i / outerCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.06;
        const speed = 7.4 + Math.random() * 2.1;
        fxStreaks.push(
          createStreak(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, {
            maxTrail: 9,
            gravity: 0.078,
            drag: 0.96,
            decay: 0.0115 + Math.random() * 0.005,
            width: 3.0,
            color: colors[i % 2],
            twinkle: true,
            crackle: i % 8 === 0,
          })
        );
      }
      const innerCount = IS_MOBILE ? 24 : 32;
      for (let i = 0; i < innerCount; i++) {
        const angle = (i / innerCount) * Math.PI * 2;
        const speed = 4.1 + Math.random() * 0.9;
        fxStreaks.push(
          createStreak(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, {
            maxTrail: 7,
            gravity: 0.065,
            drag: 0.955,
            decay: 0.0165 + Math.random() * 0.005,
            width: 2.5,
            color: colors[2] || "#fff3db",
            twinkle: true,
          })
        );
      }
      return;
    }

    // 菊花 / 闪烁星芒（带内部柔花蕊层）
    const isStrobe = shellType === "strobe";
    const count = IS_MOBILE ? 54 : 74;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.07;
      const isInner = i % 3 === 0;
      const speed = (isInner ? 4.4 : 7.8) * (0.84 + Math.random() * 0.28);
      fxStreaks.push(
        createStreak(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, {
          maxTrail: isInner ? 6 : 10,
          gravity: 0.082,
          drag: 0.962,
          decay: 0.0115 + Math.random() * 0.006,
          width: isInner ? 2.3 : 3.1,
          color: colors[i % colors.length],
          twinkle: isStrobe || Math.random() < 0.75,
          crackle: isStrobe && i % 6 === 0,
        })
      );
    }
  }

  function launchRocket(targetX, targetY, shellType, colors) {
    if (REDUCED_MOTION) {
      explodeFireworkShell(targetX, targetY, shellType, colors);
      return;
    }
    const startX = targetX + (Math.random() - 0.5) * 80;
    const startY = window.innerHeight + 10;
    const flightFrames = 19 + Math.random() * 7;
    const gravity = 0.25;
    const vx = (targetX - startX) / flightFrames;
    const vy = (targetY - startY - 0.5 * gravity * flightFrames * flightFrames) / flightFrames;
    fxRockets.push({
      x: startX,
      y: startY,
      trail: [{ x: startX, y: startY }],
      vx,
      vy,
      gravity,
      targetY,
      shellType,
      colors,
    });
  }

  function launchFireworkShow(waves = 9) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const schedule = [
      { delay: 0, x: 0.22, y: 0.26, type: "chrysanthemum", col: FIREWORK_THEMES[0] },
      { delay: 90, x: 0.78, y: 0.27, type: "double", col: FIREWORK_THEMES[1] },
      { delay: 240, x: 0.5, y: 0.2, type: "heart", col: FIREWORK_THEMES[2] },
      { delay: 440, x: 0.28, y: 0.34, type: "willow", col: FIREWORK_THEMES[4] },
      { delay: 620, x: 0.72, y: 0.31, type: "strobe", col: FIREWORK_THEMES[3] },
      { delay: 840, x: 0.38, y: 0.22, type: "double", col: FIREWORK_THEMES[0] },
      { delay: 1060, x: 0.64, y: 0.24, type: "chrysanthemum", col: FIREWORK_THEMES[1] },
      { delay: 1320, x: 0.5, y: 0.18, type: "willow", col: FIREWORK_THEMES[4] },
      { delay: 1580, x: 0.25, y: 0.24, type: "heart", col: FIREWORK_THEMES[2] },
      { delay: 1840, x: 0.74, y: 0.23, type: "strobe", col: FIREWORK_THEMES[3] },
    ];
    const limit = REDUCED_MOTION ? Math.min(2, waves) : Math.min(schedule.length, Math.max(1, waves));
    for (let k = 0; k < limit; k++) {
      const item = schedule[k];
      setTimeout(() => {
        const tx = w * (item.x + (Math.random() - 0.5) * 0.08);
        const ty = h * (item.y + (Math.random() - 0.5) * 0.05);
        launchRocket(tx, ty, item.type, item.col);
      }, item.delay);
    }
  }

  function spawnBurst(x, y, count = 28, palette = ["#ff69b4", "#ffd166", "#a855f7", "#ffffff", "#60a5fa"]) {
    const actualCount = REDUCED_MOTION ? Math.min(10, count) : count;
    for (let i = 0; i < actualCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 5.2;
      fxParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.0,
        size: 2 + Math.random() * 3.5,
        alpha: 1,
        decay: 0.015 + Math.random() * 0.018,
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
  }

  function addWandSpark(x, y) {
    wandTrail.push({ x, y, life: 1 });
    if (wandTrail.length > 24) wandTrail.shift();
    if (!REDUCED_MOTION && Math.random() < 0.45) {
      fxParticles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -0.6 - Math.random() * 1.4,
        size: 1.5 + Math.random() * 2.5,
        alpha: 0.95,
        decay: 0.035,
        color: Math.random() > 0.4 ? "#ffd166" : "#ff85c0",
      });
    }
  }

  function traceRingSegment(ctx, s, startOffset, endOffset) {
    const startIdx = (s.head - s.count + 1 + startOffset + s.cap) % s.cap;
    ctx.moveTo(s.px[startIdx], s.py[startIdx]);
    for (let k = startOffset + 1; k <= endOffset; k++) {
      const idx = (s.head - s.count + 1 + k + s.cap) % s.cap;
      ctx.lineTo(s.px[idx], s.py[idx]);
    }
  }

  function renderFxCanvas(dt = 0.016) {
    const hasWork =
      wandTrail.length > 0 ||
      fxFlashes.length > 0 ||
      fxRockets.length > 0 ||
      fxStreaks.length > 0 ||
      fxParticles.length > 0 ||
      handPointer.active ||
      (isFistCharging && fistChargePower > 0.05);

    if (!hasWork) {
      if (fxHasDrawn) {
        fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        fxHasDrawn = false;
      }
      return;
    }

    fxHasDrawn = true;
    fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const step = Math.min(2.2, Math.max(0.4, (dt || 0.016) * 60));

    // 魔法光杖拖尾（使用预烘焙精灵贴图，零每帧渐变分配）
    if (wandTrail.length > 0) {
      const wandSprite = getFxWandSprite();
      for (let i = wandTrail.length - 1; i >= 0; i--) {
        const pt = wandTrail[i];
        pt.life -= 0.045 * step;
        if (pt.life <= 0) {
          wandTrail.splice(i, 1);
          continue;
        }
        const rad = (4 + pt.life * 8) * 1.8;
        fxCtx.globalAlpha = pt.life * 0.9;
        fxCtx.drawImage(wandSprite, pt.x - rad, pt.y - rad, rad * 2, rad * 2);
      }
      fxCtx.globalAlpha = 1;
    }

    // 食指实时魔法光标环
    if (handPointer.active) {
      fxCtx.save();
      fxCtx.strokeStyle = currentGesture === "PINCH" ? "#ffd166" : "rgba(255, 182, 193, 0.9)";
      fxCtx.lineWidth = 2.2;
      fxCtx.beginPath();
      fxCtx.arc(handPointer.x, handPointer.y, currentGesture === "PINCH" ? 11 : 16, 0, Math.PI * 2);
      fxCtx.stroke();
      fxCtx.restore();
    }

    // 握拳聚能光圈
    if (isFistCharging && fistChargePower > 0.05) {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const radius = 26 + (1 - fistChargePower) * 70;
      fxCtx.save();
      fxCtx.strokeStyle = `rgba(255, 209, 102, ${0.35 + fistChargePower * 0.6})`;
      fxCtx.lineWidth = 3;
      fxCtx.beginPath();
      fxCtx.arc(cx, cy, radius, 0, Math.PI * 2 * fistChargePower);
      fxCtx.stroke();
      fxCtx.restore();
    }

    // 加色混合层：按颜色批处理路径，将手机端每帧绘制调用从数千次降至数十次
    fxCtx.save();
    fxCtx.globalCompositeOperation = "lighter";
    fxCtx.lineCap = "round";
    fxCtx.lineJoin = "round";

    // 1. 烟花爆心瞬时夜空照明光晕（预烘焙贴图 drawImage）
    if (fxFlashes.length > 0) {
      const flashSprite = getFxFlashSprite();
      for (let i = fxFlashes.length - 1; i >= 0; i--) {
        const fl = fxFlashes[i];
        fl.r += (fl.maxR - fl.r) * Math.min(1, 0.22 * step);
        fl.alpha -= 0.045 * step;
        if (fl.alpha <= 0) {
          fxFlashes.splice(i, 1);
          continue;
        }
        fxCtx.globalAlpha = fl.alpha;
        fxCtx.drawImage(flashSprite, fl.x - fl.r, fl.y - fl.r, fl.r * 2, fl.r * 2);
      }
    }

    // 2. 烟花升空火箭尾迹
    for (let i = fxRockets.length - 1; i >= 0; i--) {
      const rk = fxRockets[i];
      rk.x += rk.vx * step;
      rk.y += rk.vy * step + 0.5 * rk.gravity * step * step;
      rk.vy += rk.gravity * step;
      rk.trail.push({ x: rk.x, y: rk.y });
      if (rk.trail.length > 9) rk.trail.shift();

      if (rk.trail.length >= 2) {
        fxCtx.globalAlpha = 0.85;
        fxCtx.strokeStyle = rk.colors[0] || "#ffd166";
        fxCtx.lineWidth = 3.2;
        fxCtx.beginPath();
        fxCtx.moveTo(rk.trail[0].x, rk.trail[0].y);
        for (let j = 1; j < rk.trail.length; j++) {
          fxCtx.lineTo(rk.trail[j].x, rk.trail[j].y);
        }
        fxCtx.stroke();
      }

      fxCtx.globalAlpha = 1;
      fxCtx.fillStyle = "#fffef5";
      fxCtx.beginPath();
      fxCtx.arc(rk.x, rk.y, 2.6, 0, Math.PI * 2);
      fxCtx.fill();

      if (Math.random() < 0.7 && fxParticles.length < 180) {
        fxParticles.push({
          x: rk.x + (Math.random() - 0.5) * 3,
          y: rk.y + 4,
          vx: (Math.random() - 0.5) * 1.1,
          vy: 0.7 + Math.random() * 1.3,
          size: 1.6,
          alpha: 0.9,
          decay: 0.06,
          color: "#fde68a",
        });
      }

      if (rk.vy >= -0.8 || rk.y <= rk.targetY) {
        explodeFireworkShell(rk.x, rk.y, rk.shellType, rk.colors);
        fxRockets.splice(i, 1);
      }
    }

    // 3. 按颜色批处理彗星长拖尾（每色仅 2-3 次 stroke 调用，彻底消除 120Hz 高刷手机掉帧）
    if (fxStreaks.length > 0) {
      fxColorBuckets.forEach((arr) => {
        arr.length = 0;
      });
      for (let i = fxStreaks.length - 1; i >= 0; i--) {
        const s = fxStreaks[i];
        const dragPow = step === 1 ? s.drag : Math.pow(s.drag, step);
        s.vx *= dragPow;
        s.vy = s.vy * dragPow + s.gravity * step;
        s.x += s.vx * step;
        s.y += s.vy * step;
        s.head = (s.head + 1) % s.cap;
        s.px[s.head] = s.x;
        s.py[s.head] = s.y;
        if (s.count < s.cap) s.count++;

        s.alpha -= s.decay * step;
        if (s.crackle && !s.crackled && s.alpha < 0.36 && fxParticles.length < 180) {
          s.crackled = true;
          spawnBurst(s.x, s.y, 4, ["#ffffff", "#fde68a", s.color]);
        }
        if (s.alpha <= 0) {
          const lastIdx = fxStreaks.length - 1;
          if (i !== lastIdx) fxStreaks[i] = fxStreaks[lastIdx];
          fxStreaks.pop();
          continue;
        }
        let bucket = fxColorBuckets.get(s.color);
        if (!bucket) {
          bucket = [];
          fxColorBuckets.set(s.color, bucket);
        }
        bucket.push(s);
      }

      // 分层批量绘制各色拖尾（外尾段柔光 + 前端亮段）
      fxColorBuckets.forEach((list, color) => {
        if (list.length === 0) return;
        fxCtx.strokeStyle = color;

        // 柔光全段尾迹
        fxCtx.globalAlpha = 0.42;
        fxCtx.lineWidth = 2.0;
        fxCtx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (s.count >= 2 && s.alpha > 0.14) {
            traceRingSegment(fxCtx, s, 0, s.count - 1);
          }
        }
        fxCtx.stroke();

        // 明亮前半段流光
        fxCtx.globalAlpha = 0.84;
        fxCtx.lineWidth = 3.0;
        fxCtx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (s.count >= 3 && s.alpha > 0.32) {
            const mid = s.count >> 1;
            traceRingSegment(fxCtx, s, mid, s.count - 1);
          }
        }
        fxCtx.stroke();
      });

      // 批量绘制所有炽白闪烁星头
      fxCtx.fillStyle = "#fffdf6";
      fxCtx.globalAlpha = 0.92;
      fxCtx.beginPath();
      for (let i = 0; i < fxStreaks.length; i++) {
        const s = fxStreaks[i];
        if (s.alpha < 0.2) continue;
        if (s.twinkle && s.alpha < 0.62 && Math.sin(s.alpha * 48) < -0.15) continue;
        const r = Math.max(1.1, s.width * 0.5 * s.alpha);
        fxCtx.moveTo(s.x + r, s.y);
        fxCtx.arc(s.x, s.y, r, 0, Math.PI * 2);
      }
      fxCtx.fill();
    }

    // 4. 烟花火花粒子（按颜色批处理 fill）
    if (fxParticles.length > 0) {
      fxParticleBuckets.forEach((arr) => {
        arr.length = 0;
      });
      for (let i = fxParticles.length - 1; i >= 0; i--) {
        const p = fxParticles[i];
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.vy += 0.06 * step;
        p.alpha -= p.decay * step;
        if (p.alpha <= 0) {
          const lastIdx = fxParticles.length - 1;
          if (i !== lastIdx) fxParticles[i] = fxParticles[lastIdx];
          fxParticles.pop();
          continue;
        }
        let pb = fxParticleBuckets.get(p.color);
        if (!pb) {
          pb = [];
          fxParticleBuckets.set(p.color, pb);
        }
        pb.push(p);
      }

      fxParticleBuckets.forEach((list, color) => {
        if (list.length === 0) return;
        fxCtx.fillStyle = color;
        fxCtx.globalAlpha = 0.85;
        fxCtx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const r = Math.max(0.9, p.size * (0.4 + p.alpha * 0.6));
          fxCtx.moveTo(p.x + r, p.y);
          fxCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
        }
        fxCtx.fill();
      });
    }
    fxCtx.restore();
    fxCtx.globalAlpha = 1;
  }

  // --- 3D 粒子主更新循环（弹簧物理 + Curl 流场 + 烛火 + 螺旋显现）---
  const tempColorA = new THREE.Color();
  const tempColorB = new THREE.Color(0xfde68a);
  const tempColorFist = new THREE.Color(0xffd166);

  function updateParticles(dt) {
    if (!particleSystem) return;
    const safeDt = Math.min(dt || 0.016, 0.05);
    simTime += safeDt;

    const uniforms = particleSystem.material.uniforms;
    uniforms.uTime.value = simTime;

    targetCollapse = isFistCharging ? fistChargePower : 0;
    currentCollapse += (targetCollapse - currentCollapse) * Math.min(1, safeDt * 5.0);
    const curlDecay = currentState === STATE.COUNTDOWN ? 1.55 : 0.85;
    morphCurl = Math.max(0, morphCurl - safeDt * curlDecay);

    uniforms.uCollapse.value = currentCollapse;
    uniforms.uMorphCurl.value = morphCurl;

    if (cakeRevealing) {
      const elapsed = performance.now() - cakeRevealStart;
      cakeRevealProgress = Math.min(1, elapsed / CAKE_REVEAL_DURATION);
      if (cakeRevealProgress >= 1) {
        cakeRevealing = false;
        showWhisper("☝️ 用食指隔空划过，或直接在蛋糕顶部划动，点亮 3 支蜡烛吧！", 4800);
      }
    }

    const blowInfluence = blowProgress / 100;
    let musicBeat = 0;
    if (analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      let bass = 0;
      for (let i = 0; i < 12; i++) bass += freqData[i];
      musicBeat = bass / (12 * 255);
    }

    // 弹簧物理参数 & 插值（倒计时阶段加快聚拢锁定，让数字更快完整展现并保持清晰停留）
    const isCountdown = currentState === STATE.COUNTDOWN;
    const stiffness = isFistCharging ? 16.0 : isCountdown ? (activeShape === "3" ? 48.0 : 34.0) : 13.5;
    const damping = isCountdown ? 0.74 : 0.84;
    const colorLerp = Math.min(1, safeDt * (isCountdown ? 11.0 : 4.5));
    const flameLerp = Math.min(1, safeDt * 4.5);
    const posStep = safeDt * (isCountdown ? (activeShape === "3" ? 3.1 : 2.65) : 2.15);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const m = particleMeta[i];
      let tx = targetPos[i3];
      let ty = targetPos[i3 + 1];
      let tz = targetPos[i3 + 2];

      let cr = targetCol[i3];
      let cg = targetCol[i3 + 1];
      let cb = targetCol[i3 + 2];

      // 仅当用户在右上角调色盘修改过配色时，实时覆盖蛋糕主层颜色
      if (cakeThemeOverridden && activeShape === "cake" && m && m.layer) {
        if (m.layer === "bottom") {
          tempColorA
            .set(CAKE_THEME.bottom)
            .offsetHSL(-0.025 * (1 - m.shadeFactor), 0.08, (m.shadeFactor - 0.88) * 0.24);
          cr = tempColorA.r;
          cg = tempColorA.g;
          cb = tempColorA.b;
        } else if (m.layer === "top") {
          tempColorA
            .set(CAKE_THEME.top)
            .offsetHSL(-0.025 * (1 - m.shadeFactor), 0.08, (m.shadeFactor - 0.88) * 0.22);
          cr = tempColorA.r;
          cg = tempColorA.g;
          cb = tempColorA.b;
        } else if (m.layer === "cream") {
          tempColorA.set(CAKE_THEME.cream);
          cr = tempColorA.r;
          cg = tempColorA.g;
          cb = tempColorA.b;
        }
      }

      // 倒计时后：蛋糕从下往上螺旋生长动画
      let revealHidden = false;
      let revealBoost = 1;
      if (cakeRevealing && activeShape === "cake" && m) {
        if (m.normY > cakeRevealProgress) {
          revealHidden = true;
          ty = -1.85;
        } else {
          const distFromFront = cakeRevealProgress - m.normY;
          if (distFromFront < 0.14) {
            const localT = distFromFront / 0.14;
            const swirl = (1 - localT) * 1.1;
            const cosS = Math.cos(swirl);
            const sinS = Math.sin(swirl);
            const sx = tx * (1 + (1 - localT) * 0.35);
            const sz = tz * (1 + (1 - localT) * 0.35);
            tx = sx * cosS - sz * sinS;
            tz = sx * sinS + sz * cosS;
            const k = (1 - localT) * 0.72;
            cr += (tempColorB.r - cr) * k;
            cg += (tempColorB.g - cg) * k;
            cb += (tempColorB.b - cb) * k;
            revealBoost = 1 + (1 - localT) * 0.5;
          }
        }
      }

      if (isFistCharging && fistChargePower > 0.05) {
        const k = fistChargePower * 0.4;
        cr += (tempColorFist.r - cr) * k;
        cg += (tempColorFist.g - cg) * k;
        cb += (tempColorFist.b - cb) * k;
      }

      // 烛火状态控制（每支蜡烛独立点亮、吹气飘散）
      let desiredSize = targetSizes[i] * (1 + musicBeat * 0.22) * revealBoost;
      if (revealHidden) {
        desiredSize = 0;
      } else if (i >= BODY_PARTICLE_COUNT && activeShape === "cake") {
        const cIdx = m ? m.candleIndex : -1;
        const isLit = cIdx >= 0 && litCandles[cIdx];
        let targetLit = 0;
        if (currentState === STATE.SURPRISE || currentState === STATE.CELEBRATION) {
          targetLit = 0;
          desiredSize = 0;
        } else if (isLit || currentState === STATE.BLOWING) {
          targetLit = Math.max(0, 1 - blowInfluence);
          if (blowInfluence > 0.05) {
            ty += blowInfluence * 1.65;
            tx += (Math.random() - 0.5) * blowInfluence * 0.55;
            cr += (0.9 - cr) * 0.25;
            cg += (0.92 - cg) * 0.25;
            cb += (0.96 - cb) * 0.25;
          }
        } else {
          targetLit = 0;
          desiredSize *= 0.55;
        }
        currentFlameLit[i] += (targetLit - currentFlameLit[i]) * flameLerp;
      }

      const ax = (tx - currentPos[i3]) * stiffness;
      const ay = (ty - currentPos[i3 + 1]) * stiffness;
      const az = (tz - currentPos[i3 + 2]) * stiffness;

      velocities[i3] = (velocities[i3] + ax * safeDt) * damping;
      velocities[i3 + 1] = (velocities[i3 + 1] + ay * safeDt) * damping;
      velocities[i3 + 2] = (velocities[i3 + 2] + az * safeDt) * damping;

      currentPos[i3] += velocities[i3] * posStep;
      currentPos[i3 + 1] += velocities[i3 + 1] * posStep;
      currentPos[i3 + 2] += velocities[i3 + 2] * posStep;

      currentCol[i3] += (cr - currentCol[i3]) * colorLerp;
      currentCol[i3 + 1] += (cg - currentCol[i3 + 1]) * colorLerp;
      currentCol[i3 + 2] += (cb - currentCol[i3 + 2]) * colorLerp;

      currentSizes[i] += (desiredSize - currentSizes[i]) * (revealHidden ? 0.35 : colorLerp);
    }

    const attrs = particleSystem.geometry.attributes;
    attrs.position.needsUpdate = true;
    attrs.color.needsUpdate = true;
    attrs.aSize.needsUpdate = true;
    attrs.aFlameLit.needsUpdate = true;

    // 优雅旋转舞台
    const isTextView =
      activeShape === "name" || activeShape === "greet" || activeShape === "3" || activeShape === "2" || activeShape === "1";

    if (cakeRevealing) {
      const ease = 1 - Math.pow(1 - cakeRevealProgress, 3);
      particleSystem.rotation.y = -Math.PI * 2.0 * (1 - ease);
      targetRotY = particleSystem.rotation.y;
    } else if (isTextView) {
      const swayY = Math.sin(simTime * 0.55) * 0.1;
      particleSystem.rotation.y += (swayY - particleSystem.rotation.y) * Math.min(1, safeDt * 4.5);
      particleSystem.rotation.x += (targetRotX * 0.35 - particleSystem.rotation.x) * Math.min(1, safeDt * 4.5);
    } else {
      if (!isDraggingCake) {
        rotationVelocity *= 0.94;
        targetRotY += safeDt * autoRotateSpeed + rotationVelocity;
      }
      particleSystem.rotation.y += (targetRotY - particleSystem.rotation.y) * Math.min(1, safeDt * 5.0);
      particleSystem.rotation.x += (targetRotX - particleSystem.rotation.x) * Math.min(1, safeDt * 5.0);
    }

    if (bgPoints) {
      bgPoints.rotation.y = simTime * 0.025;
      bgPoints.rotation.x = Math.sin(simTime * 0.08) * 0.05;
    }

    updateThreeBursts(safeDt);
  }

  // --- 悄悄话提示条 ---
  function showWhisper(text, duration = 4500) {
    if (!text) return;
    ui.whisperToast.textContent = text;
    ui.whisperToast.classList.add("show");
    if (whisperTimer) clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => {
      ui.whisperToast.classList.remove("show");
    }, duration);
  }

  function setStatus(text, color = "pink") {
    ui.statusText.textContent = text;
    const dotColors = {
      pink: "bg-pink-400 shadow-[0_0_8px_#ff69b4]",
      green: "bg-emerald-400 shadow-[0_0_8px_#34d399]",
      gold: "bg-amber-300 shadow-[0_0_8px_#fcd34d]",
    };
    ui.statusDot.className = `w-2 h-2 rounded-full ${dotColors[color] || dotColors.pink}`;
  }

  // --- 剧情流程推进 ---
  function enterAwakenStage() {
    currentState = STATE.AWAKEN;
    ui.startOverlay.classList.add("hidden");
    ui.uiLayer.classList.add("visible");
    ui.centerInstruction.classList.remove("hidden");
    ui.stageCtaWrap.classList.remove("hidden");
    ui.stageCtaBtn.textContent = "✨ 点击直接唤醒星海";

    if (cameraModeEnabled) {
      ui.camPreviewContainer.classList.remove("hidden");
      ui.handIcon.textContent = "✋";
      ui.instructionText.textContent = "张开手掌 唤醒星海";
      ui.subInstruction.textContent = "对着镜头举手，或长按屏幕聚能后松开";
      setStatus("等待手势唤醒...", "pink");
    } else {
      ui.handIcon.textContent = "✨";
      ui.instructionText.textContent = "长按屏幕聚拢星光";
      ui.subInstruction.textContent = "或点击下方按钮，开启你的生日魔法";
      setStatus("触屏魔法模式", "pink");
    }

    if (autoAwakenTimer) clearInterval(autoAwakenTimer);
    if (modelWaitFallbackTimer) {
      clearTimeout(modelWaitFallbackTimer);
      modelWaitFallbackTimer = null;
    }
    ui.autoCountdownText.classList.remove("hidden");

    const startAwakenFallbackCountdown = () => {
      if (currentState !== STATE.AWAKEN || autoAwakenTimer) return;
      if (modelWaitFallbackTimer) {
        clearTimeout(modelWaitFallbackTimer);
        modelWaitFallbackTimer = null;
      }
      let sec = 12;
      ui.autoCountdownText.textContent = `${sec} 秒后自动开启魔法...`;
      autoAwakenTimer = setInterval(() => {
        sec--;
        if (sec > 0) {
          ui.autoCountdownText.textContent = `${sec} 秒后自动开启魔法...`;
        } else {
          clearInterval(autoAwakenTimer);
          autoAwakenTimer = null;
          if (currentState === STATE.AWAKEN) startCountdownSequence();
        }
      }, 1000);
    };

    if (!cameraModeEnabled || handsModelState === "ready" || handsModelState === "failed") {
      startAwakenFallbackCountdown();
    } else {
      ui.autoCountdownText.textContent = "⏳ 正在准备手势识别模型，就绪后即可张手唤醒...";
      onHandsReadyHook = () => {
        onHandsReadyHook = null;
        startAwakenFallbackCountdown();
      };
      modelWaitFallbackTimer = setTimeout(() => {
        onHandsReadyHook = null;
        startAwakenFallbackCountdown();
      }, 15000);
    }
  }

  function startCountdownSequence() {
    if (currentState !== STATE.AWAKEN) return;
    onHandsReadyHook = null;
    if (modelWaitFallbackTimer) {
      clearTimeout(modelWaitFallbackTimer);
      modelWaitFallbackTimer = null;
    }
    if (autoAwakenTimer) {
      clearInterval(autoAwakenTimer);
      autoAwakenTimer = null;
    }
    currentState = STATE.COUNTDOWN;
    ui.autoCountdownText.classList.add("hidden");
    ui.stageCtaWrap.classList.add("hidden");
    ui.centerInstruction.classList.add("hidden");
    setStatus("星海已唤醒 ✨", "green");
    showWhisper(CFG.stageMessages?.awaken, 4200);
    spawnBurst(window.innerWidth / 2, window.innerHeight / 2, 34);

    transitionTo("3", 0.02);
    setTimeout(() => {
      if (currentState !== STATE.COUNTDOWN) return;
      transitionTo("2", 0.02);
    }, 2000);
    setTimeout(() => {
      if (currentState !== STATE.COUNTDOWN) return;
      transitionTo("1", 0.02);
    }, 3550);
    setTimeout(() => {
      if (currentState !== STATE.COUNTDOWN) return;
      transitionTo("greet", 0.03);
      spawnBurst(window.innerWidth * 0.35, window.innerHeight * 0.4, 24);
      spawnBurst(window.innerWidth * 0.65, window.innerHeight * 0.4, 24);
    }, 5100);
    setTimeout(() => {
      if (currentState !== STATE.COUNTDOWN) return;
      enterLightingStage();
    }, 7300);
  }

  function enterLightingStage() {
    currentState = STATE.LIGHTING;
    litCandles = [false, false, false];
    candleLitOrder = 0;
    ui.candleDots.forEach((d) => d.classList.remove("lit"));

    transitionTo("cake", 0.24);
    if (!REDUCED_MOTION) {
      cakeRevealing = true;
      cakeRevealStart = performance.now();
      cakeRevealProgress = 0;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        currentPos[i3] = targetPos[i3] * 0.6;
        currentPos[i3 + 1] = -1.85;
        currentPos[i3 + 2] = targetPos[i3 + 2] * 0.6;
        velocities[i3] = 0;
        velocities[i3 + 1] = 0;
        velocities[i3 + 2] = 0;
      }
    } else {
      cakeRevealing = false;
      cakeRevealProgress = 1;
    }

    ui.topBanner.classList.remove("hidden");
    ui.candleProgress.classList.remove("hidden");
    ui.stageCtaWrap.classList.remove("hidden");
    ui.stageCtaBtn.textContent = "🕯️ 一键点亮剩余蜡烛";
    setStatus(cameraModeEnabled ? "✨ 蛋糕正在星光中缓缓凝聚..." : "✨ 蛋糕正在凝聚...", "gold");
    setTimeout(() => {
      if (currentState === STATE.LIGHTING) {
        setStatus(cameraModeEnabled ? "☝️ 伸食指或划屏点蜡烛" : "☝️ 划过蛋糕点亮蜡烛", "gold");
      }
    }, CAKE_REVEAL_DURATION);
  }

  function getCandleScreenPos(idx) {
    const cd = CANDLE_DEFS[idx];
    const v = new THREE.Vector3(cd.x, cd.tipY, cd.z);
    particleSystem.updateMatrixWorld();
    v.applyMatrix4(particleSystem.matrixWorld);
    v.project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  function checkCandleLightingAt(screenX, screenY) {
    if (currentState !== STATE.LIGHTING || (cakeRevealing && cakeRevealProgress < 0.85)) return;
    for (let i = 0; i < CANDLE_DEFS.length; i++) {
      if (litCandles[i]) continue;
      const pos = getCandleScreenPos(i);
      const dist = Math.hypot(screenX - pos.x, screenY - pos.y);
      // 手机端给予宽松的点火命中半径
      if (dist < (IS_MOBILE ? 64 : 52)) {
        lightSingleCandle(i, pos.x, pos.y);
      }
    }
  }

  function lightSingleCandle(idx, sx, sy) {
    if (litCandles[idx]) return;
    litCandles[idx] = true;
    candleLitOrder++;
    if (ui.candleDots[idx]) ui.candleDots[idx].classList.add("lit");

    const pos = sx !== undefined ? { x: sx, y: sy } : getCandleScreenPos(idx);
    spawnBurst(pos.x, pos.y, 26, ["#ffd166", "#ff9f1c", "#ffffff", "#ff69b4"]);

    const msgKeys = ["candleLit1", "candleLit2", "candleLit3"];
    const msg = CFG.stageMessages?.[msgKeys[candleLitOrder - 1]];
    if (msg) showWhisper(msg, 4600);

    if (litCandles.every(Boolean)) {
      ui.stageCtaWrap.classList.add("hidden");
      setTimeout(() => {
        if (currentState === STATE.LIGHTING) enterBlowingStage();
      }, 1400);
    }
  }

  function enterBlowingStage() {
    currentState = STATE.BLOWING;
    blowProgress = 0;
    ui.blowBar.style.width = "0%";
    ui.blowPanel.classList.add("active");
    ui.candleProgress.classList.add("hidden");
    setStatus("🌬️ 许愿并吹灭蜡烛", "gold");
    ui.blowHintText.textContent = analyser
      ? "🎤 闭眼许愿，对着麦克风吹气（也可长按按钮）"
      : "🌬️ 闭眼许愿，长按下方按钮吹灭蜡烛";
  }

  function triggerWishGranted() {
    if (currentState !== STATE.BLOWING) return;
    currentState = STATE.SURPRISE;
    ui.blowPanel.classList.remove("active");
    setStatus("愿望已达成 🎉", "green");
    showWhisper(CFG.stageMessages?.wishGranted, 4800);

    spawnBurst(window.innerWidth * 0.5, window.innerHeight * 0.42, 55);
    setTimeout(() => spawnBurst(window.innerWidth * 0.28, window.innerHeight * 0.35, 32), 260);
    setTimeout(() => spawnBurst(window.innerWidth * 0.72, window.innerHeight * 0.35, 32), 480);

    setTimeout(() => {
      ui.surpriseLayer.classList.add("active");
      ui.revealWrap.classList.remove("hidden");
      ui.flipCardContainer.classList.add("hidden");
      ui.revealGestureHint.style.display = cameraModeEnabled ? "block" : "none";
    }, 1100);
  }

  function openGiftEnvelope() {
    ui.revealWrap.classList.add("hidden");
    ui.flipCardContainer.classList.remove("hidden");
    ui.flipCardContainer.classList.remove("flipped");
  }

  function flipCardToBack() {
    ui.flipCardContainer.classList.add("flipped");
    currentCardPage = 0;
    renderCardPage(0);
  }

  function renderCardPage(pageIdx) {
    const pages = CFG.card?.pages || [];
    if (!pages.length) return;
    currentCardPage = Math.max(0, Math.min(pages.length - 1, pageIdx));
    const page = pages[currentCardPage];

    ui.cardPageIndicator.textContent = `${currentCardPage + 1} / ${pages.length}`;
    ui.cardPageBadge.textContent = page.badge || "💌";
    ui.cardPageTitle.textContent = page.title || "生日祝福";

    ui.prevPageBtn.style.visibility = currentCardPage > 0 ? "visible" : "hidden";
    const isLast = currentCardPage === pages.length - 1;
    ui.nextPageBtn.classList.toggle("hidden", isLast);
    ui.closeCardBtn.classList.toggle("hidden", !isLast);

    startTypewriter(page.lines || []);
  }

  function startTypewriter(lines) {
    if (typewriterTimeout) clearTimeout(typewriterTimeout);
    const box = ui.typewriterContainer;
    box.innerHTML = "";
    if (REDUCED_MOTION) {
      box.innerHTML = lines.map((l) => (l ? `<p>${escapeHtml(l)}</p>` : "<div class='h-2'></div>")).join("");
      return;
    }

    let lineIdx = 0;
    let charIdx = 0;
    let currentP = document.createElement("p");
    box.appendChild(currentP);

    function step() {
      if (lineIdx >= lines.length) return;
      const line = lines[lineIdx];
      if (!line) {
        const spacer = document.createElement("div");
        spacer.className = "h-2";
        box.appendChild(spacer);
        lineIdx++;
        charIdx = 0;
        currentP = document.createElement("p");
        box.appendChild(currentP);
        typewriterTimeout = setTimeout(step, 140);
        return;
      }

      if (charIdx < line.length) {
        currentP.textContent += line.charAt(charIdx);
        charIdx++;
        box.scrollTop = box.scrollHeight;
        typewriterTimeout = setTimeout(step, 34);
      } else {
        lineIdx++;
        charIdx = 0;
        if (lineIdx < lines.length) {
          currentP = document.createElement("p");
          box.appendChild(currentP);
        }
        typewriterTimeout = setTimeout(step, 200);
      }
    }
    step();
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  function closeCardToSandbox() {
    if (typewriterTimeout) clearTimeout(typewriterTimeout);
    ui.surpriseLayer.classList.remove("active");
    ui.floatingGiftBtn.classList.remove("hidden");
    ui.sandboxActions.classList.add("active");
    currentState = STATE.CELEBRATION;
    transitionTo("cake");
    setStatus(cameraModeEnabled ? "✨ 魔法沙盒：✊聚星 / ✋烟花 / ✌文字" : "✨ 自由玩法：拖拽蛋糕 / 戳破彩蛋", "green");
    spawnWishCapsules();
    showWhisper("🎁 周围飘浮着祝福小彩蛋，戳一戳或者比手势试试看！", 4800);
  }

  function spawnWishCapsules() {
    ui.wishCapsulesLayer.innerHTML = "";
    const wishes = CFG.floatingWishes || [];
    const positions = [
      { left: "8%", top: "24%" },
      { right: "8%", top: "28%" },
      { left: "10%", top: "62%" },
      { right: "10%", top: "58%" },
    ];
    wishes.slice(0, 4).forEach((msg, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wish-capsule animate-float-gentle";
      btn.style.animationDelay = `${i * 0.45}s`;
      Object.assign(btn.style, positions[i]);
      btn.innerHTML = `<span>✨</span><span>彩蛋 ${i + 1}</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const rect = btn.getBoundingClientRect();
        spawnBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 22);
        btn.classList.add("opened");
        showWhisper(msg, 5200);
      });
      ui.wishCapsulesLayer.appendChild(btn);
    });
  }

  function triggerMagicBurst(shapeKey = null, originX = null, originY = null) {
    const cx = originX ?? window.innerWidth * 0.5;
    const cy = originY ?? window.innerHeight * 0.45;
    spawnBurst(cx, cy, 52);
    spawnBurst(window.innerWidth * 0.5, window.innerHeight * 0.45, 42);
    spawnBurst(window.innerWidth * 0.25, window.innerHeight * 0.32, 26);
    spawnBurst(window.innerWidth * 0.75, window.innerHeight * 0.32, 26);
    spawnThreeBurst(cx, cy);

    // 3D 粒子向外径向炸开并伴随 Curl 流场旋涡聚合成目标形状
    morphCurl = 1.2;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const x = currentPos[i3];
      const y = currentPos[i3 + 1];
      const z = currentPos[i3 + 2];
      const len = Math.hypot(x, y, z) || 1;
      const kick = 1.4 + Math.random() * 1.8;
      velocities[i3] += (x / len) * kick;
      velocities[i3 + 1] += (y / len) * kick;
      velocities[i3 + 2] += (z / len) * kick;
    }

    if (shapeKey) {
      transitionTo(shapeKey, 0.45);
    }
  }

  // --- 手势识别核心（基于 MediaPipe Hands 21 关键点）---
  function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function classifyHandGesture(lm) {
    const wrist = lm[0];
    const palmScale = Math.max(0.05, dist2D(wrist, lm[9]));
    const indexUp = dist2D(wrist, lm[8]) > dist2D(wrist, lm[6]) * 1.1;
    const middleUp = dist2D(wrist, lm[12]) > dist2D(wrist, lm[10]) * 1.1;
    const ringUp = dist2D(wrist, lm[16]) > dist2D(wrist, lm[14]) * 1.1;
    const pinkyUp = dist2D(wrist, lm[20]) > dist2D(wrist, lm[18]) * 1.1;

    const upCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;
    const indexTightCurled = dist2D(wrist, lm[8]) <= dist2D(wrist, lm[6]) * 1.05;

    // 优先判断握拳：四指全部收拢（即使拇指贴在食指旁或略微张开也算握拳）
    if (upCount === 0 && indexTightCurled) return "FIST";

    const pinchDist = dist2D(lm[4], lm[8]);
    if (pinchDist < palmScale * 0.34 && (middleUp || ringUp || pinkyUp || !indexTightCurled)) {
      return "PINCH";
    }

    if (upCount === 0) return "FIST";
    if (indexUp && !middleUp && !ringUp && !pinkyUp) return "POINTING";
    if (indexUp && middleUp && !ringUp && !pinkyUp) return "VICTORY";
    if (upCount >= 3) return "OPEN_PALM";
    return "HAND";
  }

  function handleHandResults(results) {
    const outCanvas = document.getElementById("output_canvas");
    const ctx = outCanvas.getContext("2d");
    const video = document.querySelector(".input_video");
    ctx.clearRect(0, 0, outCanvas.width, outCanvas.height);
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      ctx.drawImage(video, 0, 0, outCanvas.width, outCanvas.height);
    }

    const hasHand = results.multiHandLandmarks && results.multiHandLandmarks.length > 0;
    if (!hasHand) {
      ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
      ui.camStatusText.textContent = "NO HAND";
      ui.camStatusText.className = "text-[9px] text-amber-200 font-mono";
      handPointer.active = false;
      isFistCharging = false;
      fistChargePower = 0;
      prevGesture = currentGesture;
      currentGesture = "NONE";
      ui.gestureBadge.textContent = "👋 等待手势";
      return;
    }

    const lm = results.multiHandLandmarks[0];
    if (typeof drawConnectors === "function" && typeof HAND_CONNECTIONS !== "undefined") {
      drawConnectors(ctx, lm, HAND_CONNECTIONS, { color: "#ff69b4", lineWidth: 2 });
    }

    ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]";
    ui.camStatusText.textContent = "LIVE";
    ui.camStatusText.className = "text-[9px] text-emerald-300 font-mono font-bold";

    prevGesture = currentGesture;
    currentGesture = classifyHandGesture(lm);

    const labels = {
      OPEN_PALM: "✋ 张开手掌",
      POINTING: "☝️ 魔法光杖",
      FIST: "✊ 星光聚能",
      PINCH: "👌 隔空捏合",
      VICTORY: "✌ 比耶彩蛋",
      HAND: "👋 手部追踪",
    };
    ui.gestureBadge.textContent = labels[currentGesture] || "👋 手部追踪";

    // 镜像映射到屏幕坐标（前摄自拍左右翻转）
    const tip = lm[8];
    const sx = (1 - tip.x) * window.innerWidth;
    const sy = tip.y * window.innerHeight;
    handPointer = { active: true, x: sx, y: sy };

    // 食指或张手移动产生星尘光轨
    if (currentGesture === "POINTING" || currentGesture === "OPEN_PALM") {
      addWandSpark(sx, sy);
    }

    const now = performance.now();
    const canFireDiscrete = now - lastGestureTriggerTime > 900;

    // 1. 唤醒阶段：张开手掌直接唤醒
    if (currentState === STATE.AWAKEN && (currentGesture === "OPEN_PALM" || currentGesture === "VICTORY")) {
      startCountdownSequence();
      lastGestureTriggerTime = now;
      return;
    }

    // 2. 点蜡烛阶段：食指划过蛋糕点亮蜡烛
    if (currentState === STATE.LIGHTING && (currentGesture === "POINTING" || currentGesture === "OPEN_PALM")) {
      checkCandleLightingAt(sx, sy);
    }

    // 3. 握拳蓄力 -> 张手爆发（允许中间 1~2 帧过渡手势，750ms 内张开手掌即刻触发）
    if (currentState === STATE.CELEBRATION || currentState === STATE.LIGHTING || currentState === STATE.BLOWING) {
      if (currentGesture === "FIST") {
        isFistCharging = true;
        fistChargePower = Math.min(1, fistChargePower + 0.14);
        peakFistCharge = Math.max(peakFistCharge, fistChargePower);
        lastFistTime = now;
      } else if (
        currentGesture === "OPEN_PALM" &&
        now - lastFistTime < 750 &&
        peakFistCharge >= 0.12 &&
        now - lastGestureTriggerTime > 650
      ) {
        isFistCharging = false;
        fistChargePower = 0;
        peakFistCharge = 0;
        lastFistTime = 0;
        lastGestureTriggerTime = now;

        if (currentState === STATE.CELEBRATION) {
          sandboxShapeIdx = (sandboxShapeIdx + 1) % 4;
          const nextShape = ["name", "rose", "greet", "cake"][sandboxShapeIdx];
          triggerMagicBurst(nextShape, sx, sy);
          const label =
            nextShape === "name"
              ? CFG.friendName || "你"
              : nextShape === "rose"
                ? "星光玫瑰"
                : nextShape === "greet"
                  ? CFG.particleGreeting || "生日快乐"
                  : "生日蛋糕";
          showWhisper(`✨ 星光绽放！为你聚成「${label}」`, 3200);
        } else {
          triggerMagicBurst(null, sx, sy);
          showWhisper("✨ 哇！星光在掌心绽放了~", 2800);
        }
      } else {
        isFistCharging = false;
        fistChargePower = Math.max(0, fistChargePower - 0.08);
        if (now - lastFistTime > 750) {
          peakFistCharge = 0;
        }
      }
    }

    // 4. 贺卡拆信阶段：捏合或比耶隔空打开卡片
    if (currentState === STATE.SURPRISE && canFireDiscrete && (currentGesture === "PINCH" || currentGesture === "VICTORY")) {
      if (!ui.revealWrap.classList.contains("hidden")) {
        openGiftEnvelope();
        lastGestureTriggerTime = now;
      } else if (!ui.flipCardContainer.classList.contains("flipped")) {
        flipCardToBack();
        lastGestureTriggerTime = now;
      }
    }

    // 5. 沙盒阶段：比耶在当前画面直接放满天绚丽烟花秀（保留当前蛋糕/玫瑰/名字），食指/捏合戳破彩蛋，掌心旋转
    if (currentState === STATE.CELEBRATION) {
      // 刚松开握拳的 500ms 过渡窗口内不误触比耶彩蛋，优先留给“张手绽放”
      if (currentGesture === "VICTORY" && canFireDiscrete && now - lastFistTime > 500) {
        launchFireworkShow(10);
        showWhisper("✌ 收到比耶！在当前画面为你放满天烟花秀 🎆✨", 3600);
        lastGestureTriggerTime = now;
      }
      // 检测食指碰到漂浮胶囊
      if (currentGesture === "POINTING" || currentGesture === "PINCH") {
        document.querySelectorAll(".wish-capsule:not(.opened)").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (sx >= r.left - 18 && sx <= r.right + 18 && sy >= r.top - 18 && sy <= r.bottom + 18) {
            el.click();
          }
        });
      }
    }

    // 旋转蛋糕（单指拖拽之外的手掌平移控制）
    if (currentState === STATE.LIGHTING || currentState === STATE.BLOWING || currentState === STATE.CELEBRATION) {
      const palmX = lm[9].x;
      const dx = palmX - lastHandX;
      if (currentGesture === "OPEN_PALM" && Math.abs(dx) > 0.004) {
        rotationVelocity += dx * -0.45;
      }
      lastHandX = palmX;
    }
  }

  const MEDIAPIPE_CDNS = [
    "https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915",
    "https://fastly.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915",
    "https://unpkg.com/@mediapipe/hands@0.4.1646424915",
  ];

  function loadScriptTag(url, timeoutMs = 6000) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = url;
      s.crossOrigin = "anonymous";
      const timer = setTimeout(() => {
        s.remove();
        reject(new Error(`Timeout: ${url}`));
      }, timeoutMs);
      s.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      s.onerror = () => {
        clearTimeout(timer);
        s.remove();
        reject(new Error(`Failed: ${url}`));
      };
      document.head.appendChild(s);
    });
  }

  async function ensureMediaPipeScripts() {
    if (typeof Hands !== "undefined") return;
    for (const base of MEDIAPIPE_CDNS) {
      try {
        await loadScriptTag(`${base}/hands.js`);
        if (typeof Hands !== "undefined") return;
      } catch {
        // 尝试下一个 CDN 镜像
      }
    }
    throw new Error("MediaPipe Hands 脚本未加载");
  }

  function prewarmMediaPipeHands() {
    if (prewarmHandsPromise) return prewarmHandsPromise;
    handsModelState = "loading";
    prewarmHandsPromise = (async () => {
      try {
        await ensureMediaPipeScripts();
        for (const base of MEDIAPIPE_CDNS) {
          try {
            const instance = new Hands({
              locateFile: (file) => `${base}/${file}`,
            });
            instance.setOptions({
              maxNumHands: 1,
              modelComplexity: IS_MOBILE ? 0 : 1,
              minDetectionConfidence: 0.52,
              minTrackingConfidence: 0.5,
            });
            if (typeof instance.initialize === "function") {
              await Promise.race([
                instance.initialize(),
                new Promise((_, rej) => setTimeout(() => rej(new Error("MediaPipe init timeout")), 9000)),
              ]);
            }
            prewarmedHands = instance;
            handsModelState = "ready";
            if (typeof onHandsReadyHook === "function") onHandsReadyHook();
            return instance;
          } catch (err) {
            console.warn("MediaPipe prewarm failed on", base, err);
          }
        }
      } catch (err) {
        console.warn("MediaPipe script load failed:", err);
      }
      handsModelState = "failed";
      if (typeof onHandsReadyHook === "function") onHandsReadyHook();
      return null;
    })();
    return prewarmHandsPromise;
  }

  async function initCameraHands() {
    const video = document.querySelector(".input_video");
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    video.muted = true;
    video.autoplay = true;

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false,
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
    }
    video.srcObject = stream;
    await video.play();

    // 等待移动端摄像头首帧就绪（避免 readyState < 2 或宽高为 0）
    await new Promise((resolve) => {
      if (video.readyState >= 2 && video.videoWidth > 0) return resolve();
      const done = () => {
        video.removeEventListener("loadeddata", done);
        clearTimeout(timer);
        resolve();
      };
      video.addEventListener("loadeddata", done);
      const timer = setTimeout(done, 2500);
    });

    const outCanvas = document.getElementById("output_canvas");
    const outCtx = outCanvas.getContext("2d");
    const feedCanvas = document.createElement("canvas");
    const syncVideoAspect = () => {
      const vw = video.videoWidth || 320;
      const vh = video.videoHeight || 240;
      const scale = Math.min(1, 256 / Math.max(vw, vh));
      const w = Math.max(128, Math.round(vw * scale));
      const h = Math.max(128, Math.round(vh * scale));
      if (feedCanvas.width !== w || feedCanvas.height !== h) {
        feedCanvas.width = w;
        feedCanvas.height = h;
      }
      if (outCanvas.width !== w || outCanvas.height !== h) {
        outCanvas.width = w;
        outCanvas.height = h;
      }
    };
    syncVideoAspect();
    const feedCtx = feedCanvas.getContext("2d");

    let hands = prewarmedHands;
    let handsReady = handsModelState === "ready" && !!hands;
    let handsFailed = handsModelState === "failed";
    let sendingFrame = false;

    if (handsReady && hands) {
      hands.onResults(handleHandResults);
      ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
      ui.camStatusText.textContent = "NO HAND";
      ui.camStatusText.className = "text-[9px] text-amber-200 font-mono";
      ui.gestureBadge.textContent = "👋 等待手势";
    } else if (handsFailed) {
      ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-red-500";
      ui.camStatusText.textContent = "ERR";
      ui.camStatusText.className = "text-[9px] text-red-300 font-mono";
      ui.gestureBadge.textContent = "✨ 请使用触屏";
    } else {
      ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse";
      ui.camStatusText.textContent = "LOAD";
      ui.camStatusText.className = "text-[9px] text-amber-200 font-mono";
      ui.gestureBadge.textContent = "⏳ 加载识别...";

      // 复用启动页已开始预热的加载任务
      prewarmMediaPipeHands().then((instance) => {
        if (instance) {
          instance.onResults(handleHandResults);
          hands = instance;
          handsReady = true;
          ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
          ui.camStatusText.textContent = "NO HAND";
          ui.camStatusText.className = "text-[9px] text-amber-200 font-mono";
          ui.gestureBadge.textContent = "👋 等待手势";
        } else {
          handsFailed = true;
          ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-red-500";
          ui.camStatusText.textContent = "ERR";
          ui.camStatusText.className = "text-[9px] text-red-300 font-mono";
          ui.gestureBadge.textContent = "✨ 请使用触屏";
          showWhisper("⚠️ 手机浏览器手势模型加载失败，可直接使用下方触屏按钮 ✨", 4500);
        }
      });
    }

    let lastDetectTs = 0;
    const detectInterval = IS_MOBILE ? 80 : 50;
    async function detectLoop(ts) {
      if (cameraModeEnabled && video.readyState >= 2 && video.videoWidth > 0) {
        syncVideoAspect();
        // 模型就绪前或加载失败时，持续把前置摄像头画面绘入小窗预览
        if (!handsReady) {
          outCtx.clearRect(0, 0, outCanvas.width, outCanvas.height);
          outCtx.drawImage(video, 0, 0, outCanvas.width, outCanvas.height);
        }
        if (handsReady && hands && !sendingFrame && ts - lastDetectTs >= detectInterval) {
          lastDetectTs = ts;
          sendingFrame = true;
          try {
            // 将移动端高分/竖屏视频帧统一缩放绘制到轻量 Canvas 再喂给 MediaPipe，避免 <video> 纹理兼容性问题
            feedCtx.drawImage(video, 0, 0, feedCanvas.width, feedCanvas.height);
            await hands.send({ image: feedCanvas });
          } catch (err) {
            console.warn("Hand frame skip:", err);
          } finally {
            sendingFrame = false;
          }
        }
      }
      if (!handsFailed || video.readyState >= 2) {
        requestAnimationFrame(detectLoop);
      }
    }
    requestAnimationFrame(detectLoop);
  }

  // --- 音频 & 麦克风吹气 ---
  function startBgmSync() {
    if (!CFG.bgmUrl) return;
    bgm.volume = 0.45;
    const p = bgm.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        ui.musicBtn.textContent = "🔇";
      });
    }
  }

  async function initMicBlowDetection() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    const src = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    src.connect(analyser);
  }

  function updateBlowProgress() {
    if (currentState !== STATE.BLOWING) return;
    let volume = 0;
    if (analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      let sum = 0;
      for (let i = 0; i < freqData.length; i++) sum += freqData[i];
      volume = sum / freqData.length;
    }

    if (volume > 24 || isSpacePressed || isTouchBlowing) {
      blowProgress += isTouchBlowing || isSpacePressed ? 1.35 : 0.95;
    } else {
      blowProgress -= 0.32;
    }
    blowProgress = Math.max(0, Math.min(100, blowProgress));
    ui.blowBar.style.width = `${blowProgress}%`;
    if (blowProgress >= 100) triggerWishGranted();
  }

  // --- 触屏 & 鼠标交互绑定 ---
  function bindInteractions() {
    const canvasArea = document.getElementById("canvas-container");

    const onPointerDown = (x, y) => {
      if (currentState === STATE.AWAKEN) {
        isFistCharging = true;
      }
      if (currentState === STATE.LIGHTING) {
        addWandSpark(x, y);
        checkCandleLightingAt(x, y);
      }
      if (currentState === STATE.LIGHTING || currentState === STATE.BLOWING || currentState === STATE.CELEBRATION) {
        isDraggingCake = true;
        dragMoved = false;
        prevPointerX = x;
        prevPointerY = y;
        rotationVelocity = 0;
        if (currentState === STATE.CELEBRATION) {
          if (touchHoldTimer) clearTimeout(touchHoldTimer);
          touchHoldTimer = setTimeout(() => {
            if (isDraggingCake && !dragMoved && currentState === STATE.CELEBRATION) {
              isFistCharging = true;
            }
          }, 220);
        }
      }
    };

    const onPointerMove = (x, y) => {
      if (currentState === STATE.LIGHTING && isDraggingCake) {
        addWandSpark(x, y);
        checkCandleLightingAt(x, y);
      }
      if (isDraggingCake) {
        const dx = x - prevPointerX;
        const dy = y - prevPointerY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          dragMoved = true;
          if (touchHoldTimer) {
            clearTimeout(touchHoldTimer);
            touchHoldTimer = null;
          }
          if (currentState === STATE.CELEBRATION) isFistCharging = false;
        }
        const rotStepX = dx * (IS_MOBILE ? 0.011 : 0.0075);
        const rotStepY = dy * (IS_MOBILE ? 0.005 : 0.0035);
        targetRotY += rotStepX;
        targetRotX = Math.max(-0.55, Math.min(0.55, targetRotX + rotStepY));
        rotationVelocity = rotStepX * 0.35;
        prevPointerX = x;
        prevPointerY = y;
      }
      if (currentState === STATE.CELEBRATION && isDraggingCake) {
        addWandSpark(x, y);
      }
    };

    const onPointerUp = (x, y) => {
      if (touchHoldTimer) {
        clearTimeout(touchHoldTimer);
        touchHoldTimer = null;
      }
      if (currentState === STATE.AWAKEN && isFistCharging) {
        isFistCharging = false;
        if (fistChargePower > 0.35) {
          fistChargePower = 0;
          startCountdownSequence();
        } else {
          fistChargePower = 0;
        }
      }
      if (currentState === STATE.CELEBRATION) {
        if (isFistCharging && fistChargePower > 0.15) {
          isFistCharging = false;
          fistChargePower = 0;
          sandboxShapeIdx = (sandboxShapeIdx + 1) % 4;
          triggerMagicBurst(["name", "rose", "greet", "cake"][sandboxShapeIdx], x, y);
        } else if (isDraggingCake && !dragMoved) {
          spawnBurst(x, y, 26);
          spawnThreeBurst(x, y);
        }
        isFistCharging = false;
        fistChargePower = 0;
      }
      isDraggingCake = false;
    };

    canvasArea.addEventListener("pointerdown", (e) => onPointerDown(e.clientX, e.clientY));
    window.addEventListener("pointermove", (e) => {
      if (isDraggingCake || isFistCharging) {
        onPointerMove(e.clientX, e.clientY);
      }
    });
    window.addEventListener("pointerup", (e) => onPointerUp(e.clientX, e.clientY));
    window.addEventListener("pointercancel", () => {
      isDraggingCake = false;
      isFistCharging = false;
    });

    // 启动按钮：模式 1（开启相机+麦克风）
    ui.startCameraBtn.addEventListener("click", async () => {
      ui.startCameraBtn.disabled = true;
      ui.startCameraBtn.textContent = "正在开启魔法权限...";
      startBgmSync();

      try {
        await initMicBlowDetection();
      } catch {
        // 麦克风被拒自动降级为长按按钮
      }

      try {
        await initCameraHands();
        cameraModeEnabled = true;
      } catch {
        cameraModeEnabled = false;
        showWhisper("📷 未检测到摄像头权限，已自动切换为触屏魔法模式 ✨", 4200);
      }
      enterAwakenStage();
    });

    // 启动按钮：模式 2（纯触屏）
    ui.startTouchBtn.addEventListener("click", () => {
      cameraModeEnabled = false;
      startBgmSync();
      enterAwakenStage();
    });

    // 阶段兜底按钮
    ui.stageCtaBtn.addEventListener("click", () => {
      if (currentState === STATE.AWAKEN) {
        startCountdownSequence();
      } else if (currentState === STATE.LIGHTING) {
        cakeRevealing = false;
        cakeRevealProgress = 1;
        CANDLE_DEFS.forEach((_, idx) => {
          if (!litCandles[idx]) lightSingleCandle(idx);
        });
      }
    });

    // 长按吹蜡烛按钮
    const startBlow = (e) => {
      e.preventDefault();
      isTouchBlowing = true;
    };
    const endBlow = () => {
      isTouchBlowing = false;
    };
    ui.touchBlowBtn.addEventListener("pointerdown", startBlow);
    window.addEventListener("pointerup", endBlow);
    window.addEventListener("pointercancel", endBlow);
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") isSpacePressed = true;
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") isSpacePressed = false;
    });

    // 摄像头预览折叠
    ui.camToggleBtn.addEventListener("click", () => {
      ui.camPreviewContainer.classList.toggle("collapsed");
    });

    // 音乐开关
    ui.musicBtn.addEventListener("click", () => {
      if (!CFG.bgmUrl) return;
      if (bgm.paused) {
        bgm.play().catch(() => {});
        ui.musicBtn.textContent = "🎵";
      } else {
        bgm.pause();
        ui.musicBtn.textContent = "🔇";
      }
    });

    // 蛋糕配色面板
    ui.settingsToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      ui.settingsPanel.classList.toggle("open");
    });
    document.addEventListener("click", (e) => {
      if (!ui.settingsPanel.contains(e.target) && e.target !== ui.settingsToggle) {
        ui.settingsPanel.classList.remove("open");
      }
    });

    document.getElementById("picker-bottom").addEventListener("input", (e) => {
      cakeThemeOverridden = true;
      CAKE_THEME.bottom = e.target.value;
    });
    document.getElementById("picker-top").addEventListener("input", (e) => {
      cakeThemeOverridden = true;
      CAKE_THEME.top = e.target.value;
    });
    document.getElementById("picker-cream").addEventListener("input", (e) => {
      cakeThemeOverridden = true;
      CAKE_THEME.cream = e.target.value;
    });

    const presets = {
      berry: { bottom: "#E11D74", top: "#FB7185", cream: "#FFF3DB" },
      taro: { bottom: "#7E22CE", top: "#C084FC", cream: "#FAF5FF" },
      starry: { bottom: "#1D4ED8", top: "#38BDF8", cream: "#EFF6FF" },
      caramel: { bottom: "#D97706", top: "#FBBF24", cream: "#FFFBEB" },
    };
    document.querySelectorAll(".preset-dot").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        cakeThemeOverridden = true;
        Object.assign(CAKE_THEME, p);
        document.getElementById("picker-bottom").value = p.bottom;
        document.getElementById("picker-top").value = p.top;
        document.getElementById("picker-cream").value = p.cream;
      });
    });

    // 礼物信封 & 卡片交互
    ui.revealBtn.addEventListener("click", openGiftEnvelope);
    ui.nextSurpriseBtn.addEventListener("click", flipCardToBack);
    ui.prevPageBtn.addEventListener("click", () => renderCardPage(currentCardPage - 1));
    ui.nextPageBtn.addEventListener("click", () => renderCardPage(currentCardPage + 1));
    ui.closeCardBtn.addEventListener("click", closeCardToSandbox);
    ui.floatingGiftBtn.addEventListener("click", () => {
      ui.surpriseLayer.classList.add("active");
      ui.revealWrap.classList.add("hidden");
      ui.flipCardContainer.classList.remove("hidden");
      ui.flipCardContainer.classList.remove("flipped");
    });

    // 卡片背面手机左右滑动翻页
    let swipeStartX = 0;
    ui.cardBackSwipeArea.addEventListener("touchstart", (e) => {
      swipeStartX = e.touches[0].clientX;
    }, { passive: true });
    ui.cardBackSwipeArea.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - swipeStartX;
      const total = (CFG.card?.pages || []).length;
      if (dx < -48 && currentCardPage < total - 1) renderCardPage(currentCardPage + 1);
      else if (dx > 48 && currentCardPage > 0) renderCardPage(currentCardPage - 1);
    }, { passive: true });

    // 沙盒快捷按钮
    let morphToggle = false;
    ui.fxFireworkBtn.addEventListener("click", () => {
      launchFireworkShow(10);
    });
    ui.fxMorphBtn.addEventListener("click", () => {
      morphToggle = !morphToggle;
      triggerMagicBurst(morphToggle ? "name" : "greet");
    });
    if (ui.fxRoseBtn) {
      ui.fxRoseBtn.addEventListener("click", () => triggerMagicBurst("rose"));
    }
    ui.fxCakeBtn.addEventListener("click", () => transitionTo("cake", 0.25));
  }

  // --- 主动画循环 ---
  function animate() {
    requestAnimationFrame(animate);
    const now = performance.now();
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    if (currentState === STATE.AWAKEN && isFistCharging) {
      fistChargePower = Math.min(1, fistChargePower + 0.025);
      if (fistChargePower >= 1) {
        isFistCharging = false;
        fistChargePower = 0;
        startCountdownSequence();
      }
    } else if (currentState === STATE.CELEBRATION && isFistCharging && isDraggingCake) {
      fistChargePower = Math.min(1, fistChargePower + 0.03);
    }
    updateBlowProgress();
    updateParticles(dt);
    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    renderFxCanvas(dt);
  }

  // --- 启动 ---
  applyConfigToDOM();
  initThree();
  bindInteractions();
  animate();
})();
