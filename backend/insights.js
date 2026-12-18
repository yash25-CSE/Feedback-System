import { Router } from 'express';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { Feedback, QUALITY, DEPARTMENTS } from './models.js';

const Recommendation = mongoose.model('Recommendation', new mongoose.Schema({
  key: { type: String, unique: true }, status: { type: String, default: 'Pending' },
  team: String, notes: String, reviewDate: Date
}, { timestamps: true }));
export const Activity = mongoose.model('AdminActivity', new mongoose.Schema({ adminId: String, action: String }, { timestamps: true }));

const MIN = 5; // fewer matching responses than this never produces a finding
const DAY = 864e5;
const avg = a => a.length ? a.reduce((s, x) => s + x.overallRating, 0) / a.length : 0;

function findings(rows) {
  const now = Date.now(), out = [];
  const month = rows.filter(r => r.createdAt >= now - 30 * DAY);
  const current = rows.filter(r => r.createdAt >= now - 7 * DAY);
  const previous = rows.filter(r => r.createdAt < now - 7 * DAY && r.createdAt >= now - 14 * DAY);
  const add = (key, issue, evidence, count, action, priority, team) => out.push({ key, issue, evidence, count, action, priority, defaultTeam: team });

  if (current.length >= MIN && previous.length >= MIN) {
    const drop = (label, a, b) => `${label} went from ${b.toFixed(1)} to ${a.toFixed(1)} (last 7 days vs the 7 before; ${current.length} and ${previous.length} responses).`;
    if (avg(previous) - avg(current) >= 0.3) add('rating-decline', 'Overall satisfaction is declining', drop('Average rating', avg(current), avg(previous)), current.length,
      'Arrange a review meeting with canteen management to identify the reasons.', 'High', 'Canteen Management');
    const score = a => a.reduce((s, x) => s + 4 - QUALITY.indexOf(x.foodQuality), 0) / a.length;
    if (score(previous) - score(current) >= 0.3) add('quality-decline', 'Food quality ratings are declining', drop('Food quality score out of 4', score(current), score(previous)), current.length,
      'Review preparation and ingredient quality. Arrange a kitchen quality inspection.', 'High', 'Kitchen Team');
  }
  const rules = {
    'Hygiene': ['Schedule a hygiene inspection and review sanitation procedures.', 'High', 'Housekeeping'],
    'Cleanliness': ['Review the cleaning schedule for the dining area.', 'Medium', 'Housekeeping'],
    'Food Taste': ['Identify disliked menu items and discuss recipe changes.', 'Medium', 'Kitchen Team'],
    'Food Temperature': ['Review food storage and serving procedures.', 'High', 'Kitchen Team'],
    'Food Quality': ['Check ingredients and preparation for the affected meals.', 'High', 'Kitchen Team'],
    'Staff Behaviour': ['Discuss service expectations with canteen staff.', 'Medium', 'Canteen Management'],
    'Food Quantity': ['Review portion sizes and stock planning.', 'Low', 'Kitchen Team'],
    'Menu Variety': ['Ask employees for menu ideas and review the rotation.', 'Low', 'Canteen Management']
  };
  for (const [category, [action, priority, team]] of Object.entries(rules)) {
    const n = month.filter(r => r.complaintCategory === category && r.complaintStatus !== 'Resolved').length;
    if (n >= MIN) add(`complaint-${category}`, `Repeated ${category.toLowerCase()} complaints`, `${n} unresolved complaints in the last 30 days.`, n, action, priority, team);
  }
  const overall = avg(month);
  for (const meal of new Set(month.map(r => r.mealType))) {
    const set = month.filter(r => r.mealType === meal);
    if (set.length >= MIN && overall - avg(set) >= 0.5) add(`meal-${meal}`, `${meal} is rated below other meals`,
      `${meal} averages ${avg(set).toFixed(1)} against ${overall.toFixed(1)} overall (30 days).`, set.length, 'Review preparation, serving time and quality of this meal.', 'Medium', 'Kitchen Team');
  }
  if (month.length >= MIN && overall >= 4) add('positive', 'Feedback is largely positive', `Average rating ${overall.toFixed(1)} over 30 days.`, month.length,
    'Maintain current practices and note which meals are appreciated most.', 'Low', 'Canteen Management');
  return out;
}

export default function insights(router, filters, wrap) {
  router.get('/recommendations', wrap(async (req, res) => {
    const rows = await Feedback.find({ createdAt: { $gte: new Date(Date.now() - 30 * DAY) } }).lean();
    const items = await Promise.all(findings(rows).map(async f => {
      const days = { High: 3, Medium: 7, Low: 14 }[f.priority];
      const saved = await Recommendation.findOneAndUpdate({ key: f.key },
        { $setOnInsert: { team: f.defaultTeam, reviewDate: new Date(Date.now() + days * DAY) } }, { upsert: true, new: true }).lean();
      return { ...f, status: saved.status, team: saved.team, notes: saved.notes || '', reviewDate: saved.reviewDate };
    }));
    res.json(items);
  }));

  router.patch('/recommendations/:key/status', wrap(async (req, res) => {
    const { status, team, notes } = req.body, set = {};
    if (['Pending','In Progress','Completed'].includes(status)) set.status = status;
    if (['Kitchen Team','Housekeeping','Canteen Management','Administration'].includes(team)) set.team = team;
    if (typeof notes === 'string') set.notes = notes.slice(0, 1000);
    await Recommendation.updateOne({ key: req.params.key }, set);
    await Activity.create({ adminId: req.admin.id, action: `Updated recommendation ${req.params.key}: ${Object.keys(set).join(', ')}` });
    res.json({ success: true });
  }));

  router.get('/reports/excel', wrap(async (req, res) => {
    const rows = await Feedback.find(filters(req.query)).sort({ createdAt: -1 }).lean();
    const book = new ExcelJS.Workbook();
    const sheet = (name, headers, data) => {
      const s = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
      s.columns = headers.map(h => ({ header: h, width: h === 'Suggestions' ? 60 : 22 }));
      s.addRows(data);
      s.getRow(1).font = { bold: true };
      s.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
    };
    const ist = (d, type) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', [`${type}Style`]: 'medium' });
    const count = (a, q) => a.filter(r => r.foodQuality === q).length;
    sheet('All Feedback', ['Punching Number','Employee Name','Department','Rating','Food Quality','Meal','Suggestions','Complaint Category','Date (IST)','Time (IST)'],
      rows.map(r => [r.anonymous ? 'Anonymous' : r.punchingNumber, r.anonymous ? 'Anonymous' : r.employeeName, r.department, r.overallRating, r.foodQuality, r.mealType, r.suggestions, r.complaintCategory, ist(r.createdAt, 'date'), ist(r.createdAt, 'time')]));
    const since = (a, b) => rows.filter(r => r.createdAt >= Date.now() - a * DAY && r.createdAt < Date.now() - b * DAY);
    sheet('Rating Summary', ['Measure','Value'], [
      ['Total feedback', rows.length], ['Average rating', Number(avg(rows).toFixed(2))],
      ...[1,2,3,4,5].map(n => [`${n} star responses`, rows.filter(r => r.overallRating === n).length]),
      ['Responses, last 7 days', since(7, 0).length], ['Responses, previous 7 days', since(14, 7).length]]);
    sheet('Food Quality Analysis', ['Quality','Count','Percent'], QUALITY.map(q => [q, count(rows, q), rows.length ? Math.round(count(rows, q) * 1000 / rows.length) / 10 : 0]));
    sheet('Department Analysis', ['Department','Total','Average Rating', ...QUALITY], DEPARTMENTS.map(d => {
      const a = rows.filter(r => r.department === d);
      return [d, a.length, a.length ? Number(avg(a).toFixed(2)) : '', ...QUALITY.map(q => count(a, q))];
    }));
    sheet('Complaint Analysis', ['Category','Status','Date (IST)'], rows.filter(r => r.complaintCategory).map(r => [r.complaintCategory, r.complaintStatus, ist(r.createdAt, 'date')]));
    await Activity.create({ adminId: req.admin.id, action: 'Exported Excel report' });
    res.attachment('canteen-feedback.xlsx');
    await book.xlsx.write(res);
    res.end();
  }));
}
