const fs = require('fs');
const path = require('path');
const storage = require('./storage');

const IMG = /\.(jpe?g|png|webp)$/i;

function listDir(dir) {
  try {
    return fs.readdirSync(dir);
  } catch (err) {
    return [];
  }
}

// Lookbook photos of one product. Uploads live in the storage folder (outside the app in production).
// Photos shipped inside the app's public/ folder are only used until the admin has saved the product's
// lookbook once: after that the storage folder is the whole list, otherwise every deploy would bring
// deleted photos back (the shipped copies are restored with each new app folder).
function isLookbookManaged(slug) {
  const dir = path.join(storage.STORAGE_DIR, 'images', 'lookbook', slug);
  if (fs.existsSync(path.join(dir, '.managed'))) return true;
  return listDir(dir).some((f) => /^\d{3}_/.test(f) && IMG.test(f)); // saved order = files renamed 001_...
}

function markLookbookManaged(slug) {
  const dir = path.join(storage.STORAGE_DIR, 'images', 'lookbook', slug);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '.managed'), 'lookbook managed from admin\n');
  } catch (err) { /* best effort */ }
}

function listLookbookFiles(slug) {
  const names = new Set();
  const bases = storage.SEPARATE && isLookbookManaged(slug) ? [storage.STORAGE_DIR] : [storage.STORAGE_DIR, storage.PUBLIC_DIR];
  bases.forEach((base) => {
    listDir(path.join(base, 'images', 'lookbook', slug)).forEach((f) => {
      if (IMG.test(f)) names.add(f);
    });
  });
  return Array.from(names).sort();
}

function getLookbookImages(slug) {
  return listLookbookFiles(slug).map((f) => `/images/lookbook/${slug}/${f}`);
}

// Size chart of one product. An uploaded chart (storage) always wins over the copy shipped in the app's
// public/ folder, whatever its file type; a chart deleted in admin leaves a "<slug>.removed" marker so the
// shipped copy does not come back after the next deploy.
function getSizeChartUrl(slug) {
  const exts = ['jpg', 'jpeg', 'png', 'webp'];
  const dir = path.join(storage.STORAGE_DIR, 'images', 'sizecharts');
  for (const ext of exts) {
    if (fs.existsSync(path.join(dir, slug + '.' + ext))) return `/images/sizecharts/${slug}.${ext}`;
  }
  if (storage.SEPARATE && fs.existsSync(path.join(dir, slug + '.removed'))) return null;
  for (const ext of exts) {
    if (fs.existsSync(path.join(storage.PUBLIC_DIR, 'images', 'sizecharts', slug + '.' + ext))) return `/images/sizecharts/${slug}.${ext}`;
  }
  return null;
}

module.exports = { getLookbookImages, listLookbookFiles, markLookbookManaged, isLookbookManaged, getSizeChartUrl };
