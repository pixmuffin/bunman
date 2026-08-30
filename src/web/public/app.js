function parseNameValue(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(":");
    if (idx === -1) continue;
    const name = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    if (name) out.push({ name, value });
  }
  return out;
}

function formatNameValue(list) {
  return (list ?? []).map((p) => `${p.name}: ${p.value}`).join("\n");
}

function setError(message) {
  const el = document.getElementById("error");
  if (!message) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = message;
}

function updateAuthFields() {
  const type = document.getElementById("authType").value;
  document.getElementById("authBearer").hidden = type !== "bearer";
  document.getElementById("authBasic").hidden = type !== "basic";
}

function buildSpec() {
  const method = document.getElementById("method").value;
  const url = document.getElementById("url").value.trim();
  const query = parseNameValue(document.getElementById("query").value);
  const headers = parseNameValue(document.getElementById("headers").value);
  const bodyType = document.getElementById("bodyType").value;
  let body;
  if (bodyType === "json") {
    const raw = document.getElementById("body").value;
    try {
      body = { type: "json", value: raw.trim() ? JSON.parse(raw) : {} };
    } catch (err) {
      throw new Error(`Invalid JSON body: ${err.message}`);
    }
  } else if (bodyType === "raw") {
    body = { type: "raw", value: document.getElementById("body").value };
  } else if (bodyType === "form") {
    body = { type: "form", fields: parseNameValue(document.getElementById("body").value) };
  } else {
    body = { type: "none" };
  }

  const authType = document.getElementById("authType").value;
  let auth;
  if (authType === "bearer") {
    auth = { type: "bearer", token: document.getElementById("bearerToken").value };
  } else if (authType === "basic") {
    auth = {
      type: "basic",
      username: document.getElementById("basicUser").value,
      password: document.getElementById("basicPass").value,
    };
  } else {
    auth = { type: "none" };
  }

  return { method, url, query, headers, body, auth };
}

function fillForm(spec) {
  document.getElementById("method").value = spec.method;
  document.getElementById("url").value = spec.url;
  document.getElementById("query").value = formatNameValue(spec.query);
  document.getElementById("headers").value = formatNameValue(spec.headers);
  document.getElementById("bodyType").value = spec.body.type;
  if (spec.body.type === "json") {
    document.getElementById("body").value = JSON.stringify(spec.body.value, null, 2);
  } else if (spec.body.type === "raw") {
    document.getElementById("body").value = spec.body.value ?? "";
  } else if (spec.body.type === "form") {
    document.getElementById("body").value = formatNameValue(spec.body.fields);
  } else {
    document.getElementById("body").value = "";
  }
  document.getElementById("authType").value = spec.auth.type;
  document.getElementById("bearerToken").value =
    spec.auth.type === "bearer" ? spec.auth.token : "";
  document.getElementById("basicUser").value =
    spec.auth.type === "basic" ? spec.auth.username : "";
  document.getElementById("basicPass").value =
    spec.auth.type === "basic" ? spec.auth.password : "";
  updateAuthFields();
}

function renderResponse(data) {
  const o = data.outcome;
  if (o.kind === "response") {
    document.getElementById("status").textContent =
      `Status: ${o.status} ${o.statusText}`;
    document.getElementById("timing").textContent = `Duration: ${o.durationMs}ms`;
    document.getElementById("respHeaders").textContent = Object.entries(
      o.headers ?? {},
    )
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");
    document.getElementById("preview").textContent = data.preview ?? "";
  } else {
    document.getElementById("status").textContent =
      `Transport error: ${o.message}`;
    document.getElementById("timing").textContent = `Duration: ${o.durationMs}ms`;
    document.getElementById("respHeaders").textContent = "";
    document.getElementById("preview").textContent = data.preview ?? o.message;
  }
}

async function loadHistory() {
  const res = await fetch("/api/history");
  const entries = await res.json();
  const ul = document.getElementById("historyList");
  ul.replaceChildren();
  if (!Array.isArray(entries) || entries.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No history.";
    ul.appendChild(li);
    return;
  }
  for (const entry of entries) {
    const li = document.createElement("li");
    const summary =
      entry.outcome.type === "response"
        ? String(entry.outcome.status)
        : `ERROR ${entry.outcome.message}`;
    li.textContent = `${entry.spec.method} ${entry.spec.url}  ${summary}`;
    li.tabIndex = 0;
    li.addEventListener("click", () => fillForm(entry.spec));
    li.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        fillForm(entry.spec);
      }
    });
    ul.appendChild(li);
  }
}

async function send() {
  setError("");
  let spec;
  try {
    spec = buildSpec();
  } catch (err) {
    setError(err.message);
    return;
  }
  const res = await fetch("/api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(spec),
  });
  const data = await res.json();
  if (!res.ok) {
    setError(data.error || "Send failed");
    return;
  }
  renderResponse(data);
  await loadHistory();
}

async function copyExport(format) {
  setError("");
  let spec;
  try {
    spec = buildSpec();
  } catch (err) {
    setError(err.message);
    return;
  }
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format, spec }),
  });
  const data = await res.json();
  if (!res.ok) {
    setError(data.error || "Export failed");
    return;
  }
  try {
    await navigator.clipboard.writeText(data.script);
  } catch {
    setError("Could not copy to clipboard");
  }
}

document.getElementById("authType").addEventListener("change", updateAuthFields);
document.getElementById("send").addEventListener("click", () => {
  send().catch((err) => setError(err.message));
});
document.getElementById("copyCurl").addEventListener("click", () => {
  copyExport("curl").catch((err) => setError(err.message));
});
document.getElementById("copyFetch").addEventListener("click", () => {
  copyExport("fetch").catch((err) => setError(err.message));
});

updateAuthFields();
loadHistory().catch((err) => setError(err.message));
