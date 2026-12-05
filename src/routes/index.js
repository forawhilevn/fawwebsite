const express = require('express');
const router = express.Router();

const homeController = require('../controllers/homeController');
const shopController = require('../controllers/shopController');
const productController = require('../controllers/productController');
const cartController = require('../controllers/cartController');
const checkoutController = require('../controllers/checkoutController');
const pagesController = require('../controllers/pagesController');
const pageController = require('../controllers/pageController');
const storesController = require('../controllers/storesController');
const trackController = require('../controllers/trackController');

router.get('/', homeController.showHome);

router.get('/shop', shopController.showShop);
router.get('/shop/:categorySlug', shopController.showShop);
router.get('/product/:slug', productController.showProduct);

router.get('/lookbook', pagesController.showArchive);
router.get('/archive', (req, res) => res.redirect(301, req.baseUrl + '/lookbook'));
router.get('/lifestyle', pagesController.showLifestyle);
router.get('/stockist', storesController.showStores);
router.get('/stores', (req, res) => res.redirect(301, req.baseUrl + '/stockist'));
router.get('/p/:slug', pageController.showCustom);
router.get('/about', pagesController.showAbout);
router.get('/policy', pagesController.showPolicy);
// old links keep working: they open the combined policy page on the right tab
router.get('/shipping-policy', (req, res) => res.redirect(301, req.baseUrl + '/policy?tab=shipping'));
router.get('/return-policy', (req, res) => res.redirect(301, req.baseUrl + '/policy?tab=return'));
router.get('/contact', pagesController.showContact);

router.get('/cart', cartController.showCart);
router.get('/cart/mini', cartController.showMiniCart);
router.post('/cart/add', cartController.addToCart);
router.post('/cart/update', cartController.updateCart);
router.post('/cart/remove', cartController.removeFromCart);

router.get('/checkout', checkoutController.showCheckout);
router.get('/checkout/quote', checkoutController.quote);
router.post('/checkout', checkoutController.checkoutValidators, checkoutController.submitOrder);
router.get('/order/:code', checkoutController.showConfirmation);

router.get('/track', trackController.showTrack);
router.get('/support', trackController.showComplaint);
router.post('/support', trackController.uploadProof, trackController.submitComplaint);
// old addresses of the support form keep working
const toSupport = (req, res) => res.redirect(301, req.baseUrl + '/support' + (req.query.code ? '?code=' + encodeURIComponent(String(req.query.code)) : ''));
router.get('/complaint', toSupport);
router.post('/complaint', trackController.uploadProof, trackController.submitComplaint);
router.get('/track/complaint', toSupport);
router.post('/track/complaint', trackController.uploadProof, trackController.submitComplaint);

module.exports = router;
