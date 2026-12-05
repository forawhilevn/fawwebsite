const db = require('../db');
const { localizeProduct, localizeBanner } = require('../utils/i18n');
const lifestyle = require('../services/lifestyle');
const stock = require('../services/productStock');
const { ensureBannerSchema } = require('../services/bannerSchema');

async function showHome(req, res, next) {
  try {
    const locale = res.locals.locale;

    await ensureBannerSchema();
    const heroBanners = (await db('banners')
      .where({ type: 'hero', is_active: true })
      .orderBy('sort_order')
      .orderBy('id')).map((b) => localizeBanner(b, locale));

    await stock.ensureProductStockSchema();
    const newArrivals = await stock.orderProducts(db('products').where({ is_active: true }), 'home');

    const lifestyleSets = await lifestyle.listPublic(locale);

    res.render('home', {
      title: 'FOR A WHILE — FROM ANOTHER WORLD',
      bodyClass: 'page-home',
      // desktop and mobile banners are separate lists (max 5 each); if one list is empty the other is used everywhere
      heroDesktop: heroBanners.filter((b) => b.device !== 'mobile').slice(0, 5),
      heroMobile: heroBanners.filter((b) => b.device === 'mobile').slice(0, 5),
      newArrivals: await stock.attachStatus(newArrivals.map((p) => localizeProduct(p, locale))),
      lifestyleSets,
      homeLimit: 9
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { showHome };
