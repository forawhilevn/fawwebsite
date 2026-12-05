const fs = require('fs');
const storage = require('../../utils/storage');
const path = require('path');
const db = require('../../db');
const { cropToFixedSize } = require('../../utils/imageProcess');
const { ensureBannerSchema } = require('../../services/bannerSchema');

const IMAGE_ERROR_MESSAGE = 'Ảnh không hợp lệ hoặc bị lỗi khi xử lý. Vui lòng thử lại với file JPG/PNG/GIF/WEBP khác.';

function removeUploadedFile(imageUrl) {
  if (imageUrl && imageUrl.startsWith('/images/uploads/')) {
    const filePath = path.join(storage.STORAGE_DIR, imageUrl);
    fs.unlink(filePath, () => {});
  }
}

const DEVICES = ['desktop', 'mobile'];
const SIZE_KEY = { desktop: 'hero', mobile: 'heroMobile' };
function cleanDevice(v) { return DEVICES.includes(v) ? v : 'desktop'; }

// A file can be shared by a desktop and a mobile banner (old banners were split in two),
// so it is only deleted when no banner uses it any more.
async function removeIfUnused(imageUrl) {
  if (!imageUrl) return;
  const used = await db('banners').where('image_url', imageUrl).orWhere('image_mobile_url', imageUrl).first();
  if (!used) removeUploadedFile(imageUrl);
}

async function bannerLists() {
  await ensureBannerSchema();
  const hero = await db('banners').where('type', 'hero').orderBy('sort_order').orderBy('id');
  return {
    desktopBanners: hero.filter((b) => b.device === 'desktop'),
    mobileBanners: hero.filter((b) => b.device === 'mobile'),
    archiveBanners: await db('banners').where('type', 'archive').orderBy('sort_order')
  };
}

async function renderWithError(req, res, message) {
  res.status(400).render('admin/banners', Object.assign({ title: 'Quản lý Banner - FAW Admin', error: message }, await bannerLists()));
}

async function listBanners(req, res, next) {
  try {
    res.render('admin/banners', Object.assign({ title: 'Quản lý Banner - FAW Admin', error: null }, await bannerLists()));
  } catch (err) {
    next(err);
  }
}

const BANNER_DIR = path.join(storage.STORAGE_DIR, 'images', 'uploads', 'banners');

// Crop one uploaded file and return its public URL (or null if there is no file).
async function processHeroFile(file, sizeKey) {
  if (!file) return null;
  const destPath = path.join(BANNER_DIR, file.filename);
  try {
    await cropToFixedSize(destPath, sizeKey);
  } catch (imgErr) {
    removeUploadedFile('/images/uploads/banners/' + file.filename);
    throw new Error('IMAGE');
  }
  return '/images/uploads/banners/' + file.filename;
}

// the form sends the picture as imageDesktop or imageMobile; whichever is there is used
function heroFile(req) {
  const f = req.files || {};
  return (f.imageDesktop || [])[0] || (f.imageMobile || [])[0] || null;
}
function cleanupHeroFiles(req) {
  const f = req.files || {};
  [].concat(f.imageDesktop || [], f.imageMobile || []).forEach((x) => removeUploadedFile('/images/uploads/banners/' + x.filename));
}

const back = (device) => '/admin/banner#banner-' + device;

async function createHeroBanner(req, res, next) {
  const device = cleanDevice(req.body.device);
  try {
    await ensureBannerSchema();
    const file = heroFile(req);
    if (!file) return res.redirect(back(device));
    let url;
    try {
      url = await processHeroFile(file, SIZE_KEY[device]);
    } catch (e) {
      cleanupHeroFiles(req);
      return renderWithError(req, res, IMAGE_ERROR_MESSAGE);
    }
    const maxSort = await db('banners').where({ type: 'hero', device }).max('sort_order as max').first();
    await db('banners').insert({
      image_url: url,
      image_mobile_url: null,
      device,
      link_url: req.body.linkUrl || null,
      title_vi: String(req.body.titleVi || '').trim().slice(0, 200) || null,
      title_en: String(req.body.titleEn || '').trim().slice(0, 200) || null,
      sort_order: ((maxSort && maxSort.max) || 0) + 1,
      is_active: true,
      type: 'hero'
    });
    res.redirect(back(device));
  } catch (err) {
    cleanupHeroFiles(req);
    next(err);
  }
}

async function findHero(id) {
  await ensureBannerSchema();
  return db('banners').where('id', id).where('type', 'hero').first();
}

// Replace the picture of one banner.
async function updateHeroImages(req, res, next) {
  try {
    const banner = await findHero(req.params.id);
    const file = heroFile(req);
    if (!banner || !file) {
      cleanupHeroFiles(req);
      return res.redirect('/admin/banner');
    }
    const device = cleanDevice(banner.device);
    let url;
    try {
      url = await processHeroFile(file, SIZE_KEY[device]);
    } catch (e) {
      cleanupHeroFiles(req);
      return renderWithError(req, res, IMAGE_ERROR_MESSAGE);
    }
    await db('banners').where('id', banner.id).update({ image_url: url, image_mobile_url: null });
    await removeIfUnused(banner.image_url);
    if (banner.image_mobile_url) await removeIfUnused(banner.image_mobile_url);
    res.redirect(back(device));
  } catch (err) {
    cleanupHeroFiles(req);
    next(err);
  }
}

async function toggleHeroBanner(req, res, next) {
  try {
    const banner = await findHero(req.params.id);
    if (banner) await db('banners').where('id', banner.id).update({ is_active: !banner.is_active });
    res.redirect(back(banner ? cleanDevice(banner.device) : 'desktop'));
  } catch (err) {
    next(err);
  }
}

async function updateHeroTitle(req, res, next) {
  try {
    const banner = await findHero(req.params.id);
    if (banner) {
      await db('banners').where('id', banner.id).update({
        title_vi: String(req.body.titleVi || '').trim().slice(0, 200) || null,
        title_en: String(req.body.titleEn || '').trim().slice(0, 200) || null
      });
    }
    res.redirect(back(banner ? cleanDevice(banner.device) : 'desktop'));
  } catch (err) {
    next(err);
  }
}

// Swap a banner with its neighbour in the same list (desktop or mobile).
function moveHeroBanner(direction) {
  return async function (req, res, next) {
    try {
      const banner = await findHero(req.params.id);
      if (!banner) return res.redirect('/admin/banner');
      const device = cleanDevice(banner.device);
      const list = await db('banners').where({ type: 'hero', device }).orderBy('sort_order').orderBy('id');
      const idx = list.findIndex((b) => String(b.id) === String(banner.id));
      const swapWith = direction === 'up' ? idx - 1 : idx + 1;
      if (idx >= 0 && swapWith >= 0 && swapWith < list.length) {
        const order = list.map((b) => b.id);
        const tmp = order[idx];
        order[idx] = order[swapWith];
        order[swapWith] = tmp;
        for (let i = 0; i < order.length; i += 1) {
          await db('banners').where('id', order[i]).update({ sort_order: i + 1 });
        }
      }
      res.redirect(back(device));
    } catch (err) {
      next(err);
    }
  };
}

async function deleteHeroBanner(req, res, next) {
  try {
    const banner = await findHero(req.params.id);
    if (banner) {
      await db('banners').where('id', banner.id).del();
      await removeIfUnused(banner.image_url);
      if (banner.image_mobile_url) await removeIfUnused(banner.image_mobile_url);
    }
    res.redirect(back(banner ? cleanDevice(banner.device) : 'desktop'));
  } catch (err) {
    next(err);
  }
}

async function uploadFeaturedBanner(req, res, next) {
  try {
    const existing = await db('banners').where('type', 'featured').first();

    let imageUrl = existing ? existing.image_url : null;
    if (req.file) {
      const destPath = path.join(storage.STORAGE_DIR, 'images', 'uploads', 'banners', req.file.filename);
      try {
        await cropToFixedSize(destPath, 'featured');
      } catch (imgErr) {
        removeUploadedFile('/images/uploads/banners/' + req.file.filename);
        return renderWithError(req, res, IMAGE_ERROR_MESSAGE);
      }
      imageUrl = '/images/uploads/banners/' + req.file.filename;
    }

    if (!imageUrl) return res.redirect('/admin/banner');

    if (existing) {
      if (req.file) removeUploadedFile(existing.image_url);
      await db('banners').where('id', existing.id).update({ image_url: imageUrl, link_url: req.body.linkUrl || null });
    } else {
      await db('banners').insert({
        image_url: imageUrl,
        link_url: req.body.linkUrl || null,
        sort_order: 1,
        is_active: true,
        type: 'featured'
      });
    }

    res.redirect('/admin/banner');
  } catch (err) {
    next(err);
  }
}

async function createArchiveBanner(req, res, next) {
  try {
    if (!req.file) return res.redirect('/admin/banner');

    const destPath = path.join(storage.STORAGE_DIR, 'images', 'uploads', 'banners', req.file.filename);
    try {
      await cropToFixedSize(destPath, 'thumb');
    } catch (imgErr) {
      removeUploadedFile('/images/uploads/banners/' + req.file.filename);
      return renderWithError(req, res, IMAGE_ERROR_MESSAGE);
    }

    const imageUrl = '/images/uploads/banners/' + req.file.filename;
    const maxSort = await db('banners').where('type', 'archive').max('sort_order as max').first();

    await db('banners').insert({
      image_url: imageUrl,
      title_vi: req.body.titleVi || null,
      title_en: req.body.titleEn || null,
      sort_order: (maxSort.max || 0) + 1,
      is_active: true,
      type: 'archive'
    });

    res.redirect('/admin/banner');
  } catch (err) {
    next(err);
  }
}

async function deleteArchiveBanner(req, res, next) {
  try {
    const banner = await db('banners').where('id', req.params.id).where('type', 'archive').first();
    if (banner) {
      await db('banners').where('id', banner.id).del();
      removeUploadedFile(banner.image_url);
    }
    res.redirect('/admin/banner');
  } catch (err) {
    next(err);
  }
}

module.exports = {
  updateHeroTitle,
  listBanners,
  createHeroBanner,
  updateHeroImages,
  toggleHeroBanner,
  moveHeroBanner,
  deleteHeroBanner,
  uploadFeaturedBanner,
  createArchiveBanner,
  deleteArchiveBanner
};
