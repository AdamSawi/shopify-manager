const fs = require("node:fs");
const path = require("node:path");

const MEDIA_TYPES = new Map([
  [".gif", "image/gif"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

const ALLOWED_MEDIA_METHODS = "GET, HEAD";
const MEDIA_ROUTE_PREFIX = "/media/";

function getMediaContentType(filePath) {
  return MEDIA_TYPES.get(path.extname(filePath).toLowerCase()) || "";
}

function sendMediaJson(response, statusCode, payload, extraHeaders = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function isSafeMediaName(name) {
  return (
    Boolean(name) &&
    !name.includes("\0") &&
    !name.includes("/") &&
    !name.includes("\\") &&
    name === path.basename(name) &&
    getMediaContentType(name)
  );
}

function resolveMediaPath(mediaDir, requestPathname, routePrefix = MEDIA_ROUTE_PREFIX) {
  if (!requestPathname.startsWith(routePrefix)) return null;

  let relativeName;
  try {
    relativeName = decodeURIComponent(requestPathname.slice(routePrefix.length));
  } catch {
    return null;
  }
  if (!isSafeMediaName(relativeName)) return null;

  const mediaRoot = path.resolve(mediaDir);
  const filePath = path.resolve(mediaRoot, relativeName);
  if (filePath !== mediaRoot && !filePath.startsWith(`${mediaRoot}${path.sep}`)) {
    return null;
  }

  return filePath;
}

function buildPublicMediaUrl(name, config) {
  if (!isSafeMediaName(name)) {
    throw new Error(`Invalid public media filename: ${name}`);
  }

  return new URL(`/media/${encodeURIComponent(name)}`, config.appUrl).toString();
}

function listPublicMedia(config) {
  try {
    return fs
      .readdirSync(config.publicMediaDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .filter((name) => getMediaContentType(name))
      .sort()
      .map((name) => ({
        name,
        url: buildPublicMediaUrl(name, config),
      }));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}


function describeMediaApi(config) {
  return {
    mediaDir: config.publicMediaDir,
    route: `${MEDIA_ROUTE_PREFIX}<filename>`,
    allowedMethods: {
      "/api/media": ["GET", "HEAD"],
      "/media/<filename>": ["GET", "HEAD"],
    },
    allowedExtensions: [...MEDIA_TYPES.keys()].sort(),
    media: listPublicMedia(config),
  };
}

function serveMediaIndex(request, response, config) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendMediaJson(
      response,
      405,
      { error: "Method not allowed", allowedMethods: ["GET", "HEAD"] },
      { Allow: ALLOWED_MEDIA_METHODS },
    );
    return true;
  }

  if (request.method === "HEAD") {
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
    });
    response.end();
    return true;
  }

  try {
    sendMediaJson(response, 200, describeMediaApi(config));
  } catch (error) {
    sendMediaJson(response, 500, {
      error: "Unable to list public media",
      detail: error.message,
    });
  }
  return true;
}

function servePublicMedia(request, response, config) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendMediaJson(
      response,
      405,
      { error: "Method not allowed", allowedMethods: ["GET", "HEAD"] },
      { Allow: ALLOWED_MEDIA_METHODS },
    );
    return true;
  }

  const url = new URL(request.url, `http://${request.headers.host}`);
  const filePath = resolveMediaPath(config.publicMediaDir, url.pathname);
  const contentType = filePath ? getMediaContentType(filePath) : "";

  if (!filePath || !contentType) {
    sendMediaJson(response, 404, { error: "Media not found" });
    return true;
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      sendMediaJson(response, 500, {
        error: "Unable to read media file",
        detail: error.message,
      });
      return true;
    }
  }

  if (!stat || !stat.isFile()) {
    sendMediaJson(response, 404, { error: "Media not found" });
    return true;
  }

  const safeName = path.basename(filePath).replace(/[\r\n"]/g, "");
  response.writeHead(200, {
    "Cache-Control": "public, max-age=300",
    "Content-Length": stat.size,
    "Content-Type": contentType,
    "Content-Disposition": `inline; filename="${safeName}"`,
  });

  if (request.method === "HEAD") {
    response.end();
    return true;
  }

  fs.createReadStream(filePath)
    .on("error", () => {
      if (!response.destroyed) response.destroy();
    })
    .pipe(response);
  return true;
}

module.exports = {
  buildPublicMediaUrl,
  describeMediaApi,
  isSafeMediaName,
  listPublicMedia,
  resolveMediaPath,
  serveMediaIndex,
  servePublicMedia,
};
