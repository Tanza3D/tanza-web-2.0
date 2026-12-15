import {DoRequest} from "./requests";

export {ImageUrl} from "./image";

// requests are kept small so php upload limits don't get hit
const UPLOAD_CHUNK_BYTES = 24 * 1024 * 1024;
const UPLOAD_CHUNK_FILES = 8;

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "avif", "svg"];

export function ParseItem(item) {
    if (typeof item.Images === "string") {
        item.Images = JSON.parse(item.Images);
    }
    if (!Array.isArray(item.Images)) {
        item.Images = [];
    }
    item.ID = parseInt(item.ID);
    item.Visible = parseInt(item.Visible);
    item.Captions = ParseCaptions(item.Captions);
    return item;
}

export function ParseCaptions(captions) {
    if (typeof captions === "string") {
        try {
            captions = JSON.parse(captions);
        } catch (e) {
            captions = {};
        }
    }
    // php sends empty ones as []
    if (captions === null || typeof captions !== "object" || Array.isArray(captions)) {
        return {};
    }
    return captions;
}

// same as Portfolio::KeyFromName on the server
export function KeyFromName(name) {
    let key = name.toLowerCase();
    key = key.replace(/[^a-z0-9]+/g, "-");
    key = key.replace(/^-+|-+$/g, "");
    key = key.substring(0, 80);
    key = key.replace(/^-+|-+$/g, "");

    if (key === "" || /^\d+$/.test(key)) {
        key = "item-" + key;
        key = key.replace(/^-+|-+$/g, "");
    }
    return key;
}

// small.webp / medium.webp, busted whenever the cover image changes
export function CoverUrl(item, size = "small") {
    if (item.Images.length === 0) {
        return "";
    }
    if (item.Images[0].startsWith("http")) {
        return item.Images[0];
    }
    return "/img/portfolio/" + item.ID + "/" + size + ".webp?c=" + encodeURIComponent(item.Images[0] + item.CoverWidth);
}

export function IsImageFile(file) {
    if (file.type.startsWith("image/")) {
        return true;
    }
    const extension = file.name.split(".").pop().toLowerCase();
    return IMAGE_EXTENSIONS.includes(extension);
}

export function NameFromFile(file) {
    let name = file.name.replace(/\.[^.]+$/, "");
    name = name.replace(/[-_]+/g, " ").trim();
    // pasted screenshots are always called "image"
    if (name === "" || name === "image") {
        return "Untitled";
    }
    return name;
}

// mysql "2023-05-12 15:34:20" <-> datetime-local "2023-05-12T15:34"
export function DateToInput(date) {
    if (!date) {
        return "";
    }
    // handles "2023-05-12", "2023-05-12 15:34:20" and "2023-05-12T15:34"
    const match = String(date).match(/(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/);
    if (!match) {
        return "";
    }
    if (match[2]) {
        return match[1] + "T" + match[2];
    }
    return match[1] + "T00:00";
}

export function InputToDate(value) {
    if (!value) {
        return "";
    }
    return value.replace("T", " ") + ":00";
}

export function NowForInput() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().substring(0, 16);
}

export function FormatDate(date) {
    if (!date) {
        return "";
    }
    return new Date(date.replace(" ", "T")).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
    });
}

function checkResponse(response) {
    if (response && response.error) {
        throw new Error(response.error);
    }
    return response;
}

export async function GetItems() {
    const items = await DoRequest("POST", "/admin/api/portfolio");
    if (!Array.isArray(items)) {
        return [];
    }
    return items.map(ParseItem);
}

export async function SetFields(ids, fields) {
    return checkResponse(await DoRequest("POST", "/admin/api/portfolio/set", {ids, fields}));
}

export async function DeleteItems(ids) {
    return checkResponse(await DoRequest("POST", "/admin/api/portfolio/delete", {ids}));
}

export async function SetImages(id, images) {
    return ParseItem(checkResponse(await DoRequest("POST", `/admin/api/portfolio/${id}/images/set`, {images})));
}

export async function RegenerateCover(id) {
    return ParseItem(checkResponse(await DoRequest("POST", `/admin/api/portfolio/${id}/cover`)));
}

// uploads come back as the item with Duplicates tacked on, this splits them apart
function parseUpload(response) {
    checkResponse(response);

    let duplicates = [];
    if (Array.isArray(response.Duplicates)) {
        duplicates = response.Duplicates;
    }
    delete response.Duplicates;

    return {item: ParseItem(response), duplicates: duplicates};
}

function filesToForm(files, fields) {
    const form = new FormData();
    let x = 0;
    for (const file of files) {
        form.append(x, file, file.name || ("image-" + x + ".png"));
        x++;
    }
    for (const key in fields) {
        form.append(key, fields[key]);
    }
    return form;
}

function chunkFiles(files) {
    const chunks = [];
    let current = [];
    let currentBytes = 0;
    for (const file of files) {
        const full = current.length >= UPLOAD_CHUNK_FILES || currentBytes + file.size > UPLOAD_CHUNK_BYTES;
        if (full && current.length > 0) {
            chunks.push(current);
            current = [];
            currentBytes = 0;
        }
        current.push(file);
        currentBytes += file.size;
    }
    if (current.length > 0) {
        chunks.push(current);
    }
    return chunks;
}

function totalBytes(files) {
    let total = 0;
    for (const file of files) {
        total += file.size;
    }
    return total;
}

// creates a new item from the first file, then adds the rest to it.
// onProgress gets a 0-1 fraction across everything, resolves to {item, duplicates}
export async function UploadItem(files, fields, onProgress = () => {
}) {
    const total = totalBytes(files) || 1;
    const first = files[0];

    const form = filesToForm([first], fields);
    const result = parseUpload(await DoRequest("POST", "/admin/api/portfolio/upload", form, {
        onProgress: (fraction) => {
            onProgress((fraction * first.size) / total);
        }
    }));

    if (files.length === 1) {
        onProgress(1);
        return result;
    }

    const rest = await AddImages(result.item.ID, files.slice(1), (fraction) => {
        onProgress((first.size + fraction * (total - first.size)) / total);
    });
    return {item: rest.item, duplicates: result.duplicates.concat(rest.duplicates)};
}

// adds images to an existing item, one request at a time so the image list never races itself.
// resolves to {item, duplicates}
export async function AddImages(id, files, onProgress = () => {
}) {
    const total = totalBytes(files) || 1;
    let done = 0;
    let item = null;
    let duplicates = [];

    for (const chunk of chunkFiles(files)) {
        const chunkSize = totalBytes(chunk);
        const form = filesToForm(chunk, {});
        const result = parseUpload(await DoRequest("POST", `/admin/api/portfolio/${id}/images/add`, form, {
            onProgress: (fraction) => {
                onProgress((done + fraction * chunkSize) / total);
            }
        }));
        item = result.item;
        duplicates = duplicates.concat(result.duplicates);
        done += chunkSize;
    }

    onProgress(1);
    return {item: item, duplicates: duplicates};
}

// runs async tasks with a limit on how many go at once
export async function RunLimited(tasks, limit) {
    const results = [];
    let next = 0;

    async function worker() {
        while (next < tasks.length) {
            const index = next;
            next++;
            try {
                results[index] = await tasks[index]();
            } catch (e) {
                results[index] = e;
            }
        }
    }

    const workers = [];
    for (let x = 0; x < Math.min(limit, tasks.length); x++) {
        workers.push(worker());
    }
    await Promise.all(workers);
    return results;
}

export async function GetCovers() {
    const covers = await DoRequest("POST", "/admin/api/covers");
    if (!Array.isArray(covers)) {
        return [];
    }
    return covers;
}

export async function SetCoverHidden(link, hidden) {
    return checkResponse(await DoRequest("POST", "/admin/api/covers/set", {link, hidden: hidden ? 1 : 0}));
}
