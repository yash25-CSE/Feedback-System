import { Router } from 'express';
import jwt from 'jsonwebtoken';
import path from 'path';
import { Feedback, DEPARTMENTS, QUALITY, MEALS } from './models.js';
import insights from './insights.js';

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
