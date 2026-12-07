"use strict";

const archivePage = $("#archive-page");
const inspectionPage = $("#inspection-page");
const tourPage = $("#tour-page");
const componentPage = $("#component-page");
const wallPage = $("#wall-page");
const backPage = $("#back-page");

const inspectionTitle = document.createElement("h1");
inspectionTitle.className = "museum-title";
inspectionTitle.tabIndex = -1;
inspectionTitle.textContent = "体检记录";
const inspectionHistory = $("#check-batches");
inspectionHistory.querySelector("h2").textContent = "检查批次";
inspectionPage.append(inspectionTitle, inspectionHistory, $("#findings"));

const components = {
  roof: {
    title: "屋面与瓦作", name: "屋面", overview: "hallRender", detail: "hallRender",
    description: "灰瓦沿屋面坡度铺设，将雨水引向檐口。剖切视图可查看瓦面以下的檩与椽。",
    link: "#tour-section", action: "查看剖切",
  },
  frame: {
    title: "梁架与营造", name: "梁架", overview: "hallCut", detail: "beamVisual",
    description: "柱、梁与檩共同支承屋面。展开梁架剖切可查看大梁与柱头的相对位置，以及木梁伤痕的示意落位。",
    link: "#model-wood", action: "查看构件",
  },
  masonry: {
    title: "砖墙与墙脚", name: "砖墙", overview: "hallRender", detail: "wallVisual",
    description: "右侧外墙采用阶梯式收分。可见光、红外和 BIM 对照用于展示同一墙段的异常位置。",
    link: "#wall", action: "查看红外",
  },
};

const tourFigure = $(".tour-hero");
const tourImage = tourFigure.querySelector("img");
const tourSection = tourFigure.querySelector(".crop");
function selectTourView(section) {
  if (section) showCrop(tourSection, "hallCut");
  tourImage.hidden = section;
  tourSection.hidden = !section;
  for (const button of $$("[data-tour-view]")) {
    button.setAttribute("aria-pressed", String(section === (button.dataset.tourView === "section")));
  }
}
for (const button of $$("[data-tour-view]")) {
  button.onclick = () => selectTourView(button.dataset.tourView === "section");
}
showCrop($(".masonry-thumbnail"), "wallVisual");

function renderComponent(component) {
  $("#component-title").textContent = component.title;
  $("#component-name").textContent = component.name;
  $("#component-description").textContent = component.description;
  const overview = $("#component-overview");
  const local = $("#component-detail");
  overview.setAttribute("aria-label", component.title + "建筑示意");
  local.setAttribute("aria-label", component.name + "局部");
  showCrop(overview, component.overview);
  showCrop(local, component.detail);
  local.classList.toggle("roof-crop", component.name === "屋面");
  const link = $("#component-link");
  link.href = component.link;
  link.textContent = component.action;
  const hotspot = $("#component-hotspot");
  hotspot.hidden = component.name !== "梁架";
  hotspot.onclick = (event) => {
    event.preventDefault();
    openFinding("wood", 0);
  };
}

const wallPreview = $("#wall-preview");
const wallZoom = $(".evidence-zoom");
const wallButtons = $$("[data-wall-view]");
const wallThumbnails = $$("[data-wall-thumb]");
function selectWallView(key) {
  const [, label, text] = findings.wall.tabs.find(([crop]) => crop === key);
  showCrop(wallPreview, key);
  wallPreview.setAttribute("aria-label", "W-02 侧外墙 " + label + "示意");
  $("#wall-caption").textContent = text;
  wallZoom.setAttribute("aria-pressed", "false");
  for (const button of wallButtons) button.setAttribute("aria-pressed", String(button.dataset.wallView === key));
}
wallZoom.onclick = () => wallZoom.setAttribute("aria-pressed", String(wallZoom.getAttribute("aria-pressed") !== "true"));
for (const button of wallButtons) button.onclick = () => selectWallView(button.dataset.wallView);
for (const thumb of wallThumbnails) {
  showCrop(thumb, thumb.dataset.wallThumb);
  thumb.onclick = () => selectWallView(thumb.dataset.wallThumb);
}

function routePage(initial = false) {
  const key = location.hash.slice(1);
  const component = Object.prototype.hasOwnProperty.call(components, key) ? components[key] : null;
  const inspect = key === "history" || key === "findings";
  const tour = key === "tour" || key === "tour-section";
  const wall = key === "wall";
  const activePage = inspect ? inspectionPage : tour ? tourPage : component ? componentPage : wall ? wallPage : archivePage;
  for (const page of [archivePage, inspectionPage, tourPage, componentPage, wallPage]) page.hidden = page !== activePage;
  if (component) renderComponent(component);
  if (tour) selectTourView(key === "tour-section");
  if (wall) selectWallView("wallHeat");

  backPage.hidden = activePage === archivePage;
  if (wall && activePage !== lastPage) {
    wallParent = {masonry:"#masonry",tour:"#tour","tour-section":"#tour-section",top:"#top"}[lastKey] || "#history";
  }
  backPage.href = component ? "#tour" : wall ? wallParent : "#top";
  lastKey = key || "top";
  const current = tour || component ? "#tour" : inspect || wall ? "#history" : "#top";
  for (const item of $$(".archive-nav a")) {
    if (item.hash === current) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  lastPage = activePage;
  if (key === "model-wall" || key === "model-wood") {
    locateFinding(key.slice(6));
    return;
  }
  if (key === "findings") $("#findings").scrollIntoView();
  else window.scrollTo(0, 0);
  if (!initial) activePage.querySelector("h1[tabindex]")?.focus({preventScroll:true});
  if (activePage === archivePage) schedule();
}
let lastPage, lastKey, wallParent;
window.addEventListener("hashchange", () => routePage());
routePage(true);
