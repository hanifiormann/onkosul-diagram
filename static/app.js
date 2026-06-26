const $ = (id) => document.getElementById(id);

const facultyEl = $("faculty");
const planTypeEl = $("planType");
const programEl = $("program");
const iterationEl = $("iteration");
const loadBtn = $("loadBtn");
const statusBar = $("statusBar");
const workspaceHeader = $("workspaceHeader");
const planTitle = $("planTitle");
const planStats = $("planStats");
const graphWrap = $("graphWrap");
const emptyState = $("emptyState");
const mountNode = $("mountNode");
const detailPanel = $("detailPanel");
const detailTitle = $("detailTitle");
const detailSubtitle = $("detailSubtitle");
const detailSemester = $("detailSemester");
const detailPrereq = $("detailPrereq");
const loadingOverlay = $("loadingOverlay");
const loadingText = $("loadingText");
const searchWrap = $("searchWrap");
const courseSearch = $("courseSearch");
const clearSelectionBtn = $("clearSelectionBtn");

let graph = null;
let planData = null;
let selectedNodeId = null;
let chainNodeIds = new Set();
let chainEdgeIds = new Set();
let nodeModelMap = new Map();

const NODE_W = 128;
const NODE_H = 48;
const SEMESTER_GAP = 168;
const ROW_GAP = 62;
const MARGIN_X = 88;
const MARGIN_Y = 72;
const COL_PAD = 14;

const COLORS = {
  bg: "#0b0f14",
  colBg: "#141c26",
  colBorder: "#1e2a3a",
  nodeFill: "#1a2433",
  nodeStroke: "#4a5f7a",
  nodeText: "#e2e8f0",
  semLabel: "#64748b",
  edge: "#3d5166",
  chainEdge: "#f59e0b",
  chainNode: "#1e3a5f",
  chainStroke: "#3b82f6",
  centerFill: "#78350f",
  centerStroke: "#f59e0b",
  electiveFill: "#2e1065",
  electiveStroke: "#8b5cf6",
  hoverStroke: "#60a5fa",
  searchMatch: "#065f46",
  searchStroke: "#34d399",
};

async function api(path) {
  const res = await fetch(path);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function setStatus(msg, type = "error") {
  if (!msg) {
    statusBar.classList.add("hidden");
    return;
  }
  statusBar.textContent = msg;
  statusBar.className = `status-box ${type === "info" ? "info" : ""}`;
  statusBar.classList.remove("hidden");
}

function setLoading(show, text = "ÖBS'den veriler çekiliyor…") {
  loadingOverlay.classList.toggle("hidden", !show);
  loadingText.textContent = text;
  loadBtn.classList.toggle("loading", show);
  loadBtn.disabled = show || !iterationEl.value;
}

function resetSelect(el, placeholder = "Seçiniz…") {
  el.innerHTML = `<option value="">${placeholder}</option>`;
  el.disabled = true;
}

function norm(code) {
  return String(code || "").trim().replace(/\s+/g, " ").toUpperCase();
}

function fillSelect(el, items, valueKey, labelKey, placeholder = "Seçiniz…") {
  el.innerHTML = `<option value="">${placeholder}</option>`;
  for (const item of items) {
    const opt = document.createElement("option");
    opt.value = item[valueKey];
    opt.textContent = item[labelKey];
    el.appendChild(opt);
  }
  el.disabled = false;
}

function formatPrerequisites(text) {
  if (!text || text === "Yok") {
    return '<p class="prereq-none">Bu dersin önkoşulu yok.</p>';
  }

  const parts = text.split(/\)\s*Veya\s*\(|\)\s+Veya\s+/i);
  if (parts.length <= 1) {
    return `<div class="prereq-group">${formatPrereqPart(text)}</div>`;
  }

  return parts
    .map((part, i) => {
      const cleaned = part.replace(/^\(\s*/, "").replace(/\s*\)$/, "").trim();
      const block = `<div class="prereq-group">${formatPrereqPart(cleaned)}</div>`;
      return i === 0 ? block : `<div class="prereq-or">veya</div>${block}`;
    })
    .join("");
}

function formatPrereqPart(text) {
  const codes = text.match(/\b[A-Z]{2,4}\s+\d{2,4}[A-Z]?\b/g) || [];
  if (!codes.length) return text;

  let html = text;
  for (const code of [...new Set(codes)]) {
    html = html.replace(
      new RegExp(code.replace(/\s/g, "\\s+"), "g"),
      `<span class="prereq-alt">${code}</span>`
    );
  }
  return html.replace(/\b(MIN\.\s*DD|Veya)\b/gi, (m) =>
    m.toLowerCase() === "veya"
      ? '<span style="color:var(--chain);font-weight:600;margin:0 0.2rem">veya</span>'
      : `<span style="color:var(--text-muted);font-size:0.75rem">${m}</span>`
  );
}

async function init() {
  const [faculties, planTypes] = await Promise.all([
    api("/api/faculties"),
    api("/api/plan-types"),
  ]);
  fillSelect(facultyEl, faculties, "id", "name");
  fillSelect(planTypeEl, planTypes, "code", "label");
  planTypeEl.value = "lisans";
}

facultyEl.addEventListener("change", async () => {
  resetSelect(programEl);
  resetSelect(iterationEl);
  loadBtn.disabled = true;
  if (!facultyEl.value || !planTypeEl.value) return;
  try {
    const programs = await api(
      `/api/programs?birimId=${encodeURIComponent(facultyEl.value)}&planType=${encodeURIComponent(planTypeEl.value)}`
    );
    fillSelect(programEl, programs, "code", "name");
    setStatus("");
  } catch (err) {
    setStatus(`Programlar yüklenemedi: ${err.message}`);
  }
});

planTypeEl.addEventListener("change", () => facultyEl.dispatchEvent(new Event("change")));

programEl.addEventListener("change", async () => {
  resetSelect(iterationEl);
  loadBtn.disabled = true;
  if (!programEl.value) return;
  try {
    const plans = await api(
      `/api/plans?programCode=${encodeURIComponent(programEl.value)}&planType=${encodeURIComponent(planTypeEl.value)}`
    );
    fillSelect(iterationEl, plans, "id", "label");
    if (plans.length === 1) {
      iterationEl.value = plans[0].id;
      loadBtn.disabled = false;
    }
    setStatus("");
  } catch (err) {
    setStatus(`Ders planları yüklenemedi: ${err.message}`);
  }
});

iterationEl.addEventListener("change", () => {
  loadBtn.disabled = !iterationEl.value;
});

$("selectorForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const planId = iterationEl.value;
  if (!planId) return;

  setLoading(true);
  setStatus("ÖBS'den ders planı ve önkoşullar indiriliyor…", "info");
  emptyState.classList.add("hidden");
  graphWrap.classList.add("hidden");
  detailPanel.classList.add("hidden");
  workspaceHeader.classList.add("hidden");
  clearSelection();

  try {
    planData = await api(`/api/plan/${planId}`);
    setStatus("");
    updatePlanHeader(planData);
    renderGraph(planData);
    emptyState.classList.add("hidden");
    graphWrap.classList.remove("hidden");
    workspaceHeader.classList.remove("hidden");
    searchWrap.classList.remove("hidden");
    clearSelectionBtn.classList.remove("hidden");
  } catch (err) {
    setStatus(`Hata: ${err.message}`);
    emptyState.classList.remove("hidden");
  } finally {
    setLoading(false);
  }
});

function updatePlanHeader(data) {
  planTitle.textContent = data.title;
  const withPrereq = data.courses.filter((c) => c.prerequisites?.courses?.length).length;
  const regular = data.courses.filter((c) => !c.elective).length;
  planStats.innerHTML = `
    <span class="stat-pill">${regular} ders</span>
    <span class="stat-pill">${data.semesters.length} yarıyıl</span>
    <span class="stat-pill">${withPrereq} önkoşullu</span>
    <span class="stat-pill">${data.edges.length} bağlantı</span>
  `;
}

function clearSelection() {
  selectedNodeId = null;
  chainNodeIds = new Set();
  chainEdgeIds = new Set();
  detailPanel.classList.add("hidden");
  courseSearch.value = "";
  refreshStyles();
}

$("closeDetail").addEventListener("click", clearSelection);
clearSelectionBtn.addEventListener("click", clearSelection);

$("zoomInBtn").addEventListener("click", () => graph?.zoom(1.2, { x: mountNode.clientWidth / 2, y: mountNode.clientHeight / 2 }));
$("zoomOutBtn").addEventListener("click", () => graph?.zoom(0.82, { x: mountNode.clientWidth / 2, y: mountNode.clientHeight / 2 }));
$("zoomFitBtn").addEventListener("click", () => fitGraph());

courseSearch.addEventListener("input", () => {
  refreshStyles();
  const q = norm(courseSearch.value);
  if (!q || !graph) return;
  const match = [...nodeModelMap.values()].find(
    (n) => n.nodeType === "regular" && norm(n.fullLabel || n.label).includes(q)
  );
  if (match && graph.findById) {
    const item = graph.findById(match.id);
    if (item) graph.focusItem(item, true, { easing: "easeCubic", duration: 400 });
  }
});

function buildGraphModel(data) {
  const bySemester = {};
  for (const c of data.courses) {
    (bySemester[c.semester] ||= []).push(c);
  }

  const nodes = [];
  const semesterX = {};
  const maxRows = Math.max(...data.semesters.map((s) => (bySemester[s] || []).length), 1);
  const colHeight = MARGIN_Y + maxRows * ROW_GAP + 20;

  data.semesters.forEach((sem, idx) => {
    const x = MARGIN_X + idx * SEMESTER_GAP;
    semesterX[sem] = x;

    nodes.push({
      id: `col-bg-${sem}`,
      nodeType: "column",
      x: x + NODE_W / 2,
      y: colHeight / 2 + 10,
      size: [NODE_W + COL_PAD * 2, colHeight],
      label: "",
      style: {
        fill: COLORS.colBg,
        stroke: COLORS.colBorder,
        lineWidth: 1,
        radius: 12,
        opacity: 0.9,
      },
    });

    nodes.push({
      id: `sem-label-${sem}`,
      label: `${sem}. Yarıyıl`,
      nodeType: "label",
      x: x + NODE_W / 2,
      y: 28,
      size: [NODE_W, 28],
      style: { fill: "transparent", stroke: "transparent" },
      labelCfg: {
        style: { fill: COLORS.semLabel, fontSize: 11, fontWeight: 600 },
      },
    });

    (bySemester[sem] || []).forEach((course, rowIdx) => {
      const id = course.elective ? `elective-${sem}-${rowIdx}` : norm(course.code);
      nodes.push({
        id,
        label: course.elective ? "Seçmeli" : course.code,
        fullLabel: course.code,
        title: course.title,
        semester: sem,
        elective: course.elective,
        prerequisites: course.prerequisites,
        x: x + NODE_W / 2,
        y: MARGIN_Y + rowIdx * ROW_GAP,
        nodeType: course.elective ? "elective" : "regular",
      });
    });
  });

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = [];
  for (const edge of data.edges) {
    if (!edge.inPlan) continue;
    const targetId = norm(edge.to);
    const sourceId = norm(edge.from);
    if (!nodeIds.has(targetId) || !nodeIds.has(sourceId)) continue;
    edges.push({
      id: `${sourceId}->${targetId}`,
      source: sourceId,
      target: targetId,
      inPlan: true,
    });
  }

  return { nodes, edges };
}

function styleNode(node, searchQuery = "") {
  if (node.nodeType === "column") return node.style;
  if (node.nodeType === "label") return node.style || {};

  const isCenter = selectedNodeId === node.id;
  const inChain = chainNodeIds.has(node.id);
  const dimmed = chainNodeIds.size > 0 && !inChain && !isCenter;
  const isSearchMatch =
    searchQuery &&
    node.nodeType === "regular" &&
    norm(node.fullLabel || node.label).includes(searchQuery);

  let fill, stroke, lineWidth, opacity = dimmed ? 0.22 : 1;

  if (isCenter) {
    fill = COLORS.centerFill;
    stroke = COLORS.centerStroke;
    lineWidth = 2.5;
    opacity = 1;
  } else if (isSearchMatch) {
    fill = COLORS.searchMatch;
    stroke = COLORS.searchStroke;
    lineWidth = 2;
    opacity = 1;
  } else if (inChain) {
    fill = COLORS.chainNode;
    stroke = COLORS.chainStroke;
    lineWidth = 2;
    opacity = 1;
  } else if (node.nodeType === "elective") {
    fill = COLORS.electiveFill;
    stroke = COLORS.electiveStroke;
    lineWidth = 1.5;
  } else {
    fill = COLORS.nodeFill;
    stroke = COLORS.nodeStroke;
    lineWidth = 1.5;
  }

  return {
    fill,
    stroke,
    lineWidth,
    opacity,
    radius: 10,
    cursor: "pointer",
    shadowColor: isCenter ? "rgba(245,158,11,0.35)" : "rgba(0,0,0,0.25)",
    shadowBlur: isCenter ? 14 : 6,
  };
}

function styleEdge(edge) {
  const inChain = chainEdgeIds.has(edge.id);
  const dimmed = chainNodeIds.size > 0 && !inChain;
  return {
    stroke: inChain ? COLORS.chainEdge : COLORS.edge,
    lineWidth: inChain ? 2.5 : 1.4,
    opacity: dimmed ? 0.08 : inChain ? 1 : 0.55,
    endArrow: {
      path: G6.Arrow.triangle(5, 7, 2),
      fill: inChain ? COLORS.chainEdge : COLORS.edge,
    },
  };
}

function buildAdjacency() {
  const incoming = {};
  const outgoing = {};
  for (const edge of planData?.edges || []) {
    if (!edge.inPlan) continue;
    const to = norm(edge.to);
    const from = norm(edge.from);
    (incoming[to] ||= []).push(from);
    (outgoing[from] ||= []).push(to);
  }
  return { incoming, outgoing };
}

/** Seçili dersten hem geriye (önkoşul) hem ileriye (bağımlı dersler) tüm zinciri bul. */
function computeFullChain(rootId) {
  if (!planData) return { nodes: new Set(), edges: new Set() };

  const { incoming, outgoing } = buildAdjacency();
  const nodeIds = new Set([rootId]);
  const edgeIds = new Set();

  // Geriye: önkoşullar
  const upQueue = [rootId];
  while (upQueue.length) {
    const current = upQueue.shift();
    for (const prereq of incoming[current] || []) {
      edgeIds.add(`${prereq}->${current}`);
      if (!nodeIds.has(prereq)) {
        nodeIds.add(prereq);
        upQueue.push(prereq);
      }
    }
  }

  // İleriye: bu dersi gerektiren dersler
  const downQueue = [rootId];
  while (downQueue.length) {
    const current = downQueue.shift();
    for (const dependent of outgoing[current] || []) {
      edgeIds.add(`${current}->${dependent}`);
      if (!nodeIds.has(dependent)) {
        nodeIds.add(dependent);
        downQueue.push(dependent);
      }
    }
  }

  return { nodes: nodeIds, edges: edgeIds };
}

function refreshStyles() {
  if (!graph) return;
  const q = norm(courseSearch.value);

  graph.getNodes().forEach((node) => {
    const model = node.getModel();
    if (model.nodeType === "column") return;
    graph.updateItem(node, {
      style: styleNode(model, q),
      labelCfg: {
        style: {
          fill: model.nodeType === "label" ? COLORS.semLabel : COLORS.nodeText,
          fontSize: model.nodeType === "label" ? 11 : 12,
          fontWeight: selectedNodeId === model.id ? 700 : 500,
        },
      },
    });
  });

  graph.getEdges().forEach((edge) => {
    graph.updateItem(edge, { style: styleEdge(edge.getModel()) });
  });
}

function showDetail(node) {
  if (node.nodeType === "label" || node.nodeType === "column") return;

  detailSemester.textContent = node.semester ? `${node.semester}. Yarıyıl` : "";
  detailTitle.textContent = node.fullLabel || node.label;
  detailSubtitle.textContent = node.title || "";
  const prereq = node.prerequisites;
  detailPrereq.innerHTML = formatPrerequisites(prereq?.text);

  const code = norm(node.fullLabel || node.label);
  const { outgoing } = buildAdjacency();
  const dependents = outgoing[code] || [];
  if (dependents.length) {
    detailPrereq.innerHTML += `
      <h3 style="margin:1rem 0 0.5rem;font-size:0.72rem;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted)">
        Bu dersi gerektiren dersler
      </h3>
      <div>${dependents.map((d) => `<span class="prereq-alt">${d}</span>`).join("")}</div>`;
  }

  detailPanel.classList.remove("hidden");
}

function handleNodeClick(node) {
  if (node.nodeType === "label" || node.nodeType === "column") return;

  if (selectedNodeId === node.id) {
    clearSelection();
    return;
  }

  selectedNodeId = node.id;
  const root = node.elective ? null : norm(node.fullLabel || node.label);
  if (root) {
    const chain = computeFullChain(root);
    chainNodeIds = chain.nodes;
    chainEdgeIds = chain.edges;
  } else {
    chainNodeIds = new Set([node.id]);
    chainEdgeIds = new Set();
  }
  showDetail(node);
  refreshStyles();
}

function fitGraph() {
  if (!graph) return;
  graph.fitView(36);
}

function renderGraph(data) {
  if (graph) {
    graph.destroy();
    graph = null;
  }
  mountNode.innerHTML = "";
  nodeModelMap.clear();
  clearSelection();

  const { nodes, edges } = buildGraphModel(data);
  nodes.forEach((n) => nodeModelMap.set(n.id, n));

  const width = mountNode.clientWidth || 900;
  const maxRows = Math.max(
    ...data.semesters.map((s) => data.courses.filter((c) => c.semester === s).length),
    1
  );
  const graphWidth = Math.max(width, MARGIN_X * 2 + (data.semesters.length - 1) * SEMESTER_GAP + NODE_W + 40);
  const graphHeight = Math.max(mountNode.clientHeight || 500, MARGIN_Y + maxRows * ROW_GAP + 100);

  graph = new G6.Graph({
    container: "mountNode",
    width: graphWidth,
    height: graphHeight,
    fitView: false,
    animate: true,
    modes: {
      default: [
        "drag-canvas",
        { type: "zoom-canvas", sensitivity: 1.2, minZoom: 0.25, maxZoom: 2.5 },
        "drag-node",
      ],
    },
    defaultNode: {
      type: "rect",
      size: [NODE_W, NODE_H],
      labelCfg: {
        style: { fill: COLORS.nodeText, fontSize: 12 },
      },
    },
    defaultEdge: {
      type: "cubic-horizontal",
      style: { lineAppendWidth: 6 },
    },
  });

  const sortedNodes = [
    ...nodes.filter((n) => n.nodeType === "column"),
    ...nodes.filter((n) => n.nodeType !== "column"),
  ];

  graph.data({
    nodes: sortedNodes.map((n) => ({
      ...n,
      style: styleNode(n),
      labelCfg: {
        style: {
          fill: n.nodeType === "label" ? COLORS.semLabel : COLORS.nodeText,
          fontSize: n.nodeType === "label" ? 11 : 12,
          fontWeight: n.nodeType === "label" ? 600 : 500,
        },
      },
    })),
    edges: edges.map((e) => ({ ...e, style: styleEdge(e) })),
  });

  graph.render();

  graph.getNodes().forEach((item) => {
    const model = item.getModel();
    if (model.nodeType === "column") item.toBack();
  });

  graph.on("node:click", (evt) => handleNodeClick(evt.item.getModel()));

  graph.on("node:mouseenter", (evt) => {
    const model = evt.item.getModel();
    if (model.nodeType === "regular" || model.nodeType === "elective") {
      graph.updateItem(evt.item, {
        style: { ...styleNode(model), stroke: COLORS.hoverStroke, lineWidth: 2 },
      });
    }
  });

  graph.on("node:mouseleave", (evt) => {
    const model = evt.item.getModel();
    if (model.nodeType === "regular" || model.nodeType === "elective") {
      graph.updateItem(evt.item, { style: styleNode(model) });
    }
  });

  setTimeout(() => fitGraph(), 80);

  const ro = new ResizeObserver(() => {
    if (!graph) return;
    const w = mountNode.clientWidth;
    const h = Math.max(mountNode.clientHeight, graphHeight);
    graph.changeSize(Math.max(w, graphWidth), h);
  });
  ro.observe(mountNode);
}

init().catch((err) => setStatus(`Başlatma hatası: ${err.message}`));
