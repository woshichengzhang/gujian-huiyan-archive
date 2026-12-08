"use strict";

const archivePage = $("#archive-page");
const inspectionPage = $("#inspection-page");
const reportPage = $("#report-page");
const backPage = $("#back-page");
const batch = $("#check-batches");

const inspectionTitle = document.createElement("h1");
inspectionTitle.className = "museum-title";
inspectionTitle.id = "inspection-title";
inspectionTitle.tabIndex = -1;
inspectionTitle.textContent = "体检记录";
inspectionPage.setAttribute("aria-labelledby", inspectionTitle.id);
batch.querySelector("h2").textContent = "检查批次";
inspectionPage.append(inspectionTitle, $("#findings"), batch);
const reportFiles = $("#report-files");
const attachments = document.createElement("details");
attachments.className = "report-attachments panel";
const attachmentsSummary = document.createElement("summary");
attachmentsSummary.textContent = "模型与文件";
attachments.append(attachmentsSummary, reportFiles);
reportPage.append(attachments);

const routes = {top:archivePage,history:inspectionPage,report:reportPage,wood:detail,wall:detail};
let activePage;
let routeFade;
let selectedTab=-1;
let navGlint;
const navigation=$(".archive-nav");

function readRoute() {
  const [key, query = ""] = location.hash.slice(1).split("?", 2);
  return {key, params:new URLSearchParams(query)};
}

function jumpTo(key, options = {}) {
  const params = new URLSearchParams(Object.entries(options).filter(([, value]) => value));
  const hash = key + (params.size ? "?" + params.toString() : "");
  if (location.hash !== "#" + hash) location.hash = hash;
}

function openRecordRoute(key, layer, display) {
  const {key:current, params} = readRoute();
  const from = current.startsWith("model-") ? params.get("from") || "top" :
    current === "top" || !current ? "top" : current === "report" ? "report" : "history";
  jumpTo(key, {from, layer, display:display === "model" ? "model" : null});
}

function openModelRoute(key) {
  const current = readRoute();
  if (current.key === "wood" || current.key === "wall") {
    jumpTo("model-" + key, {
      from:current.params.get("from") || "history",
      layer:evidenceSelection?.layer[0],
      display:evidenceDisplay,
      split:evidenceDisplay==="compare" ? comparisonSplit.value : null,
      evidence:key,
    });
  } else jumpTo("model-" + key, {from:"history"});
}

const sectionFor = {
  top:{page:archivePage,index:0},history:{page:inspectionPage,index:1},report:{page:reportPage,index:2},
};
const ease = {duration:185,easing:"cubic-bezier(.22,.61,.36,1)"};
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

function routePage(initial = false) {
  const {key,params} = readRoute();
  const locate = /^model-(wood|wall)$/.exec(key)?.[1];
  const record = key === "wood" || key === "wall" ? key : null;
  const legacy = ["tour","tour-section","roof","frame","masonry"].includes(key);
  const route = locate ? "top" : key === "findings" ? "history" : legacy ? "report" :
    Object.prototype.hasOwnProperty.call(routes,key) ? key : "top";
  const source = Object.prototype.hasOwnProperty.call(sectionFor,params.get("from"))
    ? params.get("from") : "history";
  const destination = routes[route];
  const previous = activePage;
  const canAnimate = !initial && previous !== destination && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const update = () => {
    for (const page of new Set(Object.values(routes))) page.hidden = page !== destination;
    activePage = destination;
    const nav = record ? source : route;
    const selected = sectionFor[nav].index;
    navigation.style.setProperty("--tab-index",selected);
    navigation.dataset.section=nav;
    document.body.dataset.surface=route;
    if (selected!==selectedTab && !initial && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      navGlint?.cancel();
      navGlint=$(".nav-glint").animate([
        {opacity:0,transform:"translateX(-135%)",offset:0},
        {opacity:.8,offset:.34},
        {opacity:.43,offset:.67},
        {opacity:0,transform:"translateX(240%)",offset:1},
      ],{duration:580,easing:"cubic-bezier(.16,.64,.26,1)"});
    }
    selectedTab=selected;
    for (const link of $$(".archive-nav a")) {
      if (link.hash === "#" + nav) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }

    backPage.hidden = !record && !locate;
    if (record) {
      backPage.href = "#" + source;
      backPage.setAttribute("aria-label",{"top":"返回档案","history":"返回体检记录","report":"返回体检报告"}[source]);
      const display = params.get("display");
      openFinding(record,params.get("layer"),["reference","model","compare"].includes(display)?display:null,params.get("split"));
    } else if (locate) {
      const back = new URLSearchParams({from:source});
      for (const property of ["layer","display","split"]) if (params.has(property)) back.set(property,params.get(property));
      backPage.href = params.get("evidence") === locate ? "#" + locate + "?" + back : "#" + source;
      backPage.setAttribute("aria-label",params.get("evidence") === locate?"返回病害证据":"返回体检记录");
    }

    if (locate) locateFinding(locate);
    else {
      window.scrollTo({top:0,behavior:"instant"});
      if (key === "findings") $("#findings").scrollIntoView({block:"start",behavior:"instant"});
      if (!initial) destination.querySelector("h1")?.focus({preventScroll:true});
    }
    if (route === "top") schedule();
  };

  routeFade?.cancel();
  update();
  if (canAnimate) routeFade=destination.animate([{opacity:.7},{opacity:1}],ease);
}

window.addEventListener("hashchange",()=>routePage());
routePage(true);
