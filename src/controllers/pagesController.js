const lookbookLibrary = require('../services/lookbookLibrary');
const pageController = require('./pageController');
const lifestyle = require('../services/lifestyle');
const pagesService = require('../services/pages');

async function showArchive(req, res, next) {
  try {
    const locale = res.locals.locale;
    const rows = await lookbookLibrary.listPublic();
    const items = rows.map((row) => ({
      url: row.image_url,
      caption: (locale === 'en' ? row.caption_en || row.caption_vi : row.caption_vi || row.caption_en) || '',
      href: row.product ? (locale === 'en' ? '/en/product/' : '/product/') + row.product.slug : ''
    }));

    res.render('archive', {
      title: `Lookbook — FOR A WHILE`,
      bodyClass: 'page-archive',
      items
    });
  } catch (err) {
    next(err);
  }
}

async function showLifestyle(req, res, next) {
  try {
    const sets = await lifestyle.listPublic(res.locals.locale);
    res.render('lifestyle', {
      title: (res.locals.lifeTitle || 'Lifestyle') + ' — FOR A WHILE',
      bodyClass: 'page-lifestyle',
      sets
    });
  } catch (err) {
    next(err);
  }
}

function showAbout(req, res, next) {
  pageController.managed('about', req, res, next, () => {
    res.render('about', {
      title: `About — FOR A WHILE`,
      bodyClass: 'page-about'
    });
  });
}

function showShippingPolicy(req, res, next) {
  pageController.managed('shipping-policy', req, res, next, () => {
    res.render('shipping-policy', {
      title: `${res.locals.t('nav.shippingPolicy')} — FOR A WHILE`,
      bodyClass: 'page-policy'
    });
  });
}

function showReturnPolicy(req, res, next) {
  pageController.managed('return-policy', req, res, next, () => {
    res.render('return-policy', {
      title: `${res.locals.t('nav.returnPolicy')} — FOR A WHILE`,
      bodyClass: 'page-policy'
    });
  });
}

// One page with both policies (return + shipping) and a switch between them.
async function policyPart(slug, en) {
  const meta = pagesService.SYSTEM[slug];
  try {
    const row = await pagesService.getPage(slug);
    if (row && row.is_active) {
      const html = en ? (row.content_en || row.content_vi) : (row.content_vi || row.content_en);
      if (html) return { html, image: row.image_url === 'none' ? '' : (row.image_url || meta.mascot) };
    }
  } catch (err) { /* fall back to the built-in text */ }
  const d = pagesService.defaultContent(slug);
  return { html: en ? d.en : d.vi, image: meta.mascot };
}

async function showPolicy(req, res, next) {
  try {
    const en = res.locals.locale === 'en';
    const [ret, ship] = await Promise.all([policyPart('return-policy', en), policyPart('shipping-policy', en)]);
    res.render('policy', {
      title: `${res.locals.t('nav.policy')} — FOR A WHILE`,
      bodyClass: 'page-policy',
      activeTab: req.query.tab === 'shipping' ? 'shipping' : 'return',
      parts: {
        return: { label: res.locals.t('nav.returnPolicy'), html: ret.html, image: ret.image },
        shipping: { label: res.locals.t('nav.shippingPolicy'), html: ship.html, image: ship.image }
      }
    });
  } catch (err) {
    next(err);
  }
}

function showContact(req, res) {
  res.render('contact', {
    title: `Contact — FOR A WHILE`,
    bodyClass: 'page-contact'
  });
}

module.exports = {
  showArchive,
  showLifestyle,
  showAbout,
  showShippingPolicy,
  showReturnPolicy,
  showPolicy,
  showContact
};
