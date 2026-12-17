// Turns a pasted music link into what the canvas is for. Accepts the links Ciel shares (ciel.party),
// the same paths on YouTube Music / YouTube, and the older ciel.party/open/<kind>/<id> form.
const ID = /^[A-Za-z0-9_-]+$/;
const KINDS = ["song", "artist", "album", "playlist"];

function browseKind(id) {
  if (id.startsWith("MPRE")) return "album";
  if (id.startsWith("UC")) return "artist";
  if (id.startsWith("VL")) return "playlist";
  return null;
}

export function canvasTargetFromLink(text) {
  let url;
  try { url = new URL(String(text ?? "").trim()); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  const pick = (kind, id) => (kind && id && ID.test(id) ? { kind, id } : null);

  if (host === "youtu.be") return parts[0]?.length === 11 ? pick("song", parts[0]) : null;
  if (!["ciel.party", "music.youtube.com", "youtube.com", "m.youtube.com"].includes(host)) return null;

  if (parts[0] === "watch") { const v = url.searchParams.get("v") ?? ""; return v.length === 11 ? pick("song", v) : null; }
  if (parts[0] === "playlist") return pick("playlist", url.searchParams.get("list"));
  if (parts[0] === "channel") return pick("artist", parts[1]);
  if (parts[0] === "browse" && parts[1]) {
    const id = parts[1];
    const kind = browseKind(id);
    return pick(kind, kind === "playlist" ? id.slice(2) : id);
  }
  if (parts[0] === "open" && KINDS.includes(parts[1])) return pick(parts[1], parts[2]);
  return null;
}

// The file name the video is uploaded under.
export function canvasAsset(target) {
  return target ? target.id : null;
}
