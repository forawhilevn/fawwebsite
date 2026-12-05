const db = require('../db');

// Adds the banner columns on first use, so no manual migration is needed:
// - image_mobile_url (old: one banner = desktop + mobile image)
// - device: 'desktop' | 'mobile' (now: desktop and mobile banners are two separate lists)
// Old hero banners (device empty) are split once into a desktop banner and a mobile banner,
// so the homepage looks exactly the same right after the update.
let ready = null;

async function splitOldHeroBanners() {
  const old = await db('banners').where('type', 'hero').whereNull('device').orderBy('sort_order').orderBy('id');
  for (const b of old) {
    const mobileImg = b.image_mobile_url || b.image_url;
    await db('banners').where('id', b.id).update({ device: 'desktop', image_mobile_url: null });
    await db('banners').insert({
      type: 'hero',
      device: 'mobile',
      image_url: mobileImg,
      image_mobile_url: null,
      link_url: b.link_url || null,
      title_vi: b.title_vi || null,
      title_en: b.title_en || null,
      sort_order: b.sort_order,
      is_active: b.is_active
    });
  }
}

function ensureBannerSchema() {
  if (!ready) {
    ready = (async () => {
      if (!(await db.schema.hasColumn('banners', 'image_mobile_url'))) {
        await db.schema.alterTable('banners', (t) => { t.string('image_mobile_url', 500).nullable(); });
      }
      if (!(await db.schema.hasColumn('banners', 'device'))) {
        await db.schema.alterTable('banners', (t) => { t.string('device', 10).nullable(); });
      }
      await splitOldHeroBanners();
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

module.exports = { ensureBannerSchema };
