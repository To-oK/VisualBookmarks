/* global chrome */
const grid = document.getElementById("grid");
const searchInput = document.getElementById("search");
const tmpl = document.getElementById("cardTemplate");
const dlg = document.getElementById("thumbDialog");
const frm = document.getElementById("thumbForm");
const thumbUrl = document.getElementById("thumbUrl");
const thumbFile = document.getElementById("thumbFile");
const dialogTitle = document.getElementById("dialogBookmarkTitle");
const btnClear = document.getElementById("btnClear");

let allBookmarks = [];         // flat list of { id, title, url }
let thumbMap = {};             // { [bookmarkId]: { type, src, updatedAt } }
let editingBookmark = null;    // currently edited bookmark

// ---------- Storage helpers ----------
async function loadThumbMap() {
  const { thumbnails } = await chrome.storage.local.get({ thumbnails: {} });
  thumbMap = thumbnails || {};
}
async function saveThumbMap() {
  await chrome.storage.local.set({ thumbnails: thumbMap });
}

// ---------- Bookmarks helpers ----------
function flatten(tree, out = []) {
  for (const node of tree) {
    if (node.url) {
      out.push({ id: node.id, title: node.title || node.url, url: node.url });
    }
    if (node.children) flatten(node.children, out);
  }
  return out;
}
async function fetchBookmarks() {
  const tree = await chrome.bookmarks.getTree();
  allBookmarks = flatten(tree);
}

// ---------- Rendering ----------
function hostOf(urlStr) {
  try { return new URL(urlStr).host; } catch { return urlStr; }
}
function faviconFor(urlStr) {
  // Chrome's internal favicon endpoint
  return `chrome://favicon/size/64@2x/${urlStr}`;
}
function pickThumbSrc(bm) {
  const entry = thumbMap[bm.id];
  if (entry?.type === "dataUrl") return entry.src;
  if (entry?.type === "url") return entry.src;
  // Fallback to favicon (readable + fast)
  return faviconFor(bm.url);
}
function renderList(list) {
  grid.innerHTML = "";
  const frag = document.createDocumentFragment();

  for (const bm of list) {
    const node = tmpl.content.firstElementChild.cloneNode(true);
    const aThumb = node.querySelector(".thumbLink");
    const img = node.querySelector(".thumb");
    const titleA = node.querySelector(".title");
    const fav = node.querySelector(".fav");
    const host = node.querySelector(".host");
    const edit = node.querySelector(".edit");

    aThumb.href = bm.url;
    img.src = pickThumbSrc(bm);
    img.alt = bm.title ? `Thumbnail for ${bm.title}` : "Bookmark thumbnail";

    titleA.textContent = bm.title || bm.url;
    titleA.href = bm.url;

    fav.src = faviconFor(bm.url);
    fav.alt = "";
    host.textContent = hostOf(bm.url);

    edit.addEventListener("click", () => openDialog(bm));

    frag.appendChild(node);
  }
  grid.appendChild(frag);
}

function applySearch() {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) return renderList(allBookmarks);
  const filtered = allBookmarks.filter(b =>
    (b.title || "").toLowerCase().includes(q) ||
    (b.url || "").toLowerCase().includes(q)
  );
  renderList(filtered);
}

// ---------- Dialog logic ----------
function openDialog(bookmark) {
  editingBookmark = bookmark;
  dialogTitle.textContent = bookmark.title || bookmark.url;
  thumbUrl.value = "";
  thumbFile.value = "";
  dlg.showModal();
}

btnClear.addEventListener("click", async () => {
  if (!editingBookmark) return;
  delete thumbMap[editingBookmark.id];
  await saveThumbMap();
  applySearch();
  dlg.close();
});

frm.addEventListener("close", () => {
  // no-op
});

frm.addEventListener("submit", (ev) => {
  // Prevent default form submit in dialogs (Firefox), not strictly needed in Chrome but harmless
  ev.preventDefault();
});

// Dialog buttons (dialog returns value)
dlg.addEventListener("close", async () => {
  if (dlg.returnValue !== "save") return;
  if (!editingBookmark) return;

  // 1) Image URL takes precedence if provided
  const urlVal = thumbUrl.value.trim();
  if (urlVal) {
    // Basic validation: must be http(s)
    try {
      const u = new URL(urlVal);
      if (u.protocol === "http:" || u.protocol === "https:") {
        thumbMap[editingBookmark.id] = {
          type: "url",
          src: u.href,
          updatedAt: Date.now()
        };
        await saveThumbMap();
        applySearch();
        return;
      }
    } catch { /* ignore */ }
  }

  // 2) File upload → convert to data URL and store
  const file = thumbFile.files?.[0];
  if (file) {
    const dataUrl = await fileToDataURL(file);
    thumbMap[editingBookmark.id] = {
      type: "dataUrl",
      src: dataUrl,
      updatedAt: Date.now()
    };
    await saveThumbMap();
    applySearch();
    return;
  }

  // If neither provided, just close with no changes
});

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error("Failed to read file"));
    fr.onload = () => resolve(fr.result);
    fr.readAsDataURL(file);
  });
}

// ---------- Live updates when bookmarks change ----------
chrome.bookmarks.onCreated.addListener(async () => {
  await fetchBookmarks();
  applySearch();
});
chrome.bookmarks.onRemoved.addListener(async (id) => {
  delete thumbMap[id];
  await saveThumbMap();
  await fetchBookmarks();
  applySearch();
});
chrome.bookmarks.onChanged.addListener(async () => {
  await fetchBookmarks();
  applySearch();
});
chrome.bookmarks.onMoved.addListener(async () => {
  await fetchBookmarks();
  applySearch();
});

// ---------- Boot ----------
(async function init() {
  await loadThumbMap();
  await fetchBookmarks();
  renderList(allBookmarks);
  searchInput.addEventListener("input", applySearch);
})();
