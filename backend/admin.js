import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import ExcelJS from 'exceljs';
import path from 'path';
import { Feedback, Employee, DEPARTMENTS, QUALITY, MEALS } from './models.js';
import insights, { Activity } from './insights.js';

const router = Router();
export default router;
const STATUS = ['Pending','Under Review','Resolved'];
const CATEGORIES = ['Food Quality','Food Taste','Food Temperature','Hygiene','Cleanliness','Staff Behaviour','Food Quantity','Menu Variety','Other'];

router.use((req, res, next) => {
  try { req.admin = jwt.verify(req.cookies.token, process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ message: 'Sign in again.' }); }
});
const wrap = fn => (req, res, next) => fn(req, res).catch(next);

insights(router, filters, wrap);

// Only whitelisted values reach MongoDB
function filters(q) {
  const f = {};
  if (DEPARTMENTS.includes(q.department)) f.department = q.department;
  if (QUALITY.includes(q.foodQuality)) f.foodQuality = q.foodQuality;
  if (MEALS.includes(q.mealType)) f.mealType = q.mealType;
  if (['1','2','3','4','5'].includes(q.rating)) f.overallRating = Number(q.rating);
  const day = (v, time) => /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T${time}+05:30`) : null;
  const from = day(q.from, '00:00:00.000'), to = day(q.to, '23:59:59.999');
  if (from || to) f.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  if (typeof q.search === 'string' && q.search.trim()) {
    const re = new RegExp(q.search.trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    f.$or = [{ employeeName: re }, { punchingNumber: re }];
  }
  return f;
}

router.get('/summary', wrap(async (req, res) => {
  const match = filters(req.query);
  const group = id => Feedback.aggregate([{ $match: match }, { $group: { _id: id, count: { $sum: 1 }, rating: { $avg: '$overallRating' } } }, { $sort: { _id: 1 } }]);
  const week = 7 * 864e5, now = Date.now();
  const [all, quality, departments, daily, thisWeek, lastWeek] = await Promise.all([
    group(null), group('$foodQuality'), group('$department'),
    group({ $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }),
    Feedback.countDocuments({ createdAt: { $gte: new Date(now - week) } }),
    Feedback.countDocuments({ createdAt: { $gte: new Date(now - 2 * week), $lt: new Date(now - week) } })
  ]);
  res.json({ total: all[0]?.count || 0, rating: all[0]?.rating || 0, quality, departments, daily, thisWeek, lastWeek });
}));

router.get('/feedback', wrap(async (req, res) => {
  const f = filters(req.query), page = Math.max(parseInt(req.query.page) || 1, 1);
  const [items, total] = await Promise.all([
    Feedback.find(f).select('-idempotencyKey').sort({ createdAt: req.query.sort === 'oldest' ? 1 : -1 }).skip((page - 1) * 10).limit(10).lean(),
    Feedback.countDocuments(f)
  ]);
  res.json({ items, total, pages: Math.max(Math.ceil(total / 10), 1) });
}));

router.patch('/feedback/:id', wrap(async (req, res) => {
  const { status, category } = req.body, set = {}, log = [];
  if (STATUS.includes(status)) { set.complaintStatus = status; log.push(`Status: ${status}`); }
  if (CATEGORIES.includes(category)) { set.complaintCategory = category; log.push(`Category: ${category}`); }
  if (!log.length || !/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ message: 'Nothing valid to update.' });
  await Feedback.updateOne({ _id: req.params.id }, { $set: set, $push: { adminNotes: { text: `${log.join(', ')} (admin ${req.admin.id})`, at: new Date() } } });
  res.json({ success: true });
}));

router.get('/photo/:name', (req, res) => {
  if (!/^[a-f\d-]{36}\.webp$/i.test(req.params.name)) return res.sendStatus(404);
  res.sendFile(path.resolve('uploads', req.params.name), err => err && !res.headersSent && res.sendStatus(404));
});

// Excel sheet with Punching Number (column A) and Name (column B)
const sheetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const ID = /^AF\d{6}$/;

router.post('/employees/upload',
  (req, res, next) => sheetUpload.single('file')(req, res, err => err ? res.status(400).json({ message: 'Upload one Excel (.xlsx) file under 2 MB.' }) : next()),
  wrap(async (req, res) => {
    if (!req.file || !/\.xlsx$/i.test(req.file.originalname)) return res.status(400).json({ message: 'Upload an Excel (.xlsx) file.' });
    const book = new ExcelJS.Workbook();
    try { await book.xlsx.load(req.file.buffer); } catch { return res.status(400).json({ message: 'That file could not be read as an Excel sheet.' }); }
    const sheet = book.worksheets[0];
    if (!sheet || sheet.rowCount > 20000) return res.status(400).json({ message: 'The sheet is empty or has too many rows.' });

    const rows = new Map(), skipped = [];
    sheet.eachRow((row, n) => {
      const id = String(row.getCell(1).text).trim().toUpperCase(), name = String(row.getCell(2).text).trim().replace(/\s+/g, ' ');
      if (n === 1 && !ID.test(id)) return; // header row
      ID.test(id) && name ? rows.set(id, name) : skipped.push(n);
    });
    if (!rows.size) return res.status(400).json({ message: 'No valid rows found. Column A needs punching numbers like AF350032 and column B the names.' });

    const old = new Map((await Employee.find({ punchingNumber: { $in: [...rows.keys()] } }).lean()).map(e => [e.punchingNumber, e.name]));
    const changes = [...rows].filter(([id, name]) => old.get(id) !== name);
    if (changes.length) await Employee.bulkWrite(changes.map(([id, name]) => ({ updateOne: { filter: { punchingNumber: id }, update: { $set: { name } }, upsert: true } })));
    const added = changes.filter(([id]) => !old.has(id)).length;
    const result = { added, updated: changes.length - added, unchanged: rows.size - changes.length, skipped: skipped.length, skippedRows: skipped.slice(0, 10), total: await Employee.countDocuments() };
    await Activity.create({ adminId: req.admin.id, action: `Uploaded employee sheet: ${added} added, ${changes.length - added} updated` });
    res.json(result);
  }));
