const test = require('node:test');
const assert = require('node:assert');
const E = require('../js/engine.js');

function freshPlan(mutate) {
  const S = E.seed();
  E.setS(S);
  if (mutate) mutate(S);
  E.rollover();
  E.generatePlan();
  return S;
}

const plannedOf = S => S.sessions.filter(x => x.status === 'planned');

test('never schedules a session on or after the subject exam date', () => {
  const S = freshPlan();
  for (const x of plannedOf(S)) {
    const subject = S.subjects.find(s => s.id === x.sid);
    assert.ok(x.date < subject.exam, `${x.date} is not before the ${subject.name} exam on ${subject.exam}`);
  }
});

test('sessions on a day never overlap and respect that day\'s study hours', () => {
  const S = freshPlan();
  const today = E.todayStr();
  const days = {};
  plannedOf(S).forEach(x => (days[x.date] = days[x.date] || []).push(x));
  for (const [date, list] of Object.entries(days)) {
    list.sort((a, b) => E.toMin(a.start) - E.toMin(b.start));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      assert.ok(E.toMin(list[i].start) >= E.toMin(prev.start) + prev.min + prev.brk, `overlap on ${date}`);
    }
    if (date > today) {
      const total = list.reduce((a, x) => a + x.min, 0);
      const allowed = S.profile.hours[E.dow(date)] * 60;
      assert.ok(total <= allowed, `${date} has ${total} min planned but only ${allowed} available`);
    }
    assert.strictEqual(list[list.length - 1].brk, 0, 'last session of a day has no trailing break');
  }
});

test('finished topics get no new-material sessions', () => {
  const S = freshPlan();
  const doneIds = S.topics.filter(t => t.done).map(t => t.id);
  assert.ok(doneIds.length > 0);
  for (const x of plannedOf(S)) {
    if (doneIds.includes(x.tid)) assert.strictEqual(x.kind, 'revision');
  }
});

test('a missed session raises that topic\'s priority score', () => {
  const S = freshPlan();
  const t = S.topics.find(x => x.id === 't4');
  const before = E.priority(t, E.todayStr()).score;
  t.misses += 2;
  const after = E.priority(t, E.todayStr()).score;
  assert.ok(after > before, `expected ${after} > ${before}`);
});

test('a closer exam ranks a topic higher than the same topic with a distant exam', () => {
  const S = freshPlan();
  const t = S.topics.find(x => x.id === 't4');
  const subject = S.subjects.find(s => s.id === t.sid);
  const far = (subject.exam = E.addDays(E.todayStr(), 60), E.priority(t, E.todayStr()).score);
  subject.exam = E.addDays(E.todayStr(), 5);
  const near = E.priority(t, E.todayStr()).score;
  assert.ok(near > far);
});

test('reports a shortfall when study hours are too low for the syllabus', () => {
  const S = freshPlan(s => { s.profile.hours = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]; });
  assert.ok(Object.values(S.short).some(m => m > 0));
});

test('reports no shortfall when there is plenty of time', () => {
  const S = freshPlan(s => { s.profile.hours = [8, 8, 8, 8, 8, 8, 8]; });
  assert.deepStrictEqual(Object.values(S.short).filter(m => m > 0), []);
});

test('skipped sessions are rescheduled instead of lost', () => {
  const S = freshPlan();
  const first = plannedOf(S)[0];
  const topic = S.topics.find(t => t.id === first.tid);
  const remainingBefore = E.remainingMin(topic);
  first.status = 'missed';
  topic.misses += 1;
  E.generatePlan();
  assert.strictEqual(E.remainingMin(topic), remainingBefore, 'a missed session must not reduce what is left to study');
  assert.ok(plannedOf(S).some(x => x.tid === topic.id), 'topic is still on the plan');
});

test('analysis flags subjects with low scores and falling trends', () => {
  const S = freshPlan();
  const a = E.analysis();
  const maths = a.find(x => x.s.name === 'Mathematics');
  assert.ok(maths.trend < -8);
  const chem = a.find(x => x.s.name === 'Chemistry');
  assert.strictEqual(E.status(chem).cls, 'warn');
  assert.ok(chem.weak.some(t => t.name === 'Organic reactions'));
});
