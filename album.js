"use strict";

const byId = id => document.getElementById(id);
const stateKey = "betta-primo-mese-v1";
const photoFrame = byId("photo-frame");
const cover = byId("cover");
const reader = byId("reader");
const spreads = byId("spreads");
const book = byId("book");
const ending = byId("last-spread");
const closing = byId("closing-spread");
const finalVideo = byId("final-video");
const videoToggle = byId("video-toggle");
const lastIndex = memories.length + 1;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const counter = byId("counter");
const notes = byId("notes");
const comment = byId("comment");
const status = byId("note-status");
const favorite = byId("favorite");
const grid = byId("grid");
const filter = byId("filter");
const audio = byId("audio");
const drafts = {};
let state = {notes: {}, favorites: []};
try {
  const saved = JSON.parse(localStorage.getItem(stateKey));
  if (saved?.notes && Array.isArray(saved.favorites)) {
    state = {notes: saved.notes, favorites: saved.favorites};
  }
} catch {}
let index = 0;
let trackIndex = 0;
let favoritesOnly = false;
let start = null;
let swipeTime = -1000;
let turning = false;
let queuedPage = null;
let musicPausedManually = false;
let resumeAfterVideo = false;

function save() {
  try {
    localStorage.setItem(stateKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function labelFor(i) {
  return memories[i].video ? "Video · ricordo " + (i + 1) : "Foto " + (i + 1);
}

function photoURL(memory, thumb = false) {
  return "assets/" + memory.id + (thumb ? "-t" : "") + ".webp";
}

function makeImage(src, alt) {
  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  return img;
}

function renderNotes() {
  const id = memories[index].id;
  notes.replaceChildren();
  for (const entry of state.notes[id] || []) {
    const item = document.createElement("li");
    item.textContent = entry;
    notes.append(item);
  }
  const liked = state.favorites.includes(id);
  favorite.querySelector("span").textContent = liked ? "♥" : "♡";
  favorite.setAttribute("aria-pressed", String(liked));
}

function renderPage() {
  const isMemory = index < memories.length;
  book.hidden = !isMemory;
  ending.hidden = index !== memories.length;
  closing.hidden = index !== lastIndex;
  byId("prev").disabled = index === 0;
  byId("next").disabled = index === lastIndex;
  byId("progress").max = lastIndex + 1;
  byId("progress").value = index + 1;
  if (!isMemory) {
    photoFrame.replaceChildren();
    return;
  }
  const memory = memories[index];
  if (memory.video) {
    const video = document.createElement("video");
    video.poster = photoURL(memory);
    video.src = "assets/" + memory.id + ".mp4";
    video.controls = true;
    video.playsInline = true;
    video.preload = "none";
    video.setAttribute("aria-label", labelFor(index));
    video.addEventListener("play", () => audio.pause());
    photoFrame.replaceChildren(video);
  } else {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Ingrandisci " + labelFor(index).toLowerCase());
    button.append(makeImage(photoURL(memory), labelFor(index) + " dell’album"));
    button.addEventListener("click", () => {
      if (performance.now() - swipeTime < 350) return;
      const zoom = byId("zoom-photo");
      zoom.src = photoURL(memory);
      zoom.alt = labelFor(index) + " dell’album";
      byId("zoom-dialog").showModal();
    });
    photoFrame.replaceChildren(button);
  }
  counter.textContent = "Ricordo " + (index + 1) + " di " + memories.length;
  comment.value = drafts[memory.id] || "";
  status.textContent = "";
  renderNotes();
  for (const next of [memories[index - 1], memories[index + 1]]) {
    if (next) makeImage(photoURL(next), "");
  }
}

function getSpread() {
  if (index === lastIndex) return closing;
  return index === memories.length ? ending : book;
}

function makeTurningLeaf(source, direction, isCover = false) {
  const size = source.getBoundingClientRect();
  const leaf = document.createElement("div");
  leaf.className = "turning-leaf";
  leaf.inert = true;
  leaf.setAttribute("aria-hidden", "true");
  leaf.style.height = size.height + "px";
  leaf.style.transformOrigin = direction > 0 ? "left center" : "right center";

  const face = source.cloneNode(true);
  face.removeAttribute("id");
  face.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  face.querySelectorAll("video").forEach(video => video.replaceWith(makeImage(video.poster, "")));
  face.classList.add("leaf-front");

  const back = document.createElement("div");
  back.className = isCover ? "leaf-back cover-lining" : "leaf-back";
  leaf.append(face, back);
  return leaf;
}

async function turnLeaf(leaf, direction, duration) {
  try {
    await leaf.animate([
      {transform:"rotateY(0)",opacity:1,offset:0},
      {transform:`rotateY(${-direction * 96}deg)`,opacity:1,offset:.55},
      {transform:`rotateY(${-direction * 168}deg)`,opacity:0,offset:1}
    ], {duration,easing:"cubic-bezier(.39,.14,.29,.97)"}).finished;
  } finally {
    leaf.remove();
  }
}

async function go(target) {
  if (target < 0 || target > lastIndex) return;
  if (turning) {
    queuedPage = target;
    return;
  }
  if (target === index) return;
  turning = true;
  const direction = Math.sign(target - index);
  if (index < memories.length) {
    drafts[memories[index].id] = comment.value;
    photoFrame.querySelector("video")?.pause();
  }
  if (index === lastIndex) pauseFinalVideo();
  if (spreads.getBoundingClientRect().top < -80) reader.scrollIntoView({block:"start",behavior:"instant"});
  const leaf = reducedMotion.matches ? null : makeTurningLeaf(getSpread(), direction);
  if (leaf) spreads.append(leaf);
  index = target;
  renderPage();
  if (leaf) await turnLeaf(leaf, direction, 520);
  turning = false;
  const queued = queuedPage;
  queuedPage = null;
  if (queued !== null && !reader.hidden) go(queued);
}

async function openAlbum() {
  if (!reader.hidden) return;
  if (!musicPausedManually) {
    // Call play directly inside the tap, before any transition or await.
    playAudio();
  }
  byId("mini").hidden = false;
  const leaf = reducedMotion.matches ? null : makeTurningLeaf(cover, 1, true);
  if (leaf) {
    leaf.classList.add("turning-cover");
    leaf.style.top = cover.offsetTop + "px";
    cover.parentElement.append(leaf);
  }
  index = 0;
  renderPage();
  cover.hidden = true;
  reader.hidden = false;
  window.scrollTo({top:0,behavior:"instant"});
  byId("back-cover").focus({preventScroll:true});
  if (leaf) await turnLeaf(leaf, 1, 770);
}

cover.addEventListener("click", openAlbum);
let coverTouch = null;
cover.addEventListener("pointerdown", event => {
  if (event.isPrimary && event.pointerType !== "mouse") coverTouch = {x:event.clientX,y:event.clientY};
});
cover.addEventListener("pointercancel", () => {coverTouch = null;});
cover.addEventListener("pointerup", event => {
  if (!coverTouch) return;
  const x = event.clientX - coverTouch.x;
  const y = event.clientY - coverTouch.y;
  coverTouch = null;
  if (x < -40 && -x > Math.abs(y) * 1.3) openAlbum();
});
function closeAlbum() {
  queuedPage = null;
  if (index < memories.length) drafts[memories[index].id] = comment.value;
  photoFrame.querySelector("video")?.pause();
  pauseFinalVideo();
  reader.hidden = true;
  cover.hidden = false;
  window.scrollTo({top:0,behavior:"instant"});
  byId("open-cover").focus({preventScroll:true});
  if (!reducedMotion.matches) {
    cover.animate([
      {transform:"rotateY(-105deg)",opacity:.25},
      {transform:"rotateY(0)",opacity:1}
    ], {duration:730,easing:"cubic-bezier(.39,.14,.29,.97)"});
  }
}

byId("back-cover").addEventListener("click", closeAlbum);
byId("close-album").addEventListener("click", closeAlbum);
byId("open-ending").addEventListener("click", () => {
  byId("index-dialog").close();
  go(memories.length);
});
byId("prev").addEventListener("click", () => go(index - 1));
byId("next").addEventListener("click", () => go(index + 1));

spreads.addEventListener("pointerdown", event => {
  if (event.pointerType === "mouse" || !event.isPrimary ||
      event.target.closest("video,textarea,input,#comment-form,button:not(.photo-frame button)")) return;
  start = {x:event.clientX,y:event.clientY,id:event.pointerId};
});
spreads.addEventListener("pointercancel", () => {start = null;});
spreads.addEventListener("pointerup", event => {
  if (!start || start.id !== event.pointerId) return;
  const x = event.clientX - start.x;
  const y = event.clientY - start.y;
  start = null;
  if (Math.abs(x) > 40 && Math.abs(x) > Math.abs(y) * 1.3) {
    swipeTime = performance.now();
    go(index + (x < 0 ? 1 : -1));
  }
});
document.addEventListener("keydown", event => {
  if (reader.hidden || document.querySelector("dialog[open]") || event.target.closest("textarea,input,video,audio") ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    const rect = spreads.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) return;
    event.preventDefault();
    go(index + (event.key === "ArrowLeft" ? -1 : 1));
  }
});

favorite.addEventListener("click", () => {
  const id = memories[index].id;
  if (state.favorites.includes(id)) state.favorites = state.favorites.filter(item => item !== id);
  else state.favorites.push(id);
  const persisted = save();
  renderNotes();
  if (!persisted) status.textContent = "I Mi piace restano disponibili finché questa pagina è aperta.";
});
byId("comment-form").addEventListener("submit", event => {
  event.preventDefault();
  const entry = comment.value.trim();
  if (!entry) {
    comment.focus();
    return;
  }
  const id = memories[index].id;
  (state.notes[id] ??= []).push(entry);
  drafts[id] = "";
  comment.value = "";
  const persisted = save();
  renderNotes();
  notes.scrollTop = notes.scrollHeight;
  status.textContent = persisted ? "Pensiero salvato." : "Pensiero aggiunto. Condividilo prima di chiudere la pagina.";
});
byId("share-notes").addEventListener("click", async () => {
  const lines = memories.flatMap((memory, i) => (state.notes[memory.id] || []).map(entry => labelFor(i) + "\n" + entry));
  if (!lines.length) {
    status.textContent = "Aggiungi un pensiero per condividerlo.";
    return;
  }
  const title = "I pensieri del nostro primo mese";
  const text = title + "\n\n" + lines.join("\n\n");
  if (navigator.share) {
    try {
      await navigator.share({title,text});
      status.textContent = "Condivisione completata.";
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(new Blob([text], {type:"text/plain;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "I-pensieri-del-nostro-primo-mese.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = "Pensieri scaricati.";
});

function renderGrid() {
  grid.replaceChildren();
  for (const [i,memory] of memories.entries()) {
    if (favoritesOnly && !state.favorites.includes(memory.id)) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Apri " + labelFor(i).toLowerCase());
    const thumb = makeImage(photoURL(memory, true), "");
    thumb.loading = "lazy";
    button.append(thumb, (state.favorites.includes(memory.id) ? "♥ " : "") + (memory.video ? "Video" : i + 1));
    button.addEventListener("click", () => {
      byId("index-dialog").close();
      go(i);
    });
    grid.append(button);
  }
  if (!grid.childElementCount) grid.textContent = "I ricordi a cui metti un cuore appariranno qui.";
}
filter.addEventListener("click", () => {
  favoritesOnly = !favoritesOnly;
  filter.setAttribute("aria-pressed", String(favoritesOnly));
  filter.textContent = favoritesOnly ? "♥ Mostra tutti" : "♡ Solo Mi piace";
  renderGrid();
});
byId("open-index").addEventListener("click", () => {
  renderGrid();
  byId("index-dialog").showModal();
});

const trackButtons = tracks.map((track, i) => {
  const row = document.createElement("li");
  const button = document.createElement("button");
  const title = document.createElement("strong");
  const artist = document.createElement("small");
  title.textContent = track.title;
  artist.textContent = track.artist;
  button.type = "button";
  button.append(title, artist);
  button.addEventListener("click", () => selectTrack(i, true));
  row.append(button);
  byId("tracklist").append(row);
  return button;
});

function pausePlaylistForVideo() {
  if (!audio.paused) resumeAfterVideo = true;
  audio.pause();
}

function pauseFinalVideo() {
  if (!finalVideo.paused) finalVideo.pause();
  videoToggle.textContent = "▶ Riproduci il video";
  if (resumeAfterVideo) {
    resumeAfterVideo = false;
    playAudio();
  }
}

videoToggle.addEventListener("click", () => {
  if (!finalVideo.paused) {
    pauseFinalVideo();
    return;
  }
  byId("video-status").textContent = "";
  pausePlaylistForVideo();
  finalVideo.play().catch(error => {
    if (error.name !== "AbortError") byId("video-status").textContent = "Il video non si è caricato. Tocca Riproduci per riprovare.";
    pauseFinalVideo();
  });
});
finalVideo.addEventListener("play", () => {
  pausePlaylistForVideo();
  videoToggle.textContent = "Ⅱ Metti in pausa il video";
});
finalVideo.addEventListener("pause", pauseFinalVideo);
finalVideo.addEventListener("ended", pauseFinalVideo);

function playAudio() {
  if (!finalVideo.paused) {
    resumeAfterVideo = false;
    finalVideo.pause();
  }
  byId("audio-status").textContent = "";
  byId("photo-frame").querySelector("video")?.pause();
  if (audio.error) audio.load();
  audio.play().catch(error => {
    if (error.name === "AbortError") return;
    byId("mini-caption").textContent = "Tocca ▶ per la musica";
    byId("mini").hidden = false;
    byId("audio-status").textContent = error.name === "NotAllowedError"
      ? "Tocca il tasto Riproduci per avviare la musica."
      : "Il brano non si è caricato. Riprova con il tasto Riproduci.";
  });
}

function selectTrack(i, play = false) {
  byId("audio-status").textContent = "";
  if (!audio.getAttribute("src") || i !== trackIndex) audio.src = tracks[i].src;
  trackIndex = i;
  trackButtons.forEach((button,j) => button.setAttribute("aria-current",String(i === j)));
  byId("mini-title").textContent = tracks[i].title;
  if (play) {
    musicPausedManually = false;
    playAudio();
  }
}

byId("open-music").addEventListener("click", () => byId("music-dialog").showModal());
byId("mini-details").addEventListener("click", () => byId("music-dialog").showModal());
byId("prev-track").addEventListener("click", () => selectTrack((trackIndex - 1 + tracks.length) % tracks.length, true));
byId("next-track").addEventListener("click", () => selectTrack((trackIndex + 1) % tracks.length, true));
byId("mini-toggle").addEventListener("click", () => {
  if (audio.paused) {
    musicPausedManually = false;
    playAudio();
  } else {
    musicPausedManually = true;
    audio.pause();
  }
});
audio.addEventListener("ended", () => selectTrack((trackIndex + 1) % tracks.length,true));
audio.addEventListener("playing", () => {
  byId("mini-caption").textContent = "La nostra playlist";
  byId("audio-status").textContent = "";
  if (!finalVideo.paused) {
    audio.pause();
    return;
  }
  photoFrame.querySelector("video")?.pause();
  byId("mini").hidden = false;
  byId("mini-toggle").textContent = "Ⅱ";
  byId("mini-toggle").setAttribute("aria-label", "Metti in pausa");
});
audio.addEventListener("pause", () => {
  byId("mini-toggle").textContent = "▶";
  byId("mini-toggle").setAttribute("aria-label", "Riproduci musica");
});
document.querySelectorAll("dialog").forEach(dialog => {
  dialog.querySelector(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
});

selectTrack(0);
renderPage();
audio.play().catch(() => {});
