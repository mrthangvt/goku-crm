// V5.13 · Project Manager – quy tắc dùng chung máy chủ + trình duyệt (public/assets/js/v513/pmx-calc.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '../public/assets/js/v513/pmx-calc.js'), 'utf8');
const C = (() => { const module = { exports: {} }; new Function('module', 'exports', src)(module, module.exports); return module.exports; })();
const MS = [{ id: 'a', name: 'Cam', percent: 20, sort: 0 }, { id: 'b', name: 'D0', percent: 30, sort: 1 }, { id: 'c', name: 'D1', percent: 50, sort: 2 }, { id: 'f', name: 'Final', percent: 100, sort: 3, isFinal: true }];
const byId = Object.fromEntries(MS.map(m => [m.id, m]));

test('V5.13 lịch VN: 22:00 chốt ngày, ngày làm việc T2–T6, ghi bù giữ giờ trong ngày', () => {
  assert.equal(C.dayOf('2026-11-10T17:30:00Z'), '2026-11-11'); // 00:30 giờ VN
  assert.equal(C.cutoffOf('2026-11-11'), '2026-11-11T15:00:00.000Z');
  assert.equal(C.lastDueSnapshotDay('2026-11-11T14:59:00Z'), '2026-11-10');
  assert.equal(C.lastDueSnapshotDay('2026-11-11T15:00:00Z'), '2026-11-11');
  assert.equal(C.workingDaysBetween('2026-11-13', '2026-11-16'), 1); // T6 → T2
  assert.equal(C.isWorkingDay('2026-11-14'), false);
  const now = '2026-11-11T03:20:00Z';
  assert.equal(C.nodeCreatedAt('2026-11-09', now), '2026-11-09T03:20:00.000Z');
  assert.equal(C.nodeCreatedAt('2026-11-11', now), new Date(now).toISOString());
  assert.equal(C.nodeCreatedAt('2027-01-01', now), new Date(now).toISOString(), 'ngày tương lai → bây giờ');
});

test('V5.13 milestone mẫu: % tăng dần, cuối = 100, tên không trùng', () => {
  assert.deepEqual(C.validateTemplate(C.DEFAULT_TEMPLATE), []);
  assert.ok(C.validateTemplate([{ name: 'A', percent: 50 }, { name: 'B', percent: 40 }, { name: 'C', percent: 100 }]).some(x => /lớn hơn/.test(x)));
  assert.ok(C.validateTemplate([{ name: 'A', percent: 50 }]).some(x => /100%/.test(x)));
  assert.ok(C.validateTemplate([{ name: 'A', percent: 50 }, { name: 'a', percent: 100 }]).some(x => /trùng/.test(x)));
  assert.ok(C.validateTemplate([]).length);
});

test('V5.13 rollup: hạng mục = milestone cao nhất, Final = hoàn thành; module/dự án = trung bình, bỏ module Input', () => {
  const nodes = [{ milestoneId: 'c', createdAt: '2026-11-03T02:00:00Z' }, { milestoneId: 'a', createdAt: '2026-11-01T02:00:00Z' }, { milestoneId: 'b', createdAt: '2026-11-05T02:00:00Z' }];
  const r = C.rollupDeliverable(nodes, byId);
  assert.equal(r.percent, 50); assert.equal(r.status, 'in_progress'); assert.equal(r.currentMilestoneId, 'c'); assert.equal(r.startAt, '2026-11-01T02:00:00.000Z');
  const f = C.rollupDeliverable(nodes.concat({ milestoneId: 'f', createdAt: '2026-11-08T02:00:00Z' }), byId);
  assert.equal(f.status, 'complete'); assert.equal(f.percent, 100); assert.equal(f.endAt, '2026-11-08T02:00:00.000Z');
  assert.equal(C.rollupDeliverable([], byId).status, 'not_started');
  const R = C.buildRollups({ milestones: MS, modules: [{ id: 'in', isProjectInput: true }, { id: 'm1' }, { id: 'm2' }], deliverables: [{ id: 'd1', moduleId: 'm1' }, { id: 'd2', moduleId: 'm1' }, { id: 'd3', moduleId: 'm2' }],
    progressNodes: [{ deliverableId: 'd1', milestoneId: 'f', createdAt: '2026-11-02T00:00:00Z' }, { deliverableId: 'd3', milestoneId: 'a', createdAt: '2026-11-02T00:00:00Z' }] });
  assert.equal(R.modules.m1.percent, 50); assert.equal(R.modules.m2.percent, 20); assert.equal(R.project.percent, 35); assert.equal(R.modules.in, undefined);
  assert.equal(R.project.endAt, null, 'chưa xong hết thì chưa có ngày kết thúc');
});

test('V5.13 deadline cuộn lên + cờ trễ / nguy cơ / xong trễ', () => {
  const D = C.rollupDeadlines([{ id: 'm1' }, { id: 'm2' }, { id: 'in', isProjectInput: true }], [{ moduleId: 'm1', deadline: '2026-11-20' }, { moduleId: 'm1', deadline: '2026-11-25' }, { moduleId: 'm2', deadline: null }]);
  assert.equal(D.modules.m1, '2026-11-25'); assert.equal(D.modules.m2, null); assert.equal(D.project, '2026-11-25');
  assert.deepEqual(C.computeSlip({ deadline: '2026-11-13', status: 'in_progress', percent: 50 }, '2026-11-17'), { flag: 'late', daysLate: 2 });
  assert.equal(C.computeSlip({ deadline: '2026-11-13', status: 'in_progress', percent: 50 }, '2026-11-11').flag, 'at_risk');
  assert.equal(C.computeSlip({ deadline: '2026-11-13', status: 'in_progress', percent: 70 }, '2026-11-11').flag, null);
  assert.equal(C.computeSlip({ deadline: '2026-11-13', status: 'complete', percent: 100, endAt: '2026-11-16T03:00:00Z' }, '2026-11-20').flag, 'done_late');
  assert.equal(C.computeSlip({ deadline: null, status: 'in_progress', percent: 0 }, '2026-11-20').flag, null);
});

test('V5.13 timeline: zoom, đoạn milestone, gom node theo ngày, dải kế hoạch / quá hạn', () => {
  assert.equal(C.lod(8), 'month'); assert.equal(C.lod(22), 'week'); assert.equal(C.lod(44), 'day'); assert.equal(C.lod(110), 'detail');
  assert.equal(C.clampPx(1000), C.MAX_PX); assert.equal(C.stepPx(22, 1), 44); assert.equal(C.stepPx(44, -1), 22);
  const d = C.dayIdxOfKey('2026-11-01');
  assert.equal(C.keyOfIdx(d), '2026-11-01');
  const segs = C.segments([{ kind: 'progress', milestoneId: 'a', createdAt: '2026-11-01T02:00:00Z' }, { kind: 'progress', milestoneId: 'c', createdAt: '2026-11-04T02:00:00Z' }, { kind: 'progress', milestoneId: 'b', createdAt: '2026-11-05T02:00:00Z' }, { kind: 'feedback', createdAt: '2026-11-02T02:00:00Z' }], MS, d + 9);
  assert.deepEqual(segs.map(s => [s.milestoneId, s.startDay - d, s.endDay - d]), [['a', 0, 3], ['c', 3, 10]], 'milestone thấp hơn sau đó không mở đoạn mới');
  const g = C.groupByDay([{ id: 1, createdAt: '2026-11-01T02:00:00Z' }, { id: 2, createdAt: '2026-11-01T09:00:00Z' }, { id: 3, createdAt: '2026-11-03T02:00:00Z' }]);
  assert.equal(g.length, 2); assert.equal(g[0].items[0].id, 2, 'mới nhất lên đầu');
  assert.deepEqual(C.periodBands(d, null, d + 5, d + 8, false), { planned: { from: d, to: d + 5 }, overdue: { from: d + 6, to: d + 8 } });
  assert.equal(C.periodBands(d, null, d + 5, d + 8, true).overdue, null);
  const rg = C.timelineRange(d, d + 30, d + 10, [d - 3]);
  assert.equal(rg.firstDay, d - 10); assert.equal(rg.firstDay + rg.dayCount - 1, d + 44);
  assert.equal(C.classifyLink('https://youtu.be/x'), 'youtube'); assert.equal(C.classifyLink('https://kuula.co/post/1'), 'tour360'); assert.equal(C.classifyLink('nas://x'), 'other');
});

test('V5.13 lọc: trạng thái, tìm không dấu, "của tôi" theo PM / thành viên', () => {
  const mods = [{ id: 'in', name: 'Input', isProjectInput: true, pmIds: [], deliverables: [] },
    { id: 'm1', name: 'Ngoại thất', pmIds: ['7'], rollup: { status: 'in_progress' }, deliverables: [{ id: 'd1', name: 'View sảnh', members: [{ id: '9' }], rollup: { status: 'in_progress' } }, { id: 'd2', name: 'View hồ bơi', members: [], rollup: { status: 'complete' } }] },
    { id: 'm2', name: 'Nội thất', pmIds: [], rollup: { status: 'not_started' }, deliverables: [{ id: 'd3', name: 'Phòng khách', members: [{ id: '9' }], rollup: { status: 'not_started' } }] }];
  const ids = r => r.flatMap(m => m.deliverables.map(d => d.id));
  assert.deepEqual(ids(C.filterModules(mods, { query: 'ho boi' })), ['d2']);
  assert.deepEqual(ids(C.filterModules(mods, { statuses: ['complete'] })), ['d2']);
  assert.deepEqual(ids(C.filterModules(mods, { mine: '9' })), ['d1', 'd3']);
  assert.deepEqual(ids(C.filterModules(mods, { mine: '7' })), ['d1', 'd2']);
  const n = C.rowNumbers(mods); assert.equal(n.m1, '1'); assert.equal(n.d2, '1.2'); assert.equal(n.d3, '2.1'); assert.equal(n.in, undefined);
});
