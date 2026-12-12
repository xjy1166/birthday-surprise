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
  let particlesData = [];
  let shapeCache = {};
  let scene, camera, renderer, particleSystem;
  let simTime = 0;

  // 蛋糕与蜡烛状态
  const CAKE_THEME = {
    bottom: CFG.cakeTheme?.bottom || "#E11D74",
    top: CFG.cakeTheme?.top || "#FB7185",
    cream: CFG.cakeTheme?.cream || "#FFF3DB",
  };
  let cakeRevealing = false;
  let cakeRevealStart = 0;
  let cakeRevealProgress = 1;
  const CAKE_REVEAL_DURATION = 3400; // 倒计时后蛋糕从下往上旋转出现时长 (ms)
  const CANDLE_DEFS = [
    { x: -5.8, z: 2.8, h: 9.5, tipY: 2 + 9.5 + 1.5 },
    { x: 0.0, z: -3.2, h: 11.5, tipY: 2 + 11.5 + 1.5 },
    { x: 5.8, z: 2.8, h: 9.5, tipY: 2 + 9.5 + 1.5 },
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
  let sandboxShapeIdx = 2; // 0: name, 1: greet, 2: cake
  let touchHoldTimer = null;

  // 旋转与拖拽
  let rotationVelocity = 0;
  let autoRotateSpeed = 0.004;
  let isDraggingCake = false;
  let dragMoved = false;
  let prevPointerX = 0;

  // 手势状态
  let lastHandX = 0.5;
  let currentGesture = "NONE";
  let prevGesture = "NONE";
  let lastGestureTriggerTime = 0;
  let handPointer = { active: false, x: 0, y: 0 };
  let autoAwakenTimer = null;

  // 音频
  let audioCtx = null;
  let analyser = null;
  let freqData = null;
  const bgm = document.getElementById("bgm");

  // 2D 特效画布
  const fxCanvas = document.getElementById("fx-canvas");
  const fxCtx = fxCanvas.getContext("2d");
  const fxParticles = [];
  let wandTrail = [];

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

  // --- 3D Three.js 场景 ---
  const PARTICLE_COUNT = IS_MOBILE ? 7200 : 11500;

  function initThree() {
    const container = document.getElementById("canvas-container");
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x05020a, 0.0018);

    camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1000);
    updateCameraDistance();

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    container.appendChild(renderer.domElement);

    resizeFxCanvas();
    createParticles();
    preloadShapes();

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      updateCameraDistance();
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (particleSystem?.material?.uniforms?.uPixelRatio) {
        particleSystem.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2.5);
      }
      resizeFxCanvas();
    });
  }

  function updateCameraDistance() {
    const aspect = window.innerWidth / window.innerHeight;
    // 手机竖屏拉远相机，确保完整容纳 3D 蛋糕和文字
    camera.position.z = aspect < 0.72 ? 68 : aspect < 1.0 ? 58 : 48;
  }

  function resizeFxCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    fxCanvas.width = Math.floor(window.innerWidth * dpr);
    fxCanvas.height = Math.floor(window.innerHeight * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createParticles() {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    particlesData = [];
    const baseCol = new THREE.Color(0xff69b4);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const x = (Math.random() - 0.5) * 260;
      const y = (Math.random() - 0.5) * 260;
      const z = (Math.random() - 0.5) * 180;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      colors[i * 3] = baseCol.r;
      colors[i * 3 + 1] = baseCol.g;
      colors[i * 3 + 2] = baseCol.b;
      sizes[i] = 0.8;

      particlesData.push({
        current: new THREE.Vector3(x, y, z),
        target: new THREE.Vector3(x, y, z),
        baseTarget: new THREE.Vector3(x, y, z),
        type: "bg",
        layer: null,
        candleIndex: -1,
        baseSize: 0.78,
        normY: 0,
        shadeFactor: 1,
        targetColor: baseCol.clone(),
        noiseOffset: Math.random() * 100,
        angle: Math.random() * Math.PI * 2,
        radius: 18 + Math.random() * 40,
        orbitSpeed: (Math.random() - 0.5) * 0.016,
      });
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    // 高清自定义着色器：锐利核心 + 微量星芒，彻底消除模糊一团
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
      },
      vertexShader: `
        attribute float aSize;
        attribute vec3 aColor;
        varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (185.0 / max(1.0, -mvPosition.z)), 1.6, 18.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;
          float core = smoothstep(0.30, 0.05, d);
          float halo = smoothstep(0.5, 0.16, d) * 0.28;
          float crossSpark = exp(-abs(uv.x) * 18.0) * exp(-abs(uv.y) * 5.5)
                           + exp(-abs(uv.y) * 18.0) * exp(-abs(uv.x) * 5.5);
          float alpha = clamp(core + halo + crossSpark * 0.22, 0.0, 1.0);
          // 保留高饱和原色，不再混入过多纯白导致整体发淡
          vec3 richCol = vColor * (1.06 + core * 0.24);
          gl_FragColor = vec4(richCol, alpha * 0.88);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    particleSystem = new THREE.Points(geometry, material);
    scene.add(particleSystem);
  }

  function getShapePoints(type, text) {
    const points = [];
    if (type === "text") {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext("2d");
      const len = (text || "").length;
      const isSingleDigit = len <= 1;
      const fontSize = isSingleDigit ? 186 : len <= 3 ? 120 : 84;
      ctx.font = `900 ${fontSize}px "Noto Serif SC", "PingFang SC", sans-serif`;
      ctx.fillStyle = "white";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 256, 128);

      const data = ctx.getImageData(0, 0, 512, 256).data;
      const step = 2;
      const scale = isSingleDigit ? 0.2 : 0.16;
      for (let y = 0; y < 256; y += step) {
        for (let x = 0; x < 512; x += step) {
          if (data[(y * 512 + x) * 4 + 3] > 120) {
            const ny = 1 - y / 256;
            const nx = x / 512;
            const hue = isSingleDigit ? (0.88 + ny * 0.22) % 1.0 : (0.86 + nx * 0.24) % 1.0;
            const col = new THREE.Color().setHSL(hue, 0.98, isSingleDigit ? 0.66 : 0.64);
            const px = (x - 256) * scale;
            const py = -(y - 128) * scale;
            points.push({
              vec: new THREE.Vector3(px, py, isSingleDigit ? 0.55 : (Math.random() - 0.5) * 0.4),
              type: "text",
              size: isSingleDigit ? 1.28 : 1.06,
              color: col,
            });
            // 倒计时单数字额外叠加背层微粒，增加厚度与饱和亮度
            if (isSingleDigit) {
              points.push({
                vec: new THREE.Vector3(px, py, -0.55),
                type: "text",
                size: 1.18,
                color: col.clone().offsetHSL(0.02, 0, 0.04),
              });
            }
          }
        }
      }
    } else if (type === "cake") {
      const gold = new THREE.Color(0xfcd34d);
      const pearlCol = new THREE.Color(0xfff5f8);

      // 1. 金色蛋糕托盘底座（增强立体轮廓）
      const platePoints = IS_MOBILE ? 220 : 320;
      for (let i = 0; i < platePoints; i++) {
        const theta = (i / platePoints) * Math.PI * 2;
        points.push({
          vec: new THREE.Vector3(18.2 * Math.cos(theta), -15.3, 18.2 * Math.sin(theta)),
          type: "plate",
          size: 0.95,
          color: gold,
        });
      }
      for (let i = 0; i < 120; i++) {
        const theta = (i / 120) * Math.PI * 2;
        points.push({
          vec: new THREE.Vector3(8.5 * Math.cos(theta), -18.2, 8.5 * Math.sin(theta)),
          type: "plate",
          size: 0.85,
          color: gold,
        });
      }
      for (let s = 0; s < 12; s++) {
        const theta = (s / 12) * Math.PI * 2;
        for (let y = -18.2; y <= -15.3; y += 0.45) {
          points.push({
            vec: new THREE.Vector3(3.2 * Math.cos(theta), y, 3.2 * Math.sin(theta)),
            type: "plate",
            size: 0.75,
            color: gold,
          });
        }
      }

      // 2. 双层蛋糕主体 + 轮廓环 + 奶油波浪裱花 + 淋面滴落
      const layers = [
        { y: -15, r: 16, h: 9.5, type: "bottom", cols: 48, rows: 15, drips: 16 },
        { y: -5.5, r: 11.5, h: 7.5, type: "top", cols: 40, rows: 13, drips: 14 },
      ];
      layers.forEach((l) => {
        // 规则经纬点阵柱面，带上下明暗层次
        for (let row = 0; row <= l.rows; row++) {
          const tRow = row / l.rows;
          const hy = l.y + tRow * l.h;
          const ringCols = row === 0 || row === l.rows ? l.cols * 3 : l.cols;
          for (let col = 0; col < ringCols; col++) {
            const theta = (col / ringCols) * Math.PI * 2 + (row % 2) * (Math.PI / ringCols);
            points.push({
              vec: new THREE.Vector3(l.r * Math.cos(theta), hy, l.r * Math.sin(theta)),
              type: "cake",
              layer: l.type,
              shadeFactor: 0.72 + tRow * 0.36,
              size: row === 0 || row === l.rows ? 0.88 : 0.74,
            });
          }
        }

        // 香槟金双股腰线丝带（打破单色调）
        const ribbonY = l.y + l.h * 0.44;
        for (let i = 0; i < 160; i++) {
          const theta = (i / 160) * Math.PI * 2;
          const offsetY = Math.sin(theta * 8) * 0.22;
          points.push({
            vec: new THREE.Vector3((l.r + 0.32) * Math.cos(theta), ribbonY + offsetY, (l.r + 0.32) * Math.sin(theta)),
            type: "ribbon",
            size: 0.95,
            color: i % 2 === 0 ? new THREE.Color(0xfbbf24) : new THREE.Color(0xfde68a),
          });
        }

        // 顶部奶油圆盘（黄金螺线均匀分布，不结块）
        const creamDiscCount = IS_MOBILE ? 420 : 650;
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        for (let i = 0; i < creamDiscCount; i++) {
          const r = l.r * 0.96 * Math.sqrt((i + 0.5) / creamDiscCount);
          const theta = i * goldenAngle;
          points.push({
            vec: new THREE.Vector3(r * Math.cos(theta), l.y + l.h + 0.05, r * Math.sin(theta)),
            type: "cake",
            layer: "cream",
            size: 0.66,
          });
        }

        // 波浪奶油花边（上下边缘）
        const pipingCount = IS_MOBILE ? 200 : 300;
        for (let i = 0; i < pipingCount; i++) {
          const theta = (i / pipingCount) * Math.PI * 2;
          const wave = Math.sin(theta * 16) * 0.45;
          points.push({
            vec: new THREE.Vector3((l.r + 0.25) * Math.cos(theta), l.y + l.h + 0.28 + wave, (l.r + 0.25) * Math.sin(theta)),
            type: "cake",
            layer: "cream",
            size: 0.95,
          });
        }

        // 3D 奶油淋面滴落（沿着边缘自然垂落）
        for (let d = 0; d < l.drips; d++) {
          const theta = (d / l.drips) * Math.PI * 2 + 0.15;
          const dripLen = 1.6 + ((Math.sin(d * 3.7) * 0.5 + 0.5) * 3.2);
          const steps = 7;
          for (let k = 1; k <= steps; k++) {
            const dy = (k / steps) * dripLen;
            points.push({
              vec: new THREE.Vector3((l.r + 0.22) * Math.cos(theta), l.y + l.h - dy, (l.r + 0.22) * Math.sin(theta)),
              type: "cake",
              layer: "cream",
              size: k === steps ? 1.05 : 0.78,
            });
          }
        }

        // 糖粒彩色点缀
        for (let i = 0; i < 64; i++) {
          const theta = Math.random() * Math.PI * 2;
          const r = l.r + 0.35;
          const h = 0.6 + Math.random() * (l.h - 1.2);
          points.push({
            vec: new THREE.Vector3(r * Math.cos(theta), l.y + h, r * Math.sin(theta)),
            type: "sprinkle",
            size: 0.92,
            color: new THREE.Color().setHSL(Math.random(), 0.95, 0.68),
          });
        }
      });

      // 3. 顶层 12 颗多彩莓果 & 珍珠皇冠（草莓红 / 蓝莓青 / 蜜桃金 / 奶油白）
      const crownPalette = [0xf43f5e, 0xfff1f2, 0x38bdf8, 0xfbbf24];
      for (let b = 0; b < 12; b++) {
        const theta = (b / 12) * Math.PI * 2;
        const bx = 9.4 * Math.cos(theta);
        const bz = 9.4 * Math.sin(theta);
        const by = 2.65;
        const isBerry = b % 2 === 0;
        const berryCol = new THREE.Color(crownPalette[b % crownPalette.length]);
        for (let k = 0; k < 14; k++) {
          const phi = Math.acos(1 - (2 * (k + 0.5)) / 14);
          const lam = Math.PI * (1 + Math.sqrt(5)) * k;
          const sr = isBerry ? 0.62 : 0.45;
          points.push({
            vec: new THREE.Vector3(
              bx + sr * Math.sin(phi) * Math.cos(lam),
              by + sr * Math.cos(phi),
              bz + sr * Math.sin(phi) * Math.sin(lam)
            ),
            type: "sprinkle",
            size: 0.85,
            color: berryCol,
          });
        }
      }

      // 4. 3 支螺旋条纹蜡烛 + 清晰泪滴火焰
      const candleBaseY = 2.0;
      CANDLE_DEFS.forEach((cd, idx) => {
        const stickRows = 16;
        const stickCols = 14;
        for (let rIdx = 0; rIdx <= stickRows; rIdx++) {
          const h = (rIdx / stickRows) * cd.h;
          for (let cIdx = 0; cIdx < stickCols; cIdx++) {
            const theta = (cIdx / stickCols) * Math.PI * 2;
            const r = 0.68;
            const col = Math.sin(h * 1.9 + theta) > 0 ? new THREE.Color(0xff4d6d) : new THREE.Color(0xffffff);
            points.push({
              vec: new THREE.Vector3(cd.x + r * Math.cos(theta), candleBaseY + h, cd.z + r * Math.sin(theta)),
              type: "candle",
              candleIndex: idx,
              size: 0.72,
              color: col,
            });
          }
        }

        const flameBaseY = candleBaseY + cd.h + 0.3;
        const flameCount = IS_MOBILE ? 140 : 210;
        for (let i = 0; i < flameCount; i++) {
          const u = Math.random();
          const h = u * 5.2;
          const r = Math.sin(u * Math.PI) * 1.15 * Math.sqrt(Math.random());
          const theta = Math.random() * Math.PI * 2;
          let col = new THREE.Color(0xffb703);
          if (u < 0.22) col.setHex(0x60a5fa);
          else if (u > 0.7) col.setHex(0xfb5607);
          points.push({
            vec: new THREE.Vector3(cd.x + r * Math.cos(theta), flameBaseY + h, cd.z + r * Math.sin(theta)),
            type: "flame",
            candleIndex: idx,
            size: 1.25,
            color: col,
          });
        }
      });

      // 为每个蛋糕粒子计算从下往上的归一化高度 normY (0 = 托盘底, 1 = 烛火尖)
      points.forEach((pt) => {
        pt.normY = Math.max(0, Math.min(1, (pt.vec.y + 18.5) / 37.5));
      });
    }
    return points;
  }

  function preloadShapes() {
    setTimeout(() => {
      shapeCache["3"] = getShapePoints("text", "3");
      shapeCache["2"] = getShapePoints("text", "2");
      shapeCache["1"] = getShapePoints("text", "1");
      shapeCache["greet"] = getShapePoints("text", CFG.particleGreeting || "生日快乐");
      shapeCache["name"] = getShapePoints("text", CFG.friendName || "Happy");
      shapeCache["cake"] = getShapePoints("cake");
      ui.loadingText.classList.add("hidden");
    }, 60);
  }

  function transitionTo(key) {
    const targets = shapeCache[key] || [];
    const bgPalette = [0x38bdf8, 0xf472b6, 0xfbbf24, 0xa78bfa];
    particlesData.forEach((p, i) => {
      if (i < targets.length) {
        p.baseTarget.copy(targets[i].vec);
        p.target.copy(targets[i].vec);
        p.type = targets[i].type;
        p.layer = targets[i].layer || null;
        p.candleIndex = typeof targets[i].candleIndex === "number" ? targets[i].candleIndex : -1;
        p.baseSize = targets[i].size || 0.78;
        p.normY = typeof targets[i].normY === "number" ? targets[i].normY : 0;
        p.shadeFactor = typeof targets[i].shadeFactor === "number" ? targets[i].shadeFactor : 1;
        p.targetColor = targets[i].color ? targets[i].color.clone() : new THREE.Color(0xffffff);
        const burst = key === "3" || key === "2" || key === "1" ? 0.7 : 2.4;
        p.current.add(
          new THREE.Vector3((Math.random() - 0.5) * burst, (Math.random() - 0.5) * burst, (Math.random() - 0.5) * burst)
        );
      } else {
        const angle = Math.random() * Math.PI * 2;
        const r = 34 + Math.random() * 44;
        p.baseTarget.set(r * Math.cos(angle), (Math.random() - 0.5) * 58, r * Math.sin(angle));
        p.target.copy(p.baseTarget);
        p.type = "bg";
        p.layer = null;
        p.candleIndex = -1;
        p.baseSize = 0.72;
        p.normY = 0;
        p.shadeFactor = 1;
        p.targetColor = new THREE.Color(bgPalette[i % bgPalette.length]);
      }
    });
  }

  // --- 2D 特效画布（魔法棒光轨 + 烟花彩带）---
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

  function renderFxCanvas() {
    fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    // 魔法光杖拖尾
    for (let i = 0; i < wandTrail.length; i++) {
      const pt = wandTrail[i];
      pt.life -= 0.045;
      if (pt.life <= 0) continue;
      const r = 4 + pt.life * 8;
      const g = fxCtx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r * 1.8);
      g.addColorStop(0, `rgba(255, 224, 130, ${pt.life * 0.9})`);
      g.addColorStop(1, "rgba(255, 105, 180, 0)");
      fxCtx.fillStyle = g;
      fxCtx.beginPath();
      fxCtx.arc(pt.x, pt.y, r * 1.8, 0, Math.PI * 2);
      fxCtx.fill();
    }
    wandTrail = wandTrail.filter((p) => p.life > 0);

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

    // 烟花火花粒子
    for (let i = fxParticles.length - 1; i >= 0; i--) {
      const p = fxParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06;
      p.alpha -= p.decay;
      if (p.alpha <= 0) {
        fxParticles.splice(i, 1);
        continue;
      }
      fxCtx.globalAlpha = p.alpha;
      fxCtx.fillStyle = p.color;
      fxCtx.beginPath();
      fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.globalAlpha = 1;
  }

  // --- 3D 粒子主更新循环 ---
  function updateParticles() {
    const positions = particleSystem.geometry.attributes.position.array;
    const colors = particleSystem.geometry.attributes.aColor.array;
    const sizes = particleSystem.geometry.attributes.aSize.array;
    simTime += 0.02;

    const blowInfluence = blowProgress / 100;
    let musicBeat = 0;
    if (analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
      let bass = 0;
      for (let i = 0; i < 12; i++) bass += freqData[i];
      musicBeat = bass / (12 * 255);
    }

    if (cakeRevealing) {
      const elapsed = performance.now() - cakeRevealStart;
      cakeRevealProgress = Math.min(1, elapsed / CAKE_REVEAL_DURATION);
      if (cakeRevealProgress >= 1) {
        cakeRevealing = false;
        showWhisper("☝️ 用食指隔空划过，或直接在蛋糕顶部划动，点亮 3 支蜡烛吧！", 4800);
      }
    }

    const bgColors = [0x38bdf8, 0xf472b6, 0xfbbf24, 0xa78bfa];

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = particlesData[i];
      const target = p.target.clone();

      if (p.type === "cake") {
        if (p.layer === "bottom") {
          p.targetColor.set(CAKE_THEME.bottom).offsetHSL(-0.025 * (1 - p.shadeFactor), 0.08, (p.shadeFactor - 0.88) * 0.24);
        } else if (p.layer === "top") {
          p.targetColor.set(CAKE_THEME.top).offsetHSL(-0.025 * (1 - p.shadeFactor), 0.08, (p.shadeFactor - 0.88) * 0.22);
        } else if (p.layer === "cream") {
          p.targetColor.set(CAKE_THEME.cream);
        }
      }

      if (currentState === STATE.INTRO || currentState === STATE.AWAKEN) {
        const angle = p.angle + simTime * 0.14;
        const r = p.radius + Math.sin(simTime * 0.6 + i * 0.01) * 8;
        target.x = Math.cos(angle) * r * (currentState === STATE.INTRO ? 2.4 : 1.35);
        target.z = Math.sin(angle) * r * (currentState === STATE.INTRO ? 2.4 : 1.35);
        target.y = p.baseTarget.y * 0.45 + Math.sin(simTime * 0.7 + target.x * 0.06) * 10;
        const hue = (0.85 + Math.sin(simTime * 0.15 + i * 0.002) * 0.14 + 1) % 1;
        p.targetColor.setHSL(hue, 0.9, 0.62);
      } else if (p.type === "bg") {
        const angle = p.angle + simTime * 0.08 + p.orbitSpeed;
        const r = p.radius + Math.sin(simTime + i * 0.02) * 4 + musicBeat * 6;
        target.x = Math.cos(angle) * r;
        target.z = Math.sin(angle) * r;
        target.y = p.baseTarget.y + Math.sin(simTime + p.noiseOffset) * 2.5;
        p.targetColor.setHex(bgColors[i % bgColors.length]);
      }

      // 握拳聚能压缩特效
      if (isFistCharging) {
        target.multiplyScalar(1 - fistChargePower * 0.78);
        p.targetColor.lerp(new THREE.Color(0xffd166), fistChargePower * 0.45);
      }

      // 倒计时后：蛋糕从下往上螺旋生长动画
      let revealHidden = false;
      let revealBoost = 1;
      if (cakeRevealing && p.type !== "bg") {
        if (p.normY > cakeRevealProgress) {
          revealHidden = true;
          target.y = -20;
        } else {
          const distFromFront = cakeRevealProgress - p.normY;
          if (distFromFront < 0.14) {
            const localT = distFromFront / 0.14; // 0 -> 1
            const swirl = (1 - localT) * 1.1;
            const cosS = Math.cos(swirl);
            const sinS = Math.sin(swirl);
            const tx = target.x * (1 + (1 - localT) * 0.35);
            const tz = target.z * (1 + (1 - localT) * 0.35);
            target.x = tx * cosS - tz * sinS;
            target.z = tx * sinS + tz * cosS;
            p.targetColor.lerp(new THREE.Color(0xfde68a), (1 - localT) * 0.75);
            revealBoost = 1 + (1 - localT) * 0.55;
          }
        }
      }

      // 蜡烛火焰状态控制（未点燃 vs 已点燃 vs 正在吹灭）
      if (revealHidden) {
        sizes[i] = 0;
      } else if (p.type === "flame") {
        const isLit = p.candleIndex >= 0 && litCandles[p.candleIndex];
        if (!isLit && currentState === STATE.LIGHTING) {
          sizes[i] = 0.25;
          p.targetColor.setHex(0x6b7280);
        } else if (currentState === STATE.CELEBRATION || currentState === STATE.SURPRISE) {
          target.y += 45;
          sizes[i] = Math.max(0, sizes[i] * 0.9);
        } else {
          const flicker = Math.sin(simTime * 7 + p.noiseOffset) * 0.45;
          target.x += flicker;
          if (blowInfluence > 0.05) {
            const lift = blowInfluence * 22;
            target.y += lift;
            target.x += (Math.random() - 0.5) * lift * 0.7;
            p.targetColor.lerp(new THREE.Color(0xe5e7eb), 0.18);
          }
          sizes[i] = Math.max(0, (1.28 + Math.sin(simTime * 5 + i) * 0.2) * (1 - blowInfluence));
        }
      } else {
        const base = p.baseSize || 0.78;
        const twinkle = p.type === "bg" || p.type === "sprinkle" ? Math.sin(simTime * 2.5 + i) * 0.22 : 0;
        sizes[i] = Math.max(0.35, (base + twinkle + musicBeat * 0.35) * revealBoost);
      }

      const lerpSpeed = isFistCharging ? 0.16 : currentState === STATE.COUNTDOWN ? 0.19 : cakeRevealing ? 0.14 : 0.09;
      p.current.lerp(target, lerpSpeed);
      positions[i * 3] = p.current.x;
      positions[i * 3 + 1] = p.current.y;
      positions[i * 3 + 2] = p.current.z;

      colors[i * 3] += (p.targetColor.r - colors[i * 3]) * 0.12;
      colors[i * 3 + 1] += (p.targetColor.g - colors[i * 3 + 1]) * 0.12;
      colors[i * 3 + 2] += (p.targetColor.b - colors[i * 3 + 2]) * 0.12;
    }

    particleSystem.geometry.attributes.position.needsUpdate = true;
    particleSystem.geometry.attributes.aColor.needsUpdate = true;
    particleSystem.geometry.attributes.aSize.needsUpdate = true;

    if (cakeRevealing) {
      // 从下往上螺旋升起时同步缓速旋转一圈，由快渐慢
      const ease = 1 - Math.pow(1 - cakeRevealProgress, 3);
      particleSystem.rotation.y = -Math.PI * 2.0 * (1 - ease);
    } else if (currentState === STATE.LIGHTING || currentState === STATE.BLOWING || currentState === STATE.CELEBRATION) {
      if (!isDraggingCake) {
        rotationVelocity *= 0.94;
        particleSystem.rotation.y += rotationVelocity + autoRotateSpeed;
      }
    } else if (currentState === STATE.COUNTDOWN) {
      particleSystem.rotation.y = Math.sin(simTime * 0.35) * 0.12;
    } else {
      particleSystem.rotation.y = 0;
    }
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

    let sec = 12;
    ui.autoCountdownText.classList.remove("hidden");
    ui.autoCountdownText.textContent = `${sec} 秒后自动开启魔法...`;
    if (autoAwakenTimer) clearInterval(autoAwakenTimer);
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
  }

  function startCountdownSequence() {
    if (currentState !== STATE.AWAKEN) return;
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

    let step = 3;
    transitionTo("3");
    const timer = setInterval(() => {
      step--;
      if (step > 0) {
        transitionTo(String(step));
      } else if (step === 0) {
        transitionTo("greet");
        spawnBurst(window.innerWidth * 0.35, window.innerHeight * 0.4, 24);
        spawnBurst(window.innerWidth * 0.65, window.innerHeight * 0.4, 24);
      } else {
        clearInterval(timer);
        enterLightingStage();
      }
    }, 1050);
  }

  function enterLightingStage() {
    currentState = STATE.LIGHTING;
    litCandles = [false, false, false];
    candleLitOrder = 0;
    ui.candleDots.forEach((d) => d.classList.remove("lit"));

    transitionTo("cake");
    if (!REDUCED_MOTION) {
      cakeRevealing = true;
      cakeRevealStart = performance.now();
      cakeRevealProgress = 0;
      particlesData.forEach((p) => {
        if (p.type !== "bg") {
          p.current.set(p.target.x * 0.6, -21, p.target.z * 0.6);
        }
      });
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

    // 3D 粒子先向外径向炸开，再聚合成目标形状
    particlesData.forEach((p) => {
      const dir = p.current.clone();
      if (dir.lengthSq() < 0.01) dir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
      dir.normalize();
      p.current.addScaledVector(dir, 14 + Math.random() * 14);
    });

    if (shapeKey) {
      transitionTo(shapeKey);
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
    ctx.clearRect(0, 0, outCanvas.width, outCanvas.height);

    const hasHand = results.multiHandLandmarks && results.multiHandLandmarks.length > 0;
    if (!hasHand) {
      ui.camStatusDot.className = "w-1.5 h-1.5 rounded-full bg-red-500";
      ui.camStatusText.textContent = "NO HAND";
      ui.camStatusText.className = "text-[9px] text-red-300 font-mono";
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
          sandboxShapeIdx = (sandboxShapeIdx + 1) % 3;
          const nextShape = ["name", "greet", "cake"][sandboxShapeIdx];
          triggerMagicBurst(nextShape, sx, sy);
          const label =
            nextShape === "name"
              ? CFG.friendName || "你"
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

    // 5. 沙盒阶段：比耶放名字烟花，食指/捏合戳破漂浮彩蛋，掌心左右挥动旋转蛋糕
    if (currentState === STATE.CELEBRATION) {
      // 刚松开握拳的 500ms 过渡窗口内不误触比耶彩蛋，优先留给“张手绽放”
      if (currentGesture === "VICTORY" && canFireDiscrete && now - lastFistTime > 500) {
        triggerMagicBurst("greet");
        showWhisper("✌ 收到比耶！把“" + (CFG.particleGreeting || "生日快乐") + "”送给你！", 3500);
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
        rotationVelocity += dx * -0.28;
      }
      lastHandX = palmX;
    }
  }

  async function initCameraHands() {
    if (typeof Hands === "undefined") {
      throw new Error("MediaPipe Hands 脚本未加载");
    }
    const video = document.querySelector(".input_video");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();

    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`,
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: IS_MOBILE ? 0 : 1,
      minDetectionConfidence: 0.55,
      minTrackingConfidence: 0.5,
    });
    hands.onResults(handleHandResults);

    let lastDetectTs = 0;
    const detectInterval = IS_MOBILE ? 75 : 50; // ~13-20 FPS 节省手机电量与发热
    async function detectLoop(ts) {
      if (cameraModeEnabled && video.readyState >= 2 && ts - lastDetectTs >= detectInterval) {
        lastDetectTs = ts;
        try {
          await hands.send({ image: video });
        } catch (err) {
          console.warn("Hand frame skip:", err);
        }
      }
      requestAnimationFrame(detectLoop);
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
        if (Math.abs(dx) > 4) {
          dragMoved = true;
          if (touchHoldTimer) {
            clearTimeout(touchHoldTimer);
            touchHoldTimer = null;
          }
          if (currentState === STATE.CELEBRATION) isFistCharging = false;
        }
        rotationVelocity = dx * (IS_MOBILE ? 0.014 : 0.008);
        particleSystem.rotation.y += rotationVelocity;
        prevPointerX = x;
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
          sandboxShapeIdx = (sandboxShapeIdx + 1) % 3;
          triggerMagicBurst(["name", "greet", "cake"][sandboxShapeIdx], x, y);
        } else if (isDraggingCake && !dragMoved) {
          spawnBurst(x, y, 26);
        }
        isFistCharging = false;
        fistChargePower = 0;
      }
      isDraggingCake = false;
    };

    canvasArea.addEventListener("pointerdown", (e) => onPointerDown(e.clientX, e.clientY));
    window.addEventListener("pointermove", (e) => {
      if (isDraggingCake || isFistCharging) onPointerMove(e.clientX, e.clientY);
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

    document.getElementById("picker-bottom").addEventListener("input", (e) => (CAKE_THEME.bottom = e.target.value));
    document.getElementById("picker-top").addEventListener("input", (e) => (CAKE_THEME.top = e.target.value));
    document.getElementById("picker-cream").addEventListener("input", (e) => (CAKE_THEME.cream = e.target.value));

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
    ui.fxFireworkBtn.addEventListener("click", () => triggerMagicBurst(null));
    ui.fxMorphBtn.addEventListener("click", () => {
      morphToggle = !morphToggle;
      triggerMagicBurst(morphToggle ? "name" : "greet");
    });
    ui.fxCakeBtn.addEventListener("click", () => transitionTo("cake"));
  }

  // --- 主动画循环 ---
  function animate() {
    requestAnimationFrame(animate);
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
    updateParticles();
    renderer.render(scene, camera);
    renderFxCanvas();
  }

  // --- 启动 ---
  applyConfigToDOM();
  initThree();
  bindInteractions();
  animate();
})();
