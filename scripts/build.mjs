import { deflateSync } from "node:zlib";
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_DIR = path.join(ROOT, "src");
const MANIFEST_DIR = path.join(ROOT, "manifests");
const DIST_DIR = path.join(ROOT, "dist");
const ARTIFACTS_DIR = path.join(ROOT, "artifacts");
const ICON_SIZES = [16, 32, 48, 128];
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  typeBuffer.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 8 + data.length);
  return chunk;
}

function roundedRectContains(x, y, left, top, right, bottom, radius) {
  if (x < left || x >= right || y < top || y >= bottom) {
    return false;
  }

  const centerX = Math.max(left + radius, Math.min(x, right - radius));
  const centerY = Math.max(top + radius, Math.min(y, bottom - radius));
  const deltaX = x - centerX;
  const deltaY = y - centerY;
  return deltaX * deltaX + deltaY * deltaY <= radius * radius;
}

function blendPixel(pixels, width, x, y, color) {
  const offset = (y * width + x) * 4;
  const sourceAlpha = color[3] / 255;
  const destinationAlpha = pixels[offset + 3] / 255;
  const outputAlpha = sourceAlpha + destinationAlpha * (1 - sourceAlpha);

  if (outputAlpha === 0) {
    return;
  }

  for (let channel = 0; channel < 3; channel += 1) {
    pixels[offset + channel] = Math.round(
      (color[channel] * sourceAlpha +
        pixels[offset + channel] * destinationAlpha * (1 - sourceAlpha)) /
        outputAlpha,
    );
  }
  pixels[offset + 3] = Math.round(outputAlpha * 255);
}

function drawRoundedRect(pixels, width, bounds, radius, color) {
  const [left, top, right, bottom] = bounds.map(Math.round);
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      if (
        roundedRectContains(
          x + 0.5,
          y + 0.5,
          left,
          top,
          right,
          bottom,
          radius,
        )
      ) {
        blendPixel(pixels, width, x, y, color);
      }
    }
  }
}

function drawRoundedOutline(pixels, width, bounds, radius, thickness, color) {
  const [left, top, right, bottom] = bounds;
  const innerBounds = [
    left + thickness,
    top + thickness,
    right - thickness,
    bottom - thickness,
  ];
  const roundedBounds = bounds.map(Math.round);

  for (let y = roundedBounds[1]; y < roundedBounds[3]; y += 1) {
    for (let x = roundedBounds[0]; x < roundedBounds[2]; x += 1) {
      const insideOuter = roundedRectContains(
        x + 0.5,
        y + 0.5,
        left,
        top,
        right,
        bottom,
        radius,
      );
      const insideInner = roundedRectContains(
        x + 0.5,
        y + 0.5,
        ...innerBounds,
        Math.max(0, radius - thickness),
      );

      if (insideOuter && !insideInner) {
        blendPixel(pixels, width, x, y, color);
      }
    }
  }
}

function downsample(pixels, sourceSize, factor) {
  const targetSize = sourceSize / factor;
  const result = Buffer.alloc(targetSize * targetSize * 4);

  for (let y = 0; y < targetSize; y += 1) {
    for (let x = 0; x < targetSize; x += 1) {
      let sumAlpha = 0;
      const premultiplied = [0, 0, 0];

      for (let sampleY = 0; sampleY < factor; sampleY += 1) {
        for (let sampleX = 0; sampleX < factor; sampleX += 1) {
          const sourceX = x * factor + sampleX;
          const sourceY = y * factor + sampleY;
          const sourceOffset = (sourceY * sourceSize + sourceX) * 4;
          const alpha = pixels[sourceOffset + 3];
          sumAlpha += alpha;
          for (let channel = 0; channel < 3; channel += 1) {
            premultiplied[channel] += pixels[sourceOffset + channel] * alpha;
          }
        }
      }

      const samples = factor * factor;
      const targetOffset = (y * targetSize + x) * 4;
      result[targetOffset + 3] = Math.round(sumAlpha / samples);
      if (sumAlpha > 0) {
        for (let channel = 0; channel < 3; channel += 1) {
          result[targetOffset + channel] = Math.round(
            premultiplied[channel] / sumAlpha,
          );
        }
      }
    }
  }

  return result;
}

function createIconPng(size) {
  const supersampling = 4;
  const canvasSize = size * supersampling;
  const pixels = Buffer.alloc(canvasSize * canvasSize * 4);
  const unit = canvasSize;

  drawRoundedRect(
    pixels,
    canvasSize,
    [unit * 0.04, unit * 0.04, unit * 0.96, unit * 0.96],
    unit * 0.21,
    [37, 99, 235, 255],
  );
  drawRoundedOutline(
    pixels,
    canvasSize,
    [unit * 0.18, unit * 0.2, unit * 0.67, unit * 0.65],
    unit * 0.065,
    unit * 0.065,
    [255, 255, 255, 170],
  );
  drawRoundedOutline(
    pixels,
    canvasSize,
    [unit * 0.36, unit * 0.36, unit * 0.83, unit * 0.8],
    unit * 0.065,
    unit * 0.075,
    [255, 255, 255, 255],
  );

  const rgba = downsample(pixels, canvasSize, supersampling);
  const scanlines = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * (1 + size * 4);
    scanlines[rowOffset] = 0;
    rgba.copy(scanlines, rowOffset + 1, y * size * 4, (y + 1) * size * 4);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(scanlines, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function listFiles(directory, relativePath = "") {
  const entries = await readdir(path.join(directory, relativePath), {
    withFileTypes: true,
  });
  const files = [];

  for (const entry of entries.sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    const childPath = path.join(relativePath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(directory, childPath)));
    } else if (entry.isFile()) {
      files.push(childPath);
    }
  }

  return files;
}

async function createZip(sourceDirectory, outputPath) {
  const relativeFiles = await listFiles(sourceDirectory);
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  for (const relativeFile of relativeFiles) {
    const fileName = relativeFile.split(path.sep).join("/");
    const fileNameBuffer = Buffer.from(fileName, "utf8");
    const data = await readFile(path.join(sourceDirectory, relativeFile));
    const checksum = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x0021, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(fileNameBuffer.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, fileNameBuffer, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x0021, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(fileNameBuffer.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(localOffset, 42);
    centralParts.push(centralHeader, fileNameBuffer);

    localOffset += localHeader.length + fileNameBuffer.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(relativeFiles.length, 8);
  endRecord.writeUInt16LE(relativeFiles.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(localOffset, 16);
  endRecord.writeUInt16LE(0, 20);

  await writeFile(
    outputPath,
    Buffer.concat([...localParts, centralDirectory, endRecord]),
  );
}
async function copyCommonFiles(outputDirectory) {
  await copyFile(
    path.join(SOURCE_DIR, "background.js"),
    path.join(outputDirectory, "background.js"),
  );
  await copyFile(
    path.join(SOURCE_DIR, "core.js"),
    path.join(outputDirectory, "core.js"),
  );
  await cp(path.join(SOURCE_DIR, "_locales"), path.join(outputDirectory, "_locales"), {
    recursive: true,
  });

  const iconsDirectory = path.join(outputDirectory, "icons");
  await mkdir(iconsDirectory, { recursive: true });
  for (const size of ICON_SIZES) {
    await writeFile(
      path.join(iconsDirectory, `icon-${size}.png`),
      createIconPng(size),
    );
  }
}

async function buildBrowser(browserName) {
  const outputDirectory = path.join(DIST_DIR, browserName);
  await mkdir(outputDirectory, { recursive: true });
  await copyCommonFiles(outputDirectory);

  const manifest = JSON.parse(
    await readFile(path.join(MANIFEST_DIR, `${browserName}.json`), "utf8"),
  );
  await writeFile(
    path.join(outputDirectory, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  if (browserName === "chrome") {
    await copyFile(
      path.join(SOURCE_DIR, "offscreen.html"),
      path.join(outputDirectory, "offscreen.html"),
    );
    await copyFile(
      path.join(SOURCE_DIR, "offscreen.js"),
      path.join(outputDirectory, "offscreen.js"),
    );
  }

  const archivePath = path.join(
    ARTIFACTS_DIR,
    `copy-selected-tabs-${browserName}-${manifest.version}.zip`,
  );
  await createZip(outputDirectory, archivePath);
  return { outputDirectory, archivePath };
}

await rm(DIST_DIR, { recursive: true, force: true });
await rm(ARTIFACTS_DIR, { recursive: true, force: true });
await mkdir(DIST_DIR, { recursive: true });
await mkdir(ARTIFACTS_DIR, { recursive: true });

for (const browserName of ["chrome", "firefox"]) {
  const result = await buildBrowser(browserName);
  const archiveStats = await stat(result.archivePath);
  console.log(
    `${browserName}: ${path.relative(ROOT, result.outputDirectory)} and ${path.relative(ROOT, result.archivePath)} (${archiveStats.size} bytes)`,
  );
}
