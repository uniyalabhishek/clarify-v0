const demoSheet = {
  kind: "paper",
  title: "Attention Is All You Need",
  subtitle: "Self-attention replaces recurrence so sequence models train faster in parallel.",
  source: {
    url: "https://arxiv.org/abs/1706.03762",
    mode: "arxiv-html"
  },
  core_takeaway:
    "Replacing recurrent and convolutional layers with self-attention makes sequence modeling more parallel, flexible, and efficient.",
  problem:
    "Recurrent sequence models are hard to parallelize and struggle with long-range dependencies.",
  method:
    "The Transformer stacks multi-head self-attention with feed-forward layers and positional encodings.",
  evidence:
    "It reached state-of-the-art translation quality while training faster than recurrent baselines.",
  limitation:
    "Attention cost grows quadratically with sequence length, making very long inputs expensive.",
  key_ideas: [
    {
      label: "Self-attention",
      summary: "Each token directly compares itself with every other token."
    },
    {
      label: "Multi-heads",
      summary: "Parallel attention heads learn different relationship patterns."
    },
    {
      label: "Position signals",
      summary: "Encodings restore word order without recurrence."
    },
    {
      label: "Parallel training",
      summary: "Tokens process together instead of step by step."
    },
    {
      label: "Decoder masking",
      summary: "Generation still prevents looking ahead."
    }
  ],
  analogy: {
    title: "A roundtable",
    explanation:
      "Instead of passing a note around a line, every token joins one table and decides which voices matter before speaking."
  },
  diagram: {
    type: "concept",
    title: "Transformer flow",
    nodes: ["Input tokens", "Self-attention", "Encoder stack", "Decoder stack", "Output probabilities"],
    edges: [
      { from: "Input tokens", to: "Self-attention", label: "compare" },
      { from: "Self-attention", to: "Encoder stack", label: "mix" },
      { from: "Encoder stack", to: "Decoder stack", label: "condition" },
      { from: "Decoder stack", to: "Output probabilities", label: "predict" }
    ]
  }
};

const dom = {
  form: document.querySelector("#generate-form"),
  urlInput: document.querySelector("#source-url"),
  generateButton: document.querySelector("#generate-button"),
  demoButton: document.querySelector("#demo-button"),
  printButton: document.querySelector("#print-button"),
  status: document.querySelector("#status"),
  sheetLabel: document.querySelector("#sheet-label"),
  sourceLink: document.querySelector("#sheet-source"),
  paperDetails: document.querySelector("#paper-details"),
  ideasGrid: document.querySelector("#ideas-grid"),
  diagram: document.querySelector("#diagram"),
  visualAnchor: document.querySelector("#visual-anchor"),
  visualAnchorStatus: document.querySelector("#visual-anchor-status"),
  visualAnchorFrame: document.querySelector("#visual-anchor-frame")
};

let visualAnchorRequestId = 0;

dom.form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const url = dom.urlInput.value.trim();
  if (!isSupportedUrl(url)) {
    renderEmptySheet("Waiting for source");
    setStatus("Paste a public YouTube or paper URL.", "error");
    return;
  }

  setLoading(true);
  setStatus("Reading source...");
  renderEmptySheet("Generating sheet");

  try {
    const payload = await requestSheet(url);
    renderSheet(payload.sheet);
    setStatus("Sheet ready. Creating visual metaphor...");
    setLoading(false);
    await generateAndRenderVisualAnchor(payload.sheet);
  } catch (error) {
    renderEmptySheet("Waiting for source");
    setStatus(error.message || "Generation failed.", "error");
  } finally {
    setLoading(false);
  }
});

dom.demoButton.addEventListener("click", () => {
  dom.urlInput.value = sourceHref(demoSheet);
  renderSheet(demoSheet, "Demo preview");
  renderVisualAnchorEmpty("Generate a real sheet to create a visual metaphor.");
  setStatus("Demo loaded.");
});

dom.printButton.addEventListener("click", () => {
  window.print();
});

renderEmptySheet("Waiting for source");

async function requestSheet(url) {
  const response = await fetch("/api/generate-sheet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Generation failed.");
  }

  return payload;
}

async function requestVisualAnchor(sheet) {
  const response = await fetch("/api/generate-visual-anchor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sheet })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Visual metaphor failed.");
  }

  return payload.visual;
}

function renderSheet(sheet, label) {
  dom.sheetLabel.textContent = label || labelForSheet(sheet);
  setText("#sheet-title", sheet.title);
  setText("#sheet-subtitle", sheet.subtitle);
  setText("#core-takeaway", sheet.core_takeaway);
  setText("#analogy-title", sheet.analogy.title);
  setText("#analogy-explanation", sheet.analogy.explanation);

  const sourceUrl = sourceHref(sheet);
  dom.sourceLink.href = sourceUrl || "#";
  dom.sourceLink.hidden = !sourceUrl;

  renderPaperDetails(sheet);

  dom.ideasGrid.replaceChildren(
    ...sheet.key_ideas.map((idea, index) => createIdeaCard(idea, index))
  );

  renderDiagram(sheet.diagram);
  renderVisualAnchorLoading();
}

function renderEmptySheet(label) {
  visualAnchorRequestId += 1;
  dom.sheetLabel.textContent = label;
  setText("#sheet-title", "");
  setText("#sheet-subtitle", "");
  setText("#core-takeaway", "");
  setText("#analogy-title", "");
  setText("#analogy-explanation", "");
  renderPaperDetails(null);
  dom.sourceLink.href = "#";
  dom.sourceLink.hidden = true;
  dom.ideasGrid.replaceChildren(...Array.from({ length: 5 }, createEmptyIdeaCard));
  renderDiagram({ type: "none", nodes: [] });
  renderVisualAnchorHidden();
}

function renderPaperDetails(sheet) {
  const isPaper = sheet?.kind === "paper";
  dom.paperDetails.hidden = !isPaper;

  setText("#paper-problem", isPaper ? sheet.problem : "");
  setText("#paper-method", isPaper ? sheet.method : "");
  setText("#paper-evidence", isPaper ? sheet.evidence : "");
  setText("#paper-limitation", isPaper ? sheet.limitation : "");
}

function createIdeaCard(idea, index) {
  const card = document.createElement("div");
  card.className = "idea-card";

  const number = document.createElement("span");
  number.className = "idea-number";
  number.textContent = String(index + 1).padStart(2, "0");

  const title = document.createElement("h4");
  title.textContent = idea.label;

  const summary = document.createElement("p");
  summary.textContent = idea.summary;

  card.append(number, title, summary);
  return card;
}

function createEmptyIdeaCard(_, index) {
  const card = document.createElement("div");
  card.className = "idea-card idea-card-empty";

  const number = document.createElement("span");
  number.className = "idea-number";
  number.textContent = String(index + 1).padStart(2, "0");

  card.append(number);
  return card;
}

function renderDiagram(diagram) {
  dom.diagram.replaceChildren();

  if (!diagram || diagram.type === "none" || !diagram.nodes?.length) {
    const empty = document.createElement("p");
    empty.className = "diagram-empty";
    empty.textContent = "No diagram yet.";
    dom.diagram.append(empty);
    return;
  }

  const title = document.createElement("div");
  title.className = "diagram-title";
  title.textContent = diagram.title || "Concept map";

  const body =
    diagram.type === "process" ? createProcessDiagram(diagram) : createConceptDiagram(diagram);

  dom.diagram.append(title, body);
}

async function generateAndRenderVisualAnchor(sheet) {
  const requestId = ++visualAnchorRequestId;
  renderVisualAnchorLoading();

  try {
    const visual = await requestVisualAnchor(sheet);
    if (requestId !== visualAnchorRequestId) return;

    renderVisualAnchorImage(visual);
    setStatus("Ready.");
  } catch (error) {
    if (requestId !== visualAnchorRequestId) return;

    renderVisualAnchorEmpty(error.message || "Visual metaphor unavailable.");
    setStatus("Ready. Visual metaphor unavailable.");
  }
}

function renderVisualAnchorLoading() {
  dom.visualAnchor.hidden = false;
  dom.visualAnchorStatus.textContent = "Generating";
  dom.visualAnchorFrame.replaceChildren(createVisualAnchorLoading());
}

function renderVisualAnchorImage(visual) {
  dom.visualAnchor.hidden = false;
  dom.visualAnchorStatus.textContent = "Generated";

  const image = document.createElement("img");
  image.src = visual.dataUrl;
  image.alt = visual.alt || "Generated visual metaphor";
  image.loading = "lazy";

  dom.visualAnchorFrame.replaceChildren(image);
}

function renderVisualAnchorEmpty(message) {
  dom.visualAnchor.hidden = false;
  dom.visualAnchorStatus.textContent = "Not generated";

  const empty = document.createElement("p");
  empty.className = "visual-anchor-empty";
  empty.textContent = message;

  dom.visualAnchorFrame.replaceChildren(empty);
}

function renderVisualAnchorHidden() {
  dom.visualAnchor.hidden = true;
  dom.visualAnchorStatus.textContent = "";
  dom.visualAnchorFrame.replaceChildren();
}

function createVisualAnchorLoading() {
  const loading = document.createElement("div");
  loading.className = "visual-anchor-loading";

  const mark = document.createElement("span");
  mark.setAttribute("aria-hidden", "true");

  const text = document.createElement("p");
  text.textContent = "Creating the visual metaphor...";

  loading.append(mark, text);
  return loading;
}

function createProcessDiagram(diagram) {
  const flow = document.createElement("div");
  flow.className = "diagram-flow diagram-flow-process";

  diagram.nodes.forEach((node, index) => {
    flow.append(createDiagramNode(node));

    const nextNode = diagram.nodes[index + 1];
    if (nextNode) {
      flow.append(createDiagramConnector(findEdge(diagram, node, nextNode)));
    }
  });

  return flow;
}

function createConceptDiagram(diagram) {
  const edges = Array.isArray(diagram.edges)
    ? diagram.edges.filter((edge) => edge.from && edge.to)
    : [];

  if (!edges.length) {
    const flow = document.createElement("div");
    flow.className = "diagram-flow diagram-flow-grid";
    flow.append(...diagram.nodes.map(createDiagramNode));
    return flow;
  }

  const relations = document.createElement("div");
  relations.className = "diagram-relations";
  relations.append(...edges.map(createDiagramRelation));
  return relations;
}

function createDiagramNode(label) {
  const item = document.createElement("div");
  item.className = "diagram-node";
  item.textContent = label;
  return item;
}

function createDiagramConnector(edge) {
  const connector = document.createElement("div");
  connector.className = "diagram-connector";
  connector.setAttribute("aria-hidden", "true");

  const line = document.createElement("span");
  line.className = "diagram-connector-line";
  connector.append(line);

  if (edge?.label) {
    const label = document.createElement("span");
    label.className = "diagram-connector-label";
    label.textContent = edge.label;
    connector.append(label);
  }

  return connector;
}

function createDiagramRelation(edge) {
  const relation = document.createElement("div");
  relation.className = "diagram-relation";

  const from = document.createElement("span");
  from.className = "diagram-relation-node";
  from.textContent = edge.from;

  const label = document.createElement("span");
  label.className = "diagram-relation-label";
  label.textContent = edge.label || "connects";

  const to = document.createElement("span");
  to.className = "diagram-relation-node";
  to.textContent = edge.to;

  relation.append(from, label, to);
  return relation;
}

function findEdge(diagram, from, to) {
  return diagram.edges?.find((edge) => edge.from === from && edge.to === to);
}

function setText(selector, text) {
  document.querySelector(selector).textContent = text || "";
}

function setLoading(isLoading) {
  dom.generateButton.disabled = isLoading;
  dom.generateButton.textContent = isLoading ? "Generating" : "Generate";
}

function setStatus(message, type = "") {
  dom.status.textContent = message;
  dom.status.className = type ? `status ${type}` : "status";
}

function labelForSheet(sheet) {
  return sheet?.kind === "paper" ? "Paper explainer" : "Visual cheat sheet";
}

function sourceHref(sheet) {
  if (typeof sheet?.source === "string") return sheet.source;
  return sheet?.source?.url || "";
}

function isSupportedUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !isLocalHost(url.hostname);
  } catch {
    return false;
  }
}

function isLocalHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}
