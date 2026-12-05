// Related products are chosen by the admin per product (not random / newest).
const db = require('../db');

const MAX_RELATED = 8;

let ready = null;
function ensureRelatedSchema() {
  if (!ready) {
    ready = db.schema.hasTable('product_related').then((has) => {
      if (has) return null;
      return db.schema.createTable('product_related', (t) => {
        t.integer('product_id').unsigned().notNullable();
        t.integer('related_id').unsigned().notNullable();
        t.integer('sort_order').notNullable().defaultTo(0);
        t.primary(['product_id', 'related_id']);
      });
    }).catch((err) => { ready = null; throw err; });
  }
  return ready;
}

async function getRelatedIds(productId) {
  await ensureRelatedSchema();
  const rows = await db('product_related').where({ product_id: productId }).orderBy('sort_order');
  return rows.map((r) => r.related_id);
}

// active products only, in the order the admin set
async function getRelatedProducts(productId) {
  const ids = await getRelatedIds(productId);
  if (!ids.length) return [];
  const rows = await db('products').whereIn('id', ids).where({ is_active: true });
  const byId = new Map(rows.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

async function setRelated(productId, rawIds) {
  await ensureRelatedSchema();
  const seen = new Set();
  const ids = [];
  (Array.isArray(rawIds) ? rawIds : []).forEach((x) => {
    const n = Number(x);
    if (Number.isInteger(n) && n > 0 && n !== Number(productId) && !seen.has(n)) { seen.add(n); ids.push(n); }
  });
  const valid = ids.length ? (await db('products').whereIn('id', ids).select('id')).map((r) => r.id) : [];
  const keep = ids.filter((id) => valid.includes(id)).slice(0, MAX_RELATED);
  await db.transaction(async (trx) => {
    await trx('product_related').where({ product_id: productId }).del();
    for (let i = 0; i < keep.length; i++) {
      await trx('product_related').insert({ product_id: productId, related_id: keep[i], sort_order: i + 1 });
    }
  });
  return keep.length;
}

async function removeAllFor(productId) {
  await ensureRelatedSchema();
  await db('product_related').where({ product_id: productId }).orWhere({ related_id: productId }).del();
}

module.exports = { MAX_RELATED, ensureRelatedSchema, getRelatedIds, getRelatedProducts, setRelated, removeAllFor };
