// Complaint "issue" and "what do you want us to do" lists: editable by the admin.
const db = require('../db');

const DEFAULTS = {
  reason: [
    ['Đã thanh toán nhưng FAW chưa xác nhận', 'I paid but FAW has not confirmed'],
    ['Chưa nhận được hàng', 'Not received'],
    ['Giao hàng chậm', 'Late delivery'],
    ['Hàng lỗi / hư hỏng', 'Defective / damaged'],
    ['Giao sai sản phẩm', 'Wrong item'],
    ['Đổi size / không vừa', 'Size exchange / does not fit'],
    ['Vấn đề thanh toán', 'Payment issue'],
    ['Khác', 'Other']
  ],
  resolution: [
    ['Xác nhận thanh toán cho đơn', 'Confirm my payment'],
    ['Giao lại / gửi bù hàng', 'Resend / send a replacement'],
    ['Đổi hàng', 'Exchange'],
    ['Chỉ cần được tư vấn', 'I just need advice']
  ]
};
const KINDS = ['reason', 'resolution'];

let ready = null;
function ensureOptionsSchema() {
  if (!ready) {
    ready = db.schema.hasTable('complaint_options').then(async (has) => {
      if (!has) {
        await db.schema.createTable('complaint_options', (t) => {
          t.increments('id');
          t.string('kind', 20).notNullable();
          t.string('label_vi', 160).notNullable();
          t.string('label_en', 160).nullable();
          t.integer('sort_order').notNullable().defaultTo(0);
          t.boolean('is_active').notNullable().defaultTo(true);
        });
      }
      const any = await db('complaint_options').first();
      if (!any) {
        for (const kind of KINDS) {
          for (let i = 0; i < DEFAULTS[kind].length; i++) {
            await db('complaint_options').insert({ kind, label_vi: DEFAULTS[kind][i][0], label_en: DEFAULTS[kind][i][1], sort_order: i + 1, is_active: true });
          }
        }
      }
    }).catch((err) => { ready = null; throw err; });
  }
  return ready;
}

async function list(kind, opts) {
  await ensureOptionsSchema();
  const q = db('complaint_options').where({ kind }).orderBy('sort_order').orderBy('id');
  if (!(opts && opts.all)) q.where({ is_active: true });
  return q;
}

function labelOf(row, locale) {
  if (!row) return '';
  return locale === 'en' ? (row.label_en || row.label_vi) : (row.label_vi || row.label_en);
}

async function findActive(kind, id) {
  await ensureOptionsSchema();
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return db('complaint_options').where({ kind, id: n, is_active: true }).first();
}

// body: { opt: { <id>: { vi, en, sort, active, del } }, nw: { 0: { vi, en }, ... } }
async function saveKind(kind, body) {
  if (!KINDS.includes(kind)) return;
  await ensureOptionsSchema();
  const flag = (v) => [].concat(v || []).map(String).indexOf('1') !== -1;
  const opt = (body && body.opt) || {};
  for (const idStr of Object.keys(opt)) {
    const id = Number(idStr);
    if (!Number.isInteger(id)) continue;
    const o = opt[idStr] || {};
    if (flag(o.del)) { await db('complaint_options').where({ id, kind }).del(); continue; }
    const vi = String(o.vi || '').trim().slice(0, 160);
    const patch = { label_en: String(o.en || '').trim().slice(0, 160) || null, sort_order: parseInt(o.sort, 10) || 0, is_active: flag(o.active) };
    if (vi) patch.label_vi = vi;
    await db('complaint_options').where({ id, kind }).update(patch);
  }
  const nw = (body && body.nw) || {};
  const maxRow = await db('complaint_options').where({ kind }).max({ m: 'sort_order' }).first();
  let next = (Number(maxRow && maxRow.m) || 0) + 1;
  for (const k of Object.keys(nw)) {
    const o = nw[k] || {};
    const vi = String(o.vi || '').trim().slice(0, 160);
    if (!vi) continue;
    await db('complaint_options').insert({ kind, label_vi: vi, label_en: String(o.en || '').trim().slice(0, 160) || null, sort_order: next++, is_active: true });
  }
}

module.exports = { KINDS, ensureOptionsSchema, list, labelOf, findActive, saveKind };
