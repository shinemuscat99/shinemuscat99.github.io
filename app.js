/*
 * 강릉청년 놀줴이야 · 누릉하자 — 화면 동작 (app.js)
 *   데이터: flow.js(단계·보기·순서 규칙), places.js(가게), passes.js(누릉하자)
 *   화면: 홈(가게·패스 탭) / 목록 / 가게 상세 / 패스 / 찾을 수 없음
 *   주소: 정적 배포라 쿼리로 나눔
 *     ./                       홈 (가게 탭)
 *     ./?tab=pass              홈 (패스 탭)
 *     ./?view=list&area=교동&kind=커피&mood=혼자,친구   목록
 *     ./?place=hunkydory-coffeebar                      가게 상세
 *     ./?pass=<패스 id>                                  패스 상세
 */

// ===========================================================================
// 네이버 지도 연결 설정
// ===========================================================================
const MAP_CONFIG = { QUERY_PREFIX: "강릉 " };   // 지도검색어가 비었을 때: "강릉 " + 이름
const NAVER_WEB_SEARCH = "https://map.naver.com/p/search/";
const NAVER_REVIEW_SEARCH = "https://m.search.naver.com/search.naver?query=";

const NATURE = "자연·힐링";       // 장소(가게가 아닌 곳)로 다루는 종류
const SITE_TITLE = "강릉청년 놀줴이야 | 누릉하자";

const $ = (id) => document.getElementById(id);

// ===========================================================================
// 1. 데이터 불러오기·검사 (오류 상세는 운영자 진단용: 콘솔, 주소에 ?debug=1)
// ===========================================================================
const diag = { errors: [], warnings: [] };
let fatal = false;
let validPlaces = [];
let publicPasses = [];

function text(v) { return typeof v === "string" ? v.trim() : ""; }
function categoriesOf(place) {
  const raw = Array.isArray(place.category) ? place.category : [place.category];
  return raw.map(text).filter(Boolean);
}
function photosOf(place) {
  return [].concat(place["사진"] || []).map(text).filter(Boolean);
}
function areasOf(option) {
  return Array.isArray(option.areas) && option.areas.length ? option.areas : [option.value];
}
function hiddenAreas() {
  return Array.isArray(STEPS.area.hiddenAreas) ? STEPS.area.hiddenAreas : [];
}
function optionValues(step) { return STEPS[step].options.map((o) => o.value); }

function syntaxError(file, what) {
  const err = (window.DATA_FILE_ERRORS || {})[file];
  diag.errors.push(`${what}(${file})를 읽지 못했어요.${err && err.line ? ` ${err.line}번째 줄 또는 바로 윗줄을 확인하세요.` : ""}`);
}

function loadData() {
  if (typeof STEPS === "undefined" || typeof WANT_ORDER === "undefined" || typeof FIRST_STEP === "undefined") {
    syntaxError("flow.js", "단계 데이터");
    fatal = true;
  }
  if (typeof PLACES === "undefined" || !Array.isArray(PLACES)) {
    syntaxError("places.js", "가게 데이터");
    fatal = true;
  }
  if (fatal) return;

  const areas = STEPS.area.options.flatMap(areasOf).concat(hiddenAreas());
  const kinds = optionValues("want");
  const cafeKind = STEPS.want.options.find((o) => o.next === "cafeType");
  const cafeTypes = optionValues("cafeType");
  const ids = new Set();

  PLACES.forEach((place, i) => {
    const who = `${i + 1}번째 가게 "${place && place.name ? place.name : "(이름 없음)"}"`;
    if (!place || typeof place !== "object") { diag.errors.push(`${i + 1}번째 가게: { } 모양이 아니에요.`); return; }
    const problems = [];
    const area = text(place.area);
    const id = text(place.id);
    if (!text(place.name)) problems.push("name이 비어 있어요.");
    if (!/^[a-z0-9-]+$/.test(id)) problems.push(`id "${id}"는 영어 소문자·숫자·하이픈이어야 해요.`);
    else if (ids.has(id)) problems.push(`id "${id}"가 겹쳐요.`);
    if (!area) problems.push("area가 비어 있어요.");
    else if (!areas.includes(area)) problems.push(`area "${area}"는 없는 동네예요.`);
    const cats = categoriesOf(place);
    if (cats.length === 0) problems.push("category가 비어 있어요.");
    cats.filter((c) => !kinds.includes(c)).forEach((c) => problems.push(`category "${c}"는 없는 종류예요.`));
    if (cafeKind && cats.includes(cafeKind.value) && text(place.cafeType) && !cafeTypes.includes(text(place.cafeType))) {
      problems.push(`cafeType "${text(place.cafeType)}"는 없는 이름이에요.`);
    }
    const shared = text(place["네이버지도링크"]);
    if (shared && !/^https:\/\//.test(shared)) diag.warnings.push(`${who}: 네이버지도링크는 https:// 로 시작해야 해요. 지금은 검색어로 연결해요.`);
    problems.forEach((p) => diag.errors.push(`${who}: ${p}`));
    if (problems.length === 0) {
      ids.add(id);
      // 공개 동네가 아닌 곳은 목록·직접 주소·대안 어디에도 내보내지 않음
      if (!hiddenAreas().includes(area)) validPlaces.push(place);
    }
  });

  // 패스: 잘못된 관계(없는·비공개 가게)는 그 줄만 빼고, 남는 가게가 없으면 공개하지 않음
  if (typeof PASSES === "undefined" || !Array.isArray(PASSES)) {
    syntaxError("passes.js", "패스 데이터");
    return;
  }
  const passIds = new Set();
  PASSES.forEach((pass, i) => {
    const who = `${i + 1}번째 패스 "${pass && pass.name ? pass.name : "(이름 없음)"}"`;
    if (!pass || typeof pass !== "object") return;
    const id = text(pass.id);
    const status = text(pass.status);
    if (!/^[a-z0-9-]+$/.test(id) || passIds.has(id)) { diag.errors.push(`${who}: id를 확인하세요.`); return; }
    if (!["upcoming", "active", "ended"].includes(status)) return;   // draft·빈 상태는 비공개
    if (!text(pass.name)) { diag.errors.push(`${who}: name이 비어 있어요.`); return; }
    const items = (Array.isArray(pass.places) ? pass.places : []).filter((it) => {
      const ok = it && placeById(text(it.placeId));
      if (!ok) diag.errors.push(`${who}: 가게 id "${it && it.placeId}"를 찾을 수 없어 그 줄을 뺐어요.`);
      return ok;
    });
    if (items.length === 0) { diag.errors.push(`${who}: 이용할 수 있는 가게가 없어 공개하지 않아요.`); return; }
    passIds.add(id);
    publicPasses.push(Object.assign({}, pass, { id, status, places: items }));
  });
}

function showDiagnostics() {
  if (diag.errors.length || diag.warnings.length) {
    console.groupCollapsed(`[놀줴이야 진단] 고칠 곳 ${diag.errors.length}개 · 확인할 곳 ${diag.warnings.length}개`);
    diag.errors.forEach((e) => console.warn(e));
    diag.warnings.forEach((w) => console.info(w));
    console.groupEnd();
  }
  const box = $("notice");
  box.innerHTML = "";
  if (fatal) {
    box.append(el("p", null, "가게 정보를 불러오지 못했어요."));
    const retry = el("button", "btn btn-line", "다시 시도");
    retry.type = "button";
    retry.addEventListener("click", () => location.reload());
    box.append(retry);
    box.hidden = false;
  } else if (diag.errors.length) {
    box.append(el("p", null, "일부 가게 정보가 빠졌어요."));
    box.hidden = false;
  }
  if (new URLSearchParams(location.search).get("debug") === "1" && (diag.errors.length || diag.warnings.length)) {
    const d = el("details", "diag");
    d.append(el("summary", null, "운영자 진단"));
    [...diag.errors, ...diag.warnings].forEach((line) => d.append(el("p", null, line)));
    box.append(d);
    box.hidden = false;
  }
}

// ===========================================================================
// 2. 작은 도우미
// ===========================================================================
function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
}
function button(className, label, onClick) {
  const b = el("button", className, label);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}
function placeById(id) { return validPlaces.find((p) => text(p.id) === id) || null; }
function passById(id) { return publicPasses.find((p) => p.id === id) || null; }
function areaOption(value) { return STEPS.area.options.find((o) => o.value === value) || null; }
function kindOption(value) { return STEPS.want.options.find((o) => o.value === value) || null; }
function moodOption(value) { return STEPS.mood.options.find((o) => o.value === value) || null; }
function cafeOption(value) { return STEPS.cafeType.options.find((o) => o.value === value) || null; }
function inArea(place, option) { return areasOf(option).includes(text(place.area)); }
function isNature(place) { return categoriesOf(place).includes(NATURE); }
function kindText(place) {
  return categoriesOf(place).map((c) => (kindOption(c) || {}).label || c).join(" · ");
}
function stepName(step) {
  return (typeof STEP_NAMES !== "undefined" && STEP_NAMES[step]) || STEPS[step].title;
}
// 마지막 글자에 받침이 있는지 (와/과, 을/를 고르기)
function hasFinal(word) {
  const code = word.charCodeAt(word.length - 1);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
}
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// 방문 중 고정되는 순서: 같은 조건으로 돌아오면 같은 순서
function sessionSeed() {
  let seed = sessionStorage.getItem("knug-seed");
  if (!seed) { seed = String(Math.floor(Math.random() * 1e9)); sessionStorage.setItem("knug-seed", seed); }
  return Number(seed);
}
function seededShuffle(items, key) {
  let h = sessionSeed();
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ===========================================================================
// 3. 상태와 주소
// ===========================================================================
const state = {
  view: "home",          // home · list · place · pass · notfound
  tab: "store",          // 홈 탭: store · pass
  placeId: null,
  passId: null,
  filters: { area: null, kind: null, mood: [], cafe: null },   // 결과 목록의 조건
  flow: null             // 가게 찾기 진행 상태 (탭을 바꿔도 유지)
};

function filtersFromParams(p) {
  const f = { area: null, kind: null, mood: [], cafe: null };
  if (areaOption(p.get("area"))) f.area = p.get("area");
  if (kindOption(p.get("kind"))) f.kind = p.get("kind");
  const moods = (p.get("mood") || "").split(",").filter((v) => moodOption(v));
  f.mood = [...new Set(moods)].slice(0, STEPS.mood.maxPick || 3);
  const kind = kindOption(f.kind);
  if (kind && kind.next && cafeOption(p.get("cafe"))) f.cafe = p.get("cafe");
  return f;
}

function readUrl() {
  const p = new URLSearchParams(location.search);
  if (p.has("place")) {
    state.view = placeById(p.get("place")) ? "place" : "notfound";
    state.placeId = p.get("place");
    return;
  }
  if (p.has("pass")) {
    state.view = passById(p.get("pass")) ? "pass" : "notfound";
    state.passId = p.get("pass");
    return;
  }
  const view = p.get("view");
  if (view === "list") {
    state.view = "list";
    state.filters = filtersFromParams(p);
    return;
  }
  if (view && view !== "home") { state.view = "notfound"; return; }
  const tab = p.get("tab");
  if (tab && tab !== "pass" && tab !== "store") { state.view = "notfound"; return; }
  state.view = "home";
  state.tab = tab === "pass" ? "pass" : "store";
}

function listQuery(f) {
  const q = new URLSearchParams({ view: "list" });
  if (f.area) q.set("area", f.area);
  if (f.kind) q.set("kind", f.kind);
  if (f.mood.length) q.set("mood", f.mood.join(","));
  if (f.cafe) q.set("cafe", f.cafe);
  return q;
}

function urlFor(target) {
  const base = location.pathname;
  if (target.view === "place") return `${base}?place=${encodeURIComponent(target.placeId)}`;
  if (target.view === "pass") return `${base}?pass=${encodeURIComponent(target.passId)}`;
  if (target.view === "list") return `${base}?${listQuery(target.filters).toString()}`;
  if (target.view === "home" && target.tab === "pass") return `${base}?tab=pass`;
  return base;
}

// 화면 이동: 지금 화면의 스크롤 위치를 기록해 두고 새 주소로
function go(target, opts = {}) {
  const cur = history.state || {};
  history.replaceState(Object.assign({}, cur, { scrollY: window.scrollY }), "");
  const entry = {
    inApp: true,
    from: opts.from || null            // "pass:<id>" 처럼 돌아갈 곳
  };
  const url = urlFor(target);
  if (opts.replace) history.replaceState(Object.assign({}, cur, entry), "", url);
  else history.pushState(entry, "", url);
  readUrl();
  render({ focus: true, scroll: opts.keepScroll ? null : 0 });
}

window.addEventListener("popstate", () => {
  readUrl();
  const s = history.state || {};
  render({ focus: true, scroll: s.scrollY || 0, returnPlace: s.returnPlace });
});

// 목록으로: 앱 안에서 왔으면 뒤로(위치·선택 복원), 직접 들어왔으면 목록으로
function goBackOr(target) {
  const s = history.state || {};
  if (s.inApp) history.back();
  else go(target, { replace: true });
}

// ===========================================================================
// 4. 추천 계산 (원래 규칙: 종류·카페 종류로 좁히고 동네로 나눔)
// ===========================================================================
function orderedKinds(moods) {
  const options = STEPS.want.options.slice();
  const rules = moods.map((v) => WANT_ORDER[v]).filter(Boolean);
  if (rules.length === 0) return options;
  const pick = (values) => [...new Set(values)].map((v) => options.find((o) => o.value === v)).filter(Boolean);
  const front = pick(rules.flatMap((r) => r.front || []));
  const back = pick(rules.flatMap((r) => r.back || [])).filter((o) => !front.includes(o));
  const middle = options.filter((o) => !front.includes(o) && !back.includes(o));
  return [...front, ...middle, ...back];
}

function matches(place, f) {
  if (f.kind && !categoriesOf(place).includes(f.kind)) return false;
  if (f.cafe && text(place.cafeType) !== f.cafe) return false;
  return true;
}

// 섞는 순서는 종류·동네로만 정함 (상황을 바꿔도 같은 후보의 기본 순서는 같게)
function filterKey(f) { return [f.kind || "", f.cafe || "", f.area || ""].join("|"); }

// 상황 근거 (place-moods.js): 고른 상황 중 근거가 있는 서로 다른 상황 수
function moodTags(place) {
  const map = typeof PLACE_MOODS !== "undefined" && PLACE_MOODS ? PLACE_MOODS : {};
  const tags = map[text(place.id)];
  return Array.isArray(tags) ? tags.filter((t) => t && moodOption(t.mood) && text(t.reason)) : [];
}
function moodScore(place, moods) {
  const have = new Set(moodTags(place).map((t) => t.mood));
  return moods.filter((m) => have.has(m)).length;
}
// 이유 한 줄: 고른 상황 순서대로 처음 맞는 근거
function moodReason(place, moods) {
  const tags = moodTags(place);
  for (const m of moods) {
    const t = tags.find((x) => x.mood === m);
    if (t) return text(t.reason);
  }
  return "";
}

// 종류·동네로 좁히고, 그룹(선택한 동네 / 다른 동네) 안에서 상황이 많이 맞는 순. 동점은 섞은 순서 그대로
function computeResults(f) {
  const found = seededShuffle(validPlaces.filter((p) => matches(p, f)), filterKey(f));
  const byMood = (list) => list
    .map((p, i) => ({ p, i, s: moodScore(p, f.mood) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
  const area = areaOption(f.area);
  const same = byMood(area ? found.filter((p) => inArea(p, area)) : found);
  const others = byMood(area ? found.filter((p) => !inArea(p, area)) : []);
  return { found, same, others, area };
}

// 일치하는 곳이 없을 때: 이 동네(또는 강릉 전체)에 실제로 있는 다른 종류
function alternativeKinds(f) {
  const area = areaOption(f.area);
  const pool = area ? validPlaces.filter((p) => inArea(p, area)) : validPlaces;
  const have = new Set(pool.flatMap(categoriesOf));
  return orderedKinds(f.mood).filter((o) => have.has(o.value) && o.value !== f.kind);
}

// ===========================================================================
// 4-1. 배경 풍경: 화면이 뜰 때마다 무작위 한 장 (바로 전과 다른 사진)
// ===========================================================================
const BACKDROPS = [
  "images/bg/pine-beach-2.jpg",
  "images/bg/gyeongpo-coast.jpg",
  "images/bg/rock-moon.jpg",
  "images/bg/sunrise-rocks.jpg",
  "images/bg/harbor-boats.jpg",
  "images/bg/gyeongpo-lake.jpg",
  "images/bg/sun-cruise.jpg"
];
let lastBackdrop = -1;
function changeBackdrop() {
  const box = $("backdrop");
  if (!box || BACKDROPS.length === 0) return;
  let i = Math.floor(Math.random() * BACKDROPS.length);
  if (BACKDROPS.length > 1 && i === lastBackdrop) i = (i + 1) % BACKDROPS.length;
  lastBackdrop = i;
  const src = BACKDROPS[i];
  // 다 불러온 뒤에 바꿔서 빈 화면이 깜빡이지 않게. 못 불러오면 흰 바탕 그대로
  const img = new Image();
  img.onload = () => {
    box.style.backgroundImage = `url("${src}")`;
    box.classList.add("is-on");
  };
  img.src = src;
}

// ===========================================================================
// 5. 그리기
// ===========================================================================
function render(opts = {}) {
  const view = $("view");
  view.innerHTML = "";
  view.dataset.view = state.view;
  // 화면이 새로 뜰 때마다 배경 풍경을 바꿈 (같은 화면 안에서 고르기만 할 때는 그대로)
  if (opts.newScreen !== false) changeBackdrop();
  if (fatal) {
    document.title = SITE_TITLE;
    return;
  }
  let heading;
  if (state.view === "home") heading = renderHome(view);
  else if (state.view === "list") heading = renderList(view);
  else if (state.view === "place") heading = renderPlace(view, placeById(state.placeId));
  else if (state.view === "pass") heading = renderPassPage(view, passById(state.passId));
  else heading = renderNotFound(view);

  if (opts.scroll != null) window.scrollTo(0, opts.scroll);
  // 상세에서 돌아왔으면 그 가게 줄로, 아니면 화면 제목으로 포커스
  const back = opts.returnPlace && view.querySelector(`[data-place-id="${CSS.escape(opts.returnPlace)}"]`);
  if (back) back.focus({ preventScroll: true });
  else if (opts.focus && heading) heading.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// 5-1. 홈
// ---------------------------------------------------------------------------
function featuredPlaces() {
  return validPlaces.filter((p) => photosOf(p).length > 0);
}
// 사진이 없는 날 보여 줄 대표 가게: 같은 방문 중 고정
function featuredPlace() {
  let id = sessionStorage.getItem("knug-featured");
  if (!placeById(id || "")) {
    const pool = validPlaces.filter((p) => !isNature(p));
    const pick = pool[Math.floor(Math.random() * pool.length)] || validPlaces[0];
    id = pick ? text(pick.id) : "";
    sessionStorage.setItem("knug-featured", id);
  }
  return placeById(id);
}

function renderHome(view) {
  document.title = SITE_TITLE;
  const photos = featuredPlaces();
  const intro = el("section", "home-intro wrap");
  const h1 = el("h1", "home-title");
  h1.tabIndex = -1;
  // 한 구절씩 한 줄로 (사이 빈칸은 화면 읽기 프로그램이 붙여 읽지 않게)
  ["여가를 누리자", "강릉을 누리자", "누릉하자!"].forEach((line, i) => {
    if (i > 0) h1.append(" ");
    h1.append(el("span", "home-title-line", line));
  });
  intro.append(h1);
  if (photos.length) {
    // 사진과 소개: 모바일은 위아래, 데스크톱은 7 : 5
    const top = el("div", "home-top");
    top.append(renderHero(photos), intro);
    view.append(top);
  } else {
    view.append(intro);
  }

  // 두 진입점: 가게 찾기 · 누릉하자
  const tabs = el("div", "tabs wrap");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "살펴볼 내용");
  const panel = el("div", "tab-panel");
  panel.id = "home-panel";
  panel.setAttribute("role", "tabpanel");
  [["store", "가게 찾기"], ["pass", "누릉하자"]].forEach(([key, label]) => {
    const t = button("tab", label, () => switchTab(key));
    t.dataset.tab = key;
    t.id = `tab-${key}`;
    t.setAttribute("role", "tab");
    t.setAttribute("aria-selected", String(state.tab === key));
    t.setAttribute("aria-controls", "home-panel");
    t.tabIndex = state.tab === key ? 0 : -1;
    tabs.append(t);
  });
  // 좌우 화살표로 탭 이동
  tabs.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    switchTab(state.tab === "store" ? "pass" : "store");
  });
  panel.setAttribute("aria-labelledby", `tab-${state.tab}`);
  view.append(tabs, panel);

  if (state.tab === "pass") {
    panel.append(renderPassOverview());
    return h1;
  }

  // 사진이 없는 날: 첫 질문 위에 대표 가게 한 곳을 짧게
  if (!photos.length) {
    const pick = featuredPlace();
    if (pick) panel.append(renderFeatured(pick));
  }
  panel.append(renderFlow());
  panel.append(renderPassLine());
  return h1;
}

// 탭을 바꿔도 가게 찾기의 선택과 진행 단계는 그대로 (state.flow)
function switchTab(key) {
  if (state.tab === key) return;
  go({ view: "home", tab: key }, { replace: true, keepScroll: true });
  const t = document.querySelector(`.tab[data-tab="${key}"]`);
  if (t) t.focus();
}

function renderFeatured(place) {
  const box = el("section", "featured wrap");
  box.setAttribute("aria-label", "오늘 소개하는 가게");
  const a = el("a", "featured-link");
  a.href = urlFor({ view: "place", placeId: text(place.id) });
  a.setAttribute("aria-label", `${text(place.name)} 상세 보기`);
  a.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openPlace(place);
  });
  a.append(el("span", "featured-name", text(place.name)));
  if (text(place.intro)) a.append(el("span", "featured-intro", text(place.intro)));
  box.append(a);
  return box;
}

// 등록 사진이 있는 가게만: 넓은 사진 + 동네·가게명. 두 장 이상이면 이전·다음
function renderHero(places) {
  const hero = el("section", "hero");
  hero.setAttribute("aria-label", "강릉의 가게");
  const track = el("div", "hero-track");
  places.forEach((p) => {
    const slide = el("a", "hero-slide");
    slide.href = urlFor({ view: "place", placeId: text(p.id) });
    slide.setAttribute("aria-label", `${text(p.name)} 상세 보기`);
    slide.addEventListener("click", (e) => { e.preventDefault(); openPlace(p); });
    const img = el("img");
    img.src = photosOf(p)[0];
    img.alt = "";
    img.addEventListener("error", () => slide.remove());
    const cap = el("span", "hero-caption");
    cap.append(el("span", "hero-area", text(p.area)), el("span", "hero-name", text(p.name)));
    slide.append(img, cap);
    track.append(slide);
  });
  hero.append(track);
  if (places.length > 1) {
    const ctrl = el("div", "hero-controls wrap");
    const count = el("span", "hero-count", `1 / ${places.length}`);
    const move = (d) => track.scrollBy({ left: d * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
    track.addEventListener("scroll", () => {
      count.textContent = `${Math.round(track.scrollLeft / track.clientWidth) + 1} / ${places.length}`;
    }, { passive: true });
    ctrl.append(button("btn-icon", "이전", () => move(-1)), count, button("btn-icon", "다음", () => move(1)));
    hero.append(ctrl);
  }
  return hero;
}

// 가게 찾기 아래 '누릉하자 알아보기' (옅은 물결색 면)
function renderPassLine() {
  const box = el("section", "pass-line");
  const inner = el("div", "wrap");
  inner.append(button("pass-line-link", "누릉하자 알아보기", () => go({ view: "home", tab: "pass" })));
  const active = publicPasses.filter((p) => p.status === "active");
  if (active.length === 1 && passSentence(active[0])) inner.append(el("p", "pass-line-text", passSentence(active[0])));
  box.append(inner);
  return box;
}

// ---------------------------------------------------------------------------
// 5-2. 가게 찾기: 상황 → 종류 → 동네 → 결과
// ---------------------------------------------------------------------------
const ICONS = {
  mood: { src: "images/icon-situation.png", cls: "cond-icon" },
  area: { src: "images/icon-location.png", cls: "cond-icon" },
  want: { src: "images/icon-kind.png", cls: "cond-icon cond-icon-line" }
};

// flow.js 순서: mood → want → (보기에 next 가 있으면 그 단계) → area
function flowSteps(answers) {
  const order = [];
  let step = FIRST_STEP;
  while (step && !order.includes(step)) {
    order.push(step);
    if (step === "want") {
      const kind = kindOption(answers.want);
      if (kind && kind.next && !order.includes(kind.next)) { order.push(kind.next); }
    }
    step = NEXT_STEP[step];
  }
  return order.filter((s) => STEPS[s]);
}

function answerText(step, answers) {
  if (step === "mood") return answers.mood.map((v) => moodOption(v).label).join(" · ");
  if (step === "want") return answers.want ? kindOption(answers.want).label : "";
  if (step === "cafeType") return answers.cafeType ? cafeOption(answers.cafeType).label : "";
  if (step === "area") return answers.area === undefined ? "" : answers.area ? areaOption(answers.area).label : "전체";
  return "";
}
function isAnswered(step, answers) {
  if (step === "mood") return answers.mood.length > 0;
  if (step === "area") return answers.area !== undefined;
  return !!answers[step];
}

// 단계 표시: '상황 · 종류 · 동네'. 지금 단계는 남색 밑줄, 답한 단계는 값과 함께 눌러서 고침
function renderStepBar(answers, current, onEdit) {
  const nav = el("ol", "stepbar");
  nav.setAttribute("aria-label", "조건 바꾸기");
  flowSteps(answers).forEach((step) => {
    const li = el("li");
    const done = isAnswered(step, answers);
    const b = el("button", "step");
    b.type = "button";
    b.append(el("span", "step-name", stepName(step)));
    if (done) b.append(el("span", "step-value", answerText(step, answers)));
    if (step === current) {
      b.classList.add("is-current");
      b.setAttribute("aria-current", "step");
    }
    if (done && step !== current) {
      b.setAttribute("aria-label", `${stepName(step)} 바꾸기 (지금: ${answerText(step, answers)})`);
      b.addEventListener("click", () => onEdit(step));
    } else {
      b.disabled = true;
    }
    li.append(b);
    nav.append(li);
  });
  return nav;
}

function panelHead(stepKey, title, note) {
  const head = el("div", "panel-head");
  const icon = ICONS[stepKey];
  if (icon) {
    const img = el("img", icon.cls);
    img.src = icon.src;
    img.alt = "";
    head.append(img);
  }
  const words = el("div");
  const h = el("h2", "panel-title", title);
  h.tabIndex = -1;
  words.append(h);
  if (note) words.append(el("p", "panel-note", note));
  head.append(words);
  return head;
}

function renderFlow() {
  const f = state.flow;
  const box = el("section", "flow wrap");
  box.setAttribute("aria-label", "가게 찾기");
  box.append(renderStepBar(f.answers, f.step, editStep));
  const q = el("div", "question");
  const steps = flowSteps(f.answers);
  const index = steps.indexOf(f.step);

  if (f.step === "mood") {
    q.append(panelHead("mood", STEPS.mood.title, "세 가지까지 골라요."));
    q.append(moodChoices(f.draftMood, () => rerenderFlow(null)));
    const act = el("div", "panel-actions");
    if (f.draftMood.length) act.append(button("btn-text", "선택 지우기", () => { f.draftMood = []; rerenderFlow(".question .panel-title"); }));
    const max = STEPS.mood.maxPick || 3;
    const next = button("btn btn-primary", f.draftMood.length ? `다음 (${f.draftMood.length}/${max})` : "다음", () => {
      f.answers.mood = f.draftMood.slice();
      moveFlow(1);
    });
    next.disabled = f.draftMood.length === 0;
    act.append(next);
    q.append(act);
  } else if (f.step === "want") {
    q.append(panelHead("want", STEPS.want.title));
    q.append(kindChoices(f.answers.want, f.answers.mood, (opt) => {
      if (f.answers.want !== opt.value) f.answers.cafeType = null;
      f.answers.want = opt.value;
      moveFlow(1);
    }));
  } else if (f.step === "cafeType") {
    q.append(panelHead(null, STEPS.cafeType.title));
    const list = el("ul", "choice-list");
    STEPS.cafeType.options.forEach((o) => {
      const li = el("li");
      const b = button("choice", o.label, () => { f.answers.cafeType = o.value; moveFlow(1); });
      b.setAttribute("aria-pressed", String(f.answers.cafeType === o.value));
      li.append(b);
      list.append(li);
    });
    q.append(list);
  } else if (f.step === "area") {
    q.append(panelHead("area", STEPS.area.title));
    q.append(areaChoices(f.answers.area, (value) => {
      f.answers.area = value;
      finishFlow();
    }));
  }

  if (index > 0) {
    const nav = el("div", "flow-nav");
    nav.append(button("btn-text", "이전", () => moveFlow(-1)));
    nav.append(button("btn-text", "다시 고르기", resetFlow));
    q.append(nav);
  }
  box.append(q);
  return box;
}

function rerenderFlow(focusSel) {
  const old = document.querySelector(".flow");
  if (!old) return;
  const fresh = renderFlow();
  old.replaceWith(fresh);
  const target = focusSel && fresh.querySelector(focusSel);
  if (target) target.focus();
}

function moveFlow(dir) {
  const f = state.flow;
  const steps = flowSteps(f.answers);
  const next = steps[steps.indexOf(f.step) + dir];
  if (!next) return;
  f.step = next;
  if (next === "mood") f.draftMood = f.answers.mood.slice();
  rerenderFlow(".question .panel-title");
}

// 답한 단계 고치기: 기존 답을 미리 골라 두고 그 단계부터 다시 확인
function editStep(step) {
  const f = state.flow;
  f.step = step;
  if (step === "mood") f.draftMood = f.answers.mood.slice();
  if (state.view !== "home" || state.tab !== "store") {
    go({ view: "home", tab: "store" });
    const flow = document.querySelector(".flow");
    if (flow) flow.scrollIntoView({ block: "start" });
  } else {
    rerenderFlow(null);
  }
  const t = document.querySelector(".question .panel-title");
  if (t) t.focus({ preventScroll: true });
}

function resetFlow() {
  state.flow = newFlow();
  if (state.view !== "home" || state.tab !== "store") go({ view: "home", tab: "store" });
  else rerenderFlow(null);
  const t = document.querySelector(".question .panel-title");
  if (t) t.focus({ preventScroll: true });
}

function newFlow() {
  return { step: FIRST_STEP, answers: { mood: [], want: null, cafeType: null, area: undefined }, draftMood: [] };
}

function finishFlow() {
  const a = state.flow.answers;
  const kind = kindOption(a.want);
  state.filters = { area: a.area || null, kind: a.want, mood: a.mood.slice(), cafe: kind && kind.next ? a.cafeType : null };
  go({ view: "list", filters: state.filters });
}

// 동네: 전체 + 세 묶음
function areaChoices(current, onPick) {
  const list = el("ul", "choice-list");
  [{ value: null, label: "전체" }, ...STEPS.area.options].forEach((o) => {
    const li = el("li");
    const b = button("choice", o.label, () => onPick(o.value));
    b.setAttribute("aria-pressed", String(current !== undefined && (current || null) === o.value));
    li.append(b);
    list.append(li);
  });
  return list;
}

// 종류: 2열 3행 (상황에 따라 순서만 바뀜)
function kindChoices(current, moods, onPick) {
  const grid = el("ul", "kind-grid");
  orderedKinds(moods).forEach((o) => {
    const li = el("li");
    const b = button("kind", o.label, () => onPick(o));
    b.setAttribute("aria-pressed", String(current === o.value));
    li.append(b);
    grid.append(li);
  });
  return grid;
}

// 상황: 복수 선택 + 체크. 같은 묶음(시간·식사·누구와)은 하나만, 세 가지까지
function moodChoices(draft, onChange) {
  const wrap = el("div");
  const max = STEPS.mood.maxPick || 3;
  const status = el("p", "choice-status");
  status.setAttribute("role", "status");
  status.textContent = draft.length ? `${draft.length}개 선택` : "";
  const list = el("ul", "choice-list");
  STEPS.mood.options.forEach((o, i, all) => {
    const li = el("li");
    if (i > 0 && o.group && o.group !== all[i - 1].group) li.className = "group-start";
    const b = button("choice choice-check", o.label, () => {
      const at = draft.indexOf(o.value);
      const same = o.group ? all.find((x) => x.group === o.group && x.value !== o.value && draft.includes(x.value)) : null;
      if (at >= 0) draft.splice(at, 1);
      else if (same) draft.splice(draft.indexOf(same.value), 1, o.value);
      else if (draft.length < max) draft.push(o.value);
      else { status.textContent = "세 가지까지 고를 수 있어요."; return; }   // 고른 값은 그대로 둠
      onChange();
      const again = document.querySelector(`.choice-check[data-value="${CSS.escape(o.value)}"]`);
      if (again) again.focus();
    });
    b.dataset.value = o.value;
    b.setAttribute("aria-pressed", String(draft.includes(o.value)));
    li.append(b);
    list.append(li);
  });
  wrap.append(status, list);
  return wrap;
}

// ---------------------------------------------------------------------------
// 5-3. 결과 목록
// ---------------------------------------------------------------------------
function placeRows(places, moods) {
  const list = el("ol", "place-list");
  places.forEach((p) => {
    const li = el("li", "place-row");
    const a = el("a", "place-link");
    a.href = urlFor({ view: "place", placeId: text(p.id) });
    a.dataset.placeId = text(p.id);
    a.setAttribute("aria-label", `${text(p.name)} 상세 보기`);
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;   // 새 탭으로 열기는 그대로
      e.preventDefault();
      openPlace(p);
    });
    const words = el("span", "place-words");
    words.append(el("span", "place-name", text(p.name)));
    words.append(el("span", "place-meta", `${text(p.area)} · ${kindText(p)}`));
    if (text(p.intro)) words.append(el("span", "place-intro", text(p.intro)));
    const reason = moods ? moodReason(p, moods) : "";
    if (reason) words.append(el("span", "place-reason", reason));
    a.append(words);
    const photo = photosOf(p)[0];
    if (photo) {
      const thumb = el("span", "place-thumb");
      const img = el("img");
      img.src = photo;
      img.alt = "";
      img.loading = "lazy";
      img.addEventListener("error", () => thumb.remove());
      thumb.append(img);
      a.append(thumb);
    }
    li.append(a);
    list.append(li);
  });
  return list;
}

function openPlace(place, opts = {}) {
  // 돌아올 때 이 가게 줄로 포커스를 돌려주려고 지금 기록에 적어 둠
  history.replaceState(Object.assign({}, history.state, { returnPlace: text(place.id) }), "");
  go({ view: "place", placeId: text(place.id) }, { from: opts.from || null });
}

function listTitle(f) {
  return f.area ? `${areaOption(f.area).label}에서 찾은 곳` : "강릉에서 찾은 곳";
}

// 결과의 조건을 가게 찾기 상태로 옮김 (공유 링크로 들어와도 고치기가 되게)
function flowFromFilters(f) {
  return {
    step: "area",
    answers: { mood: f.mood.slice(), want: f.kind, cafeType: f.cafe, area: f.area || null },
    draftMood: f.mood.slice()
  };
}

function conditionText(f) {
  const parts = [];
  if (f.mood.length) parts.push(f.mood.map((v) => moodOption(v).label).join(" · "));
  if (f.kind) parts.push(kindOption(f.kind).label + (f.cafe ? ` · ${cafeOption(f.cafe).label}` : ""));
  parts.push(f.area ? areaOption(f.area).label : "전체");
  return parts.join(" · ");
}

function renderList(view) {
  const f = state.filters;
  state.flow = flowFromFilters(f);
  const r = computeResults(f);
  const where = f.area ? areaOption(f.area).label : "강릉";
  document.title = `${where}에서 갈 만한 곳 | 강릉청년 놀줴이야`;

  const head = el("section", "list-head wrap");
  const h1 = el("h1", "list-title", listTitle(f));
  h1.tabIndex = -1;
  head.append(h1);
  const shown = f.area ? r.same.length : r.found.length;
  head.append(el("p", "list-count", `${shown}곳`));
  head.append(el("p", "list-meta", conditionText(f)));
  head.append(renderStepBar(state.flow.answers, null, editStep));
  const tools = el("div", "list-tools");
  tools.append(button("btn-text", "다시 고르기", resetFlow));
  tools.append(button("btn-text", "목록 공유", () => shareCurrent()));
  head.append(tools);
  view.append(head);

  const body = el("section", "list-body wrap");
  body.setAttribute("aria-label", "찾은 곳");

  if (!f.kind) {
    // 종류 없이 들어온 주소: 종류부터 고르게
    body.append(el("p", "list-message", "종류를 고르면 가게를 볼 수 있어요."));
    body.append(kindChoices(null, f.mood, (opt) => go({ view: "list", filters: Object.assign({}, f, { kind: opt.value, cafe: null }) })));
  } else if (r.found.length === 0) {
    body.append(el("p", "list-message", "조건에 맞는 곳이 없어요."));
    body.append(otherKinds(f));
  } else {
    if (f.area && r.same.length === 0) body.append(el("p", "list-message", "이 동네에는 아직 등록된 곳이 없어요."));
    if (r.same.length) body.append(placeRows(r.same, f.mood));
    if (r.others.length) {
      const d = el("details", "others");
      d.open = r.same.length === 0;
      d.append(el("summary", null, `다른 동네 보기 · ${r.others.length}곳`));
      STEPS.area.options.forEach((o) => {
        const group = r.others.filter((p) => inArea(p, o));
        if (!group.length) return;
        d.append(el("h3", "group-title", `${o.label} · ${group.length}곳`), placeRows(group, f.mood));
      });
      body.append(d);
    }
    const more = otherKinds(f);
    if (more.childNodes.length) body.append(more);
  }
  view.append(body);
  return h1;
}

// '다른 종류 보기': 이 동네(또는 강릉 전체)에 실제로 있는 종류만
function otherKinds(f) {
  const box = el("div", "more-kinds");
  const alts = alternativeKinds(f);
  if (!alts.length) return box;
  box.append(el("h2", "sub-title", "다른 종류 보기"));
  const row = el("div", "chip-row");
  alts.forEach((o) => row.append(button("btn btn-line", o.label, () => go({ view: "list", filters: Object.assign({}, f, { kind: o.value, cafe: null }) }))));
  box.append(row);
  return box;
}

// ---------------------------------------------------------------------------
// 5-5. 가게 상세
// ---------------------------------------------------------------------------
const DETAIL_FIELDS = [
  ["menu", "대표 메뉴"],
  ["price", "가격"],
  ["hours", "영업시간"],
  ["address", "주소"],
  ["when", "이럴 때 좋아요"],
  ["tip", "방문 전 확인"]
];

function renderPlace(view, place) {
  const nature = isNature(place);
  const name = text(place.name);
  document.title = `${name} · ${text(place.area)} | 강릉청년 놀줴이야`;
  const s = history.state || {};
  const fromPass = s.from && s.from.startsWith("pass:") ? passById(s.from.slice(5)) : null;

  const bar = el("div", "detail-bar wrap");
  if (fromPass) bar.append(button("btn-text back-link", "패스로 돌아가기", () => goBackOr({ view: "pass", passId: fromPass.id })));
  else bar.append(button("btn-text back-link", "목록으로", () => goBackOr({ view: "list", filters: state.filters })));
  const close = button("btn-text", "닫기", () => goBackOr({ view: "home", tab: "store" }));
  close.setAttribute("aria-label", `${name} 상세 닫기`);
  bar.append(close);
  view.append(bar);

  const photos = photosOf(place);
  const article = el("article", "detail wrap");
  if (photos[0]) article.append(photoFigure(photos[0], "detail-photo"));

  const head = el("header", "detail-head");
  const h1 = el("h1", "detail-name", name);
  h1.tabIndex = -1;
  head.append(h1, el("p", "detail-meta", `${text(place.area)} · ${kindText(place)}`));
  if (text(place.intro)) head.append(el("p", "detail-intro", text(place.intro)));
  article.append(head);

  // 메뉴·가격은 사진과 소개 가까이
  const dl = el("dl", "detail-fields");
  DETAIL_FIELDS.forEach(([key, label]) => {
    if (nature && (key === "menu" || key === "price")) return;
    const value = text(place[key]);
    if (!value) return;
    dl.append(el("dt", null, key === "address" && nature ? "위치" : label), el("dd", null, value));
  });
  if (dl.children.length) article.append(dl);

  if (photos.length >= 3) {
    const small = el("div", "detail-photos-small");
    photos.slice(1, 3).forEach((src) => small.append(photoFigure(src, "detail-photo-small")));
    article.append(small);
  } else if (photos.length === 2) {
    article.append(photoFigure(photos[1], "detail-photo-sub"));
  }

  // 지도 · 리뷰 · 공유
  const actions = el("div", "detail-actions");
  const map = el("a", "link-out", "네이버 지도");
  map.href = naverWebUrl(place);
  map.target = "_blank";
  map.rel = "noopener noreferrer";
  map.setAttribute("aria-label", `${name} 네이버 지도 열기 (새 창)`);
  const review = el("a", "link-out", "네이버 리뷰");
  review.href = naverReviewUrl(place);
  review.target = "_blank";
  review.rel = "noopener noreferrer";
  review.setAttribute("aria-label", `${name} 리뷰 보기 (새 창)`);
  const share = button("btn btn-line", nature ? "장소 공유" : "가게 공유", () => shareCurrent());
  actions.append(map, review, share);
  article.append(actions);

  // 이 가게에서 쓰는 패스 (검증된 관계만)
  const passes = publicPasses.filter((p) => p.status !== "ended" && p.places.some((it) => text(it.placeId) === text(place.id)));
  if (passes.length) {
    const sec = el("section", "detail-pass");
    sec.append(el("h2", "sub-title", "이 가게에서 쓰는 패스"));
    passes.forEach((p) => {
      const it = p.places.find((x) => text(x.placeId) === text(place.id));
      const box = el("div", "detail-pass-item");
      box.append(el("p", "detail-pass-name", text(p.name)));
      if (text(it.item)) box.append(el("p", null, `이곳에서: ${text(it.item)}`));
      if (text(it.note)) box.append(el("p", "detail-pass-note", text(it.note)));
      box.append(button("btn btn-line", "누릉하자 보기", () => go({ view: "pass", passId: p.id })));
      sec.append(box);
    });
    article.append(sec);
  }
  view.append(article);
  return h1;
}

function photoFigure(src, cls) {
  const fig = el("figure", cls);
  const img = el("img");
  img.src = src;
  img.alt = "";
  img.loading = "lazy";
  img.addEventListener("error", () => fig.remove());
  fig.append(img);
  return fig;
}

// ---------------------------------------------------------------------------
// 5-6. 누릉하자
// ---------------------------------------------------------------------------
function passSentence(pass) {
  if (text(pass.summary)) return text(pass.summary);
  const items = pass.places.filter((it) => text(it.item));
  if (pass.mode === "choose" && pass.chooseCount > 0) {
    return `${pass.places.length}곳 중 ${pass.chooseCount}곳을 골라 이용해요.`;
  }
  if (pass.mode === "all" && items.length >= 2) {
    // '{가게 A}의 {항목 A}와 {가게 B}의 {항목 B}를 함께 이용해요.'
    const parts = items.map((it) => `${text(placeById(text(it.placeId)).name)}의 ${text(it.item)}`);
    const last = parts.pop();
    const before = parts[parts.length - 1];
    return `${parts.join(", ")}${hasFinal(before) ? "과" : "와"} ${last}${hasFinal(last) ? "을" : "를"} 함께 이용해요.`;
  }
  return "";
}

function renderPassOverview() {
  const sec = el("section", "pass-intro");
  const inner = el("div", "wrap");
  const h = el("h2", "pass-title", "누릉하자");
  inner.append(h);
  const shown = publicPasses.filter((p) => p.status !== "ended");
  if (publicPasses.length === 0) {
    inner.append(el("p", "pass-lead", "강릉의 누릉하자를 소개해요."));
    inner.append(el("p", "pass-status", "패스 구성과 이용 조건은 준비 중이에요."));
    const row = el("div", "chip-row");
    row.append(button("btn btn-primary", "가게 둘러보기", () => go({ view: "home", tab: "store" })));
    row.append(button("btn btn-line", "패스 소개 공유", () => shareCurrent()));
    inner.append(row);
  } else {
    inner.append(el("p", "pass-lead", "여러 가게에서 쓸 수 있는 혜택을 한데 묶은 패스예요."));
    const list = el("ul", "pass-list");
    (shown.length ? shown : publicPasses).forEach((p) => {
      const li = el("li");
      const a = el("a", "pass-link");
      a.href = urlFor({ view: "pass", passId: p.id });
      a.addEventListener("click", (e) => { e.preventDefault(); go({ view: "pass", passId: p.id }); });
      a.append(el("span", "pass-link-name", text(p.name)));
      const sentence = passSentence(p);
      if (sentence) a.append(el("span", "pass-link-text", sentence));
      a.append(el("span", "pass-link-status", statusText(p)));
      li.append(a);
      list.append(li);
    });
    inner.append(list);
    inner.append(button("btn btn-line", "패스 소개 공유", () => shareCurrent()));
  }
  sec.append(inner);
  return sec;
}

function statusText(p) {
  if (p.status === "upcoming") return "공개 예정";
  if (p.status === "ended") return "이용 기간 종료";
  return "이용 가능";
}
function won(n) { return `${Number(n).toLocaleString("ko-KR")}원`; }

function renderPassPage(view, pass) {
  document.title = `${text(pass.name)} | 강릉청년 놀줴이야`;
  const bar = el("div", "detail-bar wrap");
  bar.append(button("btn-text back-link", "패스 소개로", () => goBackOr({ view: "home", tab: "pass" })));
  view.append(bar);

  const top = el("section", "pass-intro");
  const inner = el("div", "wrap");
  const h1 = el("h1", "pass-title", text(pass.name));
  h1.tabIndex = -1;
  inner.append(h1);
  const sentence = passSentence(pass);
  if (sentence) inner.append(el("p", "pass-lead", sentence));
  inner.append(el("p", "pass-state", statusText(pass)));
  top.append(inner);
  view.append(top);

  const body = el("article", "pass-body wrap");
  if (pass.status === "ended") {
    body.append(el("p", "list-message", "이 패스는 이용 기간이 끝났어요."));
    const others = publicPasses.filter((p) => p.id !== pass.id && p.status !== "ended");
    body.append(others.length
      ? button("btn btn-line", "다른 패스 보기", () => go({ view: "home", tab: "pass" }))
      : button("btn btn-line", "가게 둘러보기", () => go({ view: "home", tab: "store" })));
  }

  const section = (title, node) => {
    const s = el("section", "pass-section");
    s.append(el("h2", "sub-title", title), node);
    body.append(s);
  };

  // 패스 가격 (따로 이용할 때 금액은 같은 구성으로 확인된 '모두 이용형'일 때만)
  if (Number(pass.price) > 0) {
    const box = el("div");
    box.append(el("p", "pass-price", `패스 ${won(pass.price)}`));
    if (pass.mode === "all" && Number(pass.separatePrice) > Number(pass.price)) {
      box.append(el("p", null, `따로 이용할 때 ${won(pass.separatePrice)}`));
      box.append(el("p", "pass-save", `${won(pass.separatePrice - pass.price)} 절약`));
    }
    section("패스 가격", box);
  }
  // 포함된 혜택
  const benefits = pass.places.filter((it) => text(it.item));
  if (benefits.length) {
    const box = el("div");
    // 선택형과 모두 이용형이 헷갈리지 않게 먼저 밝힘
    box.append(el("p", "pass-note", pass.mode === "choose" && pass.chooseCount > 0
      ? `${pass.places.length}곳 중 ${pass.chooseCount}곳을 골라 이용해요.`
      : "아래 혜택을 모두 이용할 수 있어요."));
    const ul = el("ul", "plain-list");
    benefits.forEach((it) => ul.append(el("li", null, `${text(placeById(text(it.placeId)).name)} · ${text(it.item)}`)));
    box.append(ul);
    section("포함된 혜택", box);
  }
  // 이용할 수 있는 가게
  const shops = el("ul", "place-list");
  pass.places.forEach((it) => {
    const p = placeById(text(it.placeId));
    const li = el("li", "place-row");
    const a = el("a", "place-link");
    a.href = urlFor({ view: "place", placeId: text(p.id) });
    a.dataset.placeId = text(p.id);
    a.setAttribute("aria-label", `${text(p.name)} 상세 보기`);
    a.addEventListener("click", (e) => { e.preventDefault(); openPlace(p, { from: `pass:${pass.id}` }); });
    const words = el("span", "place-words");
    words.append(el("span", "place-name", text(p.name)), el("span", "place-meta", text(p.area)));
    if (text(it.item)) words.append(el("span", "place-intro", text(it.item)));
    if (text(it.note)) words.append(el("span", "place-note", text(it.note)));
    a.append(words);
    li.append(a);
    shops.append(li);
  });
  section("이용할 수 있는 가게", shops);
  if (Array.isArray(pass.howTo) && pass.howTo.length) {
    const ol = el("ol", "steps-list");
    pass.howTo.map(text).filter(Boolean).forEach((t) => ol.append(el("li", null, t)));
    section("이용 방법", ol);
  }
  const period = pass.period || {};
  if (text(period.start) || text(period.end)) section("사용 기간", el("p", null, `${text(period.start)} ~ ${text(period.end)}`));
  if (Array.isArray(pass.limits) && pass.limits.length) {
    const ul = el("ul", "plain-list");
    pass.limits.map(text).filter(Boolean).forEach((t) => ul.append(el("li", null, t)));
    section("이용 전 확인", ul);
  }
  const actions = el("div", "detail-actions");
  const action = text(pass.officialAction);
  if (pass.status !== "ended" && /^https:\/\//.test(text(pass.officialUrl)) && ["이용 방법 보기", "신청하기", "구매하기"].includes(action)) {
    const a = el("a", "btn btn-primary", action);
    a.href = text(pass.officialUrl);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    actions.append(a);
  }
  actions.append(button("btn btn-line", "패스 공유", () => shareCurrent()));
  body.append(actions);
  view.append(body);
  return h1;
}

// ---------------------------------------------------------------------------
// 5-7. 찾을 수 없음
// ---------------------------------------------------------------------------
function renderNotFound(view) {
  document.title = `페이지를 찾을 수 없어요 | 강릉청년 놀줴이야`;
  const sec = el("section", "notfound wrap");
  const h1 = el("h1", "list-title", "이 페이지를 찾을 수 없어요.");
  h1.tabIndex = -1;
  sec.append(h1, button("btn btn-primary", "홈으로", () => go({ view: "home", tab: "store" })));
  view.append(sec);
  return h1;
}

// ===========================================================================
// 6. 공유 (모바일은 기본 공유창, 안 되면 링크 복사)
// ===========================================================================
function shareInfo() {
  const u = new URL(location.href);
  u.searchParams.delete("debug");
  const url = u.toString();
  if (state.view === "place") {
    const p = placeById(state.placeId);
    return { title: `${text(p.name)} · ${text(p.area)}`, text: text(p.intro), url };
  }
  if (state.view === "list") {
    const f = state.filters;
    const r = computeResults(f);
    const where = f.area ? areaOption(f.area).label : "강릉";
    const n = f.area ? r.same.length : r.found.length;
    return { title: `${where}에서 갈 만한 곳`, text: `${where}에서 찾은 ${f.kind ? kindOption(f.kind).label + " " : ""}${n}곳이에요.`, url };
  }
  if (state.view === "pass") {
    const p = passById(state.passId);
    return { title: "누릉하자", text: text(p.name) + ": " + (passSentence(p) || "강릉의 누릉하자를 소개해요."), url };
  }
  if (state.view === "home" && state.tab === "pass") {
    const one = publicPasses.length === 1 ? publicPasses[0] : null;
    return { title: "누릉하자", text: (one && passSentence(one)) || "강릉의 누릉하자를 소개해요.", url };
  }
  return { title: "강릉청년 놀줴이야", text: "강릉의 가게와 누릉하자를 한곳에서 살펴보세요.", url: location.origin + location.pathname };
}

async function shareCurrent() {
  const info = shareInfo();
  if (navigator.share) {
    try { await navigator.share(info); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(info.url);
    toast("링크를 복사했어요.");
  } catch (err) {
    toast("링크를 길게 눌러 복사하세요.", info.url);
  }
}

let toastTimer = null;
function toast(message, url) {
  const box = $("toast");
  box.innerHTML = "";
  box.append(el("p", null, message));
  if (url) {
    const a = el("a", "toast-url", url);
    a.href = url;
    box.append(a);
  }
  box.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("is-on"), url ? 12000 : 3000);
}

// ===========================================================================
// 7. 네이버 지도·리뷰 연결 (원래 규칙 그대로)
// ===========================================================================
function isNaverMapUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === "naver.me" || host === "map.naver.com" || host.endsWith(".map.naver.com");
  } catch { return false; }
}
function mapQuery(place) { return text(place["지도검색어"]) || MAP_CONFIG.QUERY_PREFIX + text(place.name); }
function naverWebUrl(place) {
  const shared = text(place["네이버지도링크"]);
  if (/^https:\/\//.test(shared)) return shared;
  return NAVER_WEB_SEARCH + encodeURIComponent(mapQuery(place));
}
// 리뷰: 플레이스 번호가 있으면 방문자 리뷰로, 없으면 네이버 검색
function naverReviewUrl(place) {
  const id = (text(place["네이버지도링크"]).match(/\/[a-z]+\/(\d{5,})/) || [])[1];
  if (id) return `https://m.place.naver.com/place/${id}/review/visitor`;
  return NAVER_REVIEW_SEARCH + encodeURIComponent(mapQuery(place));
}

// ===========================================================================
// 8. 시작
// ===========================================================================
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
$("btn-share").addEventListener("click", shareCurrent);
document.querySelector(".brand").addEventListener("click", (e) => {
  e.preventDefault();
  go({ view: "home", tab: "store" });
});

loadData();
showDiagnostics();
if (!fatal) state.flow = newFlow();
readUrl();
if (!history.state) history.replaceState({ inApp: false }, "");
render({ focus: false });
