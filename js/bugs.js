// A library of "buggy procedures": each misconception is an executable version of
// the written algorithm with one step changed. Running it on a problem predicts
// exactly what a child holding that misconception would write, and records why.
//
// Names and behaviour follow the subtraction bug literature (Brown & Burton 1978;
// VanLehn 1982) and classroom error patterns catalogued by Ashlock.

export const digitsOf = n => String(n).split('').map(Number).reverse(); // ones first
const PLACE = ['ones', 'tens', 'hundreds', 'thousands', 'ten-thousands'];

const strip = s => s.replace(/^0+(?=\d)/, '');
const answer = steps => strip(steps.map(s => s.wrote).reverse().join('') || '0');

// ---------- Subtraction ----------
function subtract(a, b, bug = {}) {
  const top = digitsOf(a), bot = digitsOf(b), shown = [...top], steps = [];
  for (let i = 0; i < top.length; i++) {
    const has = i < bot.length, d = has ? bot[i] : 0;
    let t = shown[i], wrote, say, rule = false;
    const borrowed = {};
    if (!has && bug.stopAtBlank) break;
    if (bug.repeatSingle && bot.length === 1) {
      const s = bot[0];
      wrote = Math.abs(t - s);
      say = `${t} − ${s} = ${wrote}`;
      if (i > 0) { rule = true; say += `, using the same ${s} again in the ${PLACE[i]}`; }
    } else if (bug.add) {
      const r = t + d + (steps.carry || 0);
      wrote = r % 10; steps.carry = Math.floor(r / 10); rule = true;
      say = `${t} + ${d} = ${r}, adding instead of taking away`;
      if (i === top.length - 1 && steps.carry) wrote = r;
    } else if (has && bug.zeroTop !== undefined && top[i] === 0 && d > 0) {
      wrote = bug.zeroTop === 'n' ? d : 0; rule = true;
      say = bug.zeroTop === 'n' ? `0 − ${d}: nothing there, so write ${d}` : `0 − ${d}: you can't, so write 0`;
    } else if (has && d === 0 && bug.minusZeroIsZero) {
      wrote = 0; rule = t !== 0; say = `${t} − 0: "zero makes zero", so write 0`;
    } else if (t < d) {
      if (bug.smallerFromLarger) {
        wrote = d - t; rule = true; say = `${t} − ${d}: swap them, ${d} − ${t} = ${wrote}`;
      } else if (bug.zeroInsteadOfBorrow) {
        wrote = 0; rule = true; say = `${t} − ${d}: you can't, so write 0`;
      } else {
        // borrow
        let j = i + 1; const marks = {};
        if (bug.noDecrement) { rule = true; say = `make ${t} into ${t + 10}, but leave the ${PLACE[j]} alone`; }
        else if (bug.borrowLeftmost && top.length - 1 > i) {
          const k = top.length - 1; shown[k] -= 1; marks[k] = shown[k];
          rule = k !== i + 1; say = `borrow straight from the ${PLACE[k]}`;
        } else if (bug.stopAtZero && shown[j] === 0) {
          rule = true; say = `the ${PLACE[j]} digit is 0, so borrow nothing, but still use ${t + 10}`;
        } else if (bug.skipZero && shown[j] === 0) {
          while (j < shown.length && shown[j] === 0) j++;
          if (j < shown.length) { shown[j] -= 1; marks[j] = shown[j]; }
          rule = true; say = `jump over the 0 and borrow from the ${PLACE[j] || 'left'}, leaving the 0 as 0`;
        } else if (bug.zeroToNine && shown[j] === 0) {
          while (j < shown.length && shown[j] === 0) { shown[j] = 9; marks[j] = 9; j++; }
          rule = true; say = `change the 0 to 9, but forget to take 1 from the ${PLACE[j] || 'next column'}`;
        } else {
          while (j < shown.length && shown[j] === 0) { shown[j] = 9; marks[j] = 9; j++; }
          if (j < shown.length) { shown[j] -= 1; marks[j] = shown[j]; }
          say = `borrow from the ${PLACE[j] || 'left'}`;
        }
        t += 10; Object.assign(borrowed, marks);
        wrote = t - d; say += `, ${t} − ${d} = ${wrote}`;
        if (wrote > 9) wrote = wrote % 10;
      }
    } else { wrote = t - d; say = has ? `${t} − ${d} = ${wrote}` : `bring down ${wrote}`; }
    if (wrote < 0) wrote = 0;
    steps.push({ col: i, wrote: String(wrote), say, rule, borrowed, top: t });
  }
  return { answer: answer(steps), steps };
}

// ---------- Addition ----------
function add(a, b, bug = {}) {
  const A = digitsOf(a), B = digitsOf(b), n = Math.max(A.length, B.length), steps = [];
  const single = Math.min(A.length, B.length) === 1 && n > 1;
  if (bug.sumAllDigits && single) {
    const r = [...A, ...B].reduce((x, y) => x + y, 0);
    return { answer: String(r), steps: [{ col: 0, wrote: String(r), say: `${[...A].reverse().concat(B).join(' + ')} = ${r}, treating every digit as ones`, rule: true, borrowed: {} }] };
  }
  if (bug.leftToRight) {
    let carry = 0; const w = [];
    for (let i = n - 1; i >= 0; i--) {
      const r = (A[i] || 0) + (B[i] || 0) + carry, last = i === 0;
      w.push({ col: i, wrote: String(last ? r : r % 10), say: `${A[i] || 0} + ${B[i] || 0}${carry ? ' + ' + carry : ''} = ${r}${!last && r > 9 ? ', carry 1 to the right' : ''}`, rule: r > 9 || carry > 0, borrowed: {} });
      carry = Math.floor(r / 10);
    }
    return { answer: strip(w.map(s => s.wrote).join('')), steps: w };
  }
  let carry = 0;
  for (let i = 0; i < n; i++) {
    let x = A[i] ?? 0, y = B[i] ?? 0, rule = false, note = '';
    if (bug.repeatSingle && single && i > 0) { if (A.length === 1) x = A[0]; else y = B[0]; rule = true; note = `, using the ${Math.min(a, b)} again`; }
    let r = x + y + carry;
    if (bug.plusZeroIsZero && i < A.length && i < B.length && (x === 0 || y === 0)) { r = carry; rule = x + y > 0; note = ', because "zero makes zero"'; }
    const last = i === n - 1; let say = `${x} + ${y}${carry ? ' + ' + carry : ''} = ${r}${note}`, wrote = r % 10, next = Math.floor(r / 10);
    if (r > 9 || bug.alwaysCarry) {
      if (bug.noCarry) { wrote = last ? r : r % 10; next = 0; if (!last) { rule = true; say += `, write ${wrote} and forget the 1`; } }
      else if (bug.writeWhole) { wrote = r; next = 0; if (!last) { rule = true; say += `, write all of ${r}`; } }
      else if (bug.carryOnes && !last && r > 9) { wrote = Math.floor(r / 10); next = r % 10; rule = true; say += `, write the ${wrote} and carry the ${next}`; }
      else if (bug.dropLast && last && r > 9) { wrote = r % 10; next = 0; rule = true; say += `, write ${wrote} and lose the 1`; }
      else if (bug.alwaysCarry && !last) { wrote = r % 10; next = 1; rule = r < 10; say += r < 10 ? ', carry 1 anyway' : ', carry 1'; }
      else if (last) { wrote = r; next = 0; }
      else say += `, carry ${next}`;
    }
    steps.push({ col: i, wrote: String(wrote), say, rule, borrowed: {}, carry: next }); carry = next;
  }
  return { answer: answer(steps), steps };
}

// ---------- Multiplication by one digit ----------
function multiply(a, b, bug = {}) {
  const A = digitsOf(a), steps = [];
  if (bug.addInstead) { const r = add(a, b); r.steps.forEach(s => { s.rule = true; }); r.steps[0].say += ', adding instead of multiplying'; return r; }
  let carry = 0;
  for (let i = 0; i < A.length; i++) {
    const last = i === A.length - 1; let x = A[i], r, rule = false, say;
    if (bug.onesOnly && i > 0) { r = x + carry; rule = true; say = `only the ones get multiplied, so ${carry ? `${x} + ${carry} = ${r}` : `copy the ${x}`}`; }
    else if (bug.carryFirst && carry) { r = (x + carry) * b; rule = true; say = `add the carry first: (${x} + ${carry}) × ${b} = ${r}`; }
    else if (bug.timesZeroIsN && x === 0) { r = b + carry; rule = true; say = `0 × ${b} = ${b}${carry ? `, + ${carry} = ${r}` : ''}`; }
    else { r = x * b + carry; say = `${x} × ${b}${carry ? ' + ' + carry : ''} = ${r}`; }
    let wrote = r % 10, next = Math.floor(r / 10);
    if (last) { wrote = r; next = 0; }
    else if (r > 9) {
      if (bug.noCarry) { next = 0; rule = true; say += `, write ${wrote} and forget the ${Math.floor(r / 10)}`; }
      else if (bug.writeWhole) { wrote = r; next = 0; rule = true; say += `, write all of ${r}`; }
      else if (bug.carryOnes) { wrote = Math.floor(r / 10); next = r % 10; rule = true; say += `, write the ${wrote} and carry the ${next}`; }
      else say += `, carry ${next}`;
    }
    steps.push({ col: i, wrote: String(wrote), say, rule, borrowed: {}, carry: next }); carry = next;
  }
  return { answer: answer(steps), steps };
}

export const OPS = {
  sub: { name: 'Subtraction', sign: '−', run: subtract },
  add: { name: 'Addition', sign: '+', run: add },
  mul: { name: 'Multiplication', sign: '×', run: multiply },
};
export const OP_KEYS = ['sub', 'add', 'mul'];

// weight: rough prior. The two most often reported subtraction bugs get more.
export const BUGS = {
  sub: [
    { id: 'smaller-from-larger', weight: 3, flags: { smallerFromLarger: 1 }, title: 'Takes the smaller digit from the larger', why: 'They have learned "you always take the small one from the big one", which was true for every single-digit sum they met. Order inside a column feels unimportant.', teach: ['Build 42 with tens rods and ones cubes. Ask for 7 ones. There are only 2, so what could we do?', 'Trade one rod for ten cubes and count again: 12 ones. Now 7 can be taken.', 'Write the trade next to the digits, then compare with the "swap" answer: 42 − 7 cannot be 45.'], ask: 'Can 42 − 7 be bigger than 42?' },
    { id: 'borrow-no-decrement', weight: 2, flags: { noDecrement: 1 }, title: 'Borrows ten but never pays it back', why: 'They see borrowing as "put a little 1 beside the digit", a mark that makes the column work, not a trade with the column next door.', teach: ['Use money: to get ten ₹1 coins you must hand over a ₹10 note. Do it physically.', 'After each trade, stop and ask "who gave the ten?" and cross out that digit straight away.', 'Check by adding the answer back to the bottom number.'], ask: 'If you got ten more ones, where did they come from?' },
    { id: 'stops-borrow-at-zero', weight: 2, flags: { stopAtZero: 1 }, title: 'Stops borrowing when the next digit is 0', why: 'They know how to borrow, but "you can\'t take one from nothing", so they skip that step and carry on as if it had happened.', teach: ['Build 304 with hundreds, tens and ones. There are no tens to trade. Where can one come from?', 'Trade one hundred for ten tens, then one ten for ten ones. Say what is left: 2 hundreds, 9 tens, 14 ones.', 'Read 304 as "30 tens and 4 ones": taking one ten leaves 29 tens.'], ask: 'How many tens are there altogether in 304?' },
    { id: 'borrow-across-zero', weight: 1.5, flags: { skipZero: 1 }, title: 'Jumps over the 0 to borrow', why: 'They look for the nearest digit that has something to give. The ten they create is really a hundred, but the 0 in the middle is left as it was.', teach: ['Build 304. Trade the hundred: you get ten tens, not ten ones. Put them in the tens column.', 'Now trade one of those tens. The 0 has become 9.', 'Practise only the trade, with no subtracting, on 400, 502 and 703.'], ask: 'When you break a hundred, what do you get ten of?' },
    { id: 'borrow-from-zero', weight: 1.5, flags: { zeroToNine: 1 }, title: 'Turns 0 into 9 and stops there', why: 'They remember that "zero becomes nine" as a trick, without the step that makes it true: a hundred was opened to fill the tens.', teach: ['Count what is on the table before and after the trade. 304 must still be worth 304.', 'Ask which pile the nine tens came from, and cross out the hundred.', 'Rebuild the number from the crossed-out digits and check the total.'], ask: 'Does 3 hundreds, 9 tens, 14 ones still make 304?' },
    { id: 'zero-minus-n-is-n', weight: 1.5, flags: { zeroTop: 'n' }, title: 'Thinks 0 − N = N', why: 'A 0 looks like an empty space, so the only number in the column gets written down.', teach: ['Put 0 cubes on the table and ask for 6. Agree that it cannot be done yet.', 'Trade a ten to make the 0 into 10, then take 6.', 'Mix columns such as 6 − 0 and 0 − 6, and sort them into "fine" and "needs a trade".'], ask: 'You have 0 sweets. Can you give me 6?' },
    { id: 'zero-minus-n-is-0', weight: 1, flags: { zeroTop: '0' }, title: 'Thinks 0 − N = 0', why: 'You have nothing, so nothing can be taken and nothing is left. It is sensible for sweets, but the digit is part of a larger number.', teach: ['Build 50 and ask for 6. There is plenty to take from, just not in the ones column.', 'Trade a ten for ten ones and take 6.', 'Compare 50 − 6 on a number line: does it land on 50?'], ask: 'You have ₹50 and spend ₹6. Do you still have ₹50?' },
    { id: 'zero-instead-of-borrow', weight: 1, flags: { zeroInsteadOfBorrow: 1 }, title: 'Writes 0 when a digit is too big to take', why: 'They read the column as "take away as many as you can". There is nothing left, so they write 0.', teach: ['Estimate first: 62 − 38 is about 60 − 40. Does the written answer fit?', 'Build it, and show that 8 ones can be found by opening a ten.', 'Do three problems where only the trade step is new.'], ask: 'Is there anywhere else in 62 we could find more ones?' },
    { id: 'borrow-from-leftmost', weight: 1, flags: { borrowLeftmost: 1 }, title: 'Always borrows from the first digit', why: 'In two-digit sums the lender is always the first digit. They have kept that rule for bigger numbers.', teach: ['Label the columns H, T, O. Ones are always opened from tens.', 'Break a hundred on the table: it gives ten tens, not ten ones.', 'Draw an arrow from each borrowing column to its next-door neighbour.'], ask: 'Which column lives next door to the ones?' },
    { id: 'n-minus-zero-is-0', weight: .7, flags: { minusZeroIsZero: 1 }, title: 'Thinks N − 0 = 0', why: '"Zero makes zero" is a true rule for multiplying that has leaked into taking away.', teach: ['Put out 5 cubes. Take away none. Count them.', 'Say the sum as a story: "I had 5 and gave away none".', 'Sort cards for 5 − 0, 5 + 0 and 5 × 0 by their answers.'], ask: 'You have 5 pens and lose none. How many now?' },
    { id: 'ignores-blank-column', weight: .8, flags: { stopAtBlank: 1 }, title: 'Stops when the bottom number runs out', why: 'No digit underneath looks like "nothing to do", so the column is never brought down.', teach: ['Write the missing 0 in the empty place: 347 − 025.', 'Estimate: 347 − 25 should still be over 300.', 'Tick each column when it is finished, including the empty one.'], ask: 'Where did the 3 hundreds go?' },
    { id: 'single-digit-everywhere', weight: .7, flags: { repeatSingle: 1 }, title: 'Takes a single digit from every column', why: 'Every column seems to need a partner, so the one bottom digit gets used again.', teach: ['Read it aloud: "sixty-eight take away three", not "and thirty".', 'Set the 3 out as cubes and take it once.', 'Write the empty places as 0 until this settles.'], ask: 'How many did we take away altogether?' },
    { id: 'adds-instead', weight: .7, flags: { add: 1 }, title: 'Adds instead of subtracting', why: 'Usually they do not notice the sign. Sometimes they fall back on the operation they trust.', teach: ['Circle the sign before starting each problem.', 'Ask whether the answer should be bigger or smaller than the top number.', 'Mix + and − in short sets of four.'], ask: 'Should the answer be bigger or smaller than the top number?' },
  ],
  add: [
    { id: 'no-carry', weight: 3, flags: { noCarry: 1 }, title: 'Forgets to carry', why: 'They know only one digit fits in the box, so the ten is dropped and never used.', teach: ['Add 7 and 5 cubes. Bundle ten into a rod and move it to the tens column.', 'Write the carried 1 before writing the ones digit.', 'Estimate: 47 + 38 is nearly 50 + 40. Does 75 fit?'], ask: 'You made a bundle of ten. Where did it go?' },
    { id: 'writes-whole-sum', weight: 2, flags: { writeWhole: 1 }, title: 'Writes the whole sum in one column', why: 'Each column is its own small sum. 7 + 8 is 15, so 15 gets written.', teach: ['Estimate first: can 47 + 38 be over 700?', 'Use a place-value grid with one digit per box.', 'Bundle ten ones into a rod and move it next door.'], ask: 'Is 47 + 38 more or less than 100?' },
    { id: 'carries-wrong-digit', weight: 1.2, flags: { carryOnes: 1 }, title: 'Writes the ten and carries the ones', why: 'They know one digit stays and one moves, but have the two the wrong way round.', teach: ['Say 15 as "one ten and five ones" and point to where each belongs.', 'Match each digit to blocks before writing.', 'Colour the ones digit and the ones column the same.'], ask: 'In 15, which digit is the ones?' },
    { id: 'always-carries', weight: 1, flags: { alwaysCarry: 1 }, title: 'Carries 1 even when there is nothing to carry', why: 'After a page of carrying sums, "put a 1 on top" has become part of every sum.', teach: ['Ask "did we make a ten?" before every carry.', 'Sort sums into "makes a ten" and "doesn\'t", without solving them.', 'Practise a set where half need carrying.'], ask: 'Did 3 + 4 make a ten?' },
    { id: 'drops-final-carry', weight: 1, flags: { dropLast: 1 }, title: 'Loses the last carry', why: 'There is no column left to put it in, so the final 1 disappears.', teach: ['Draw an extra empty column on the left before starting.', 'Compare: can 78 + 64 be less than 78?', 'Write the last sum in full.'], ask: 'Can adding make the number smaller?' },
    { id: 'left-to-right', weight: 1, flags: { leftToRight: 1 }, title: 'Adds from left to right', why: 'We read from left to right, so they start there, and the carry ends up in the wrong column.', teach: ['Put a green "start" dot over the ones column.', 'With blocks, show that a new ten can only join the tens.', 'Try 368 + 275 both ways and compare with an estimate.'], ask: 'Which column do we start with, and why?' },
    { id: 'adds-single-digit-everywhere', weight: 1, flags: { repeatSingle: 1 }, title: 'Adds a single digit to every column', why: 'The tens digit has no partner, so the single digit is used again.', teach: ['Read it aloud: "forty-six and three more".', 'Set out 3 cubes and use them once.', 'Line the numbers up on a place-value grid with a 0 in the gap.'], ask: 'How many did we add altogether?' },
    { id: 'sums-all-digits', weight: .8, flags: { sumAllDigits: 1 }, title: 'Adds all the digits together', why: 'Each digit is read as its face value. The 4 in 46 is "four", not "forty".', teach: ['Build 46 and ask what the 4 stands for.', 'Count on: 46, 47, 48, 49.', 'Compare: can 46 + 3 be 13?'], ask: 'What is the 4 in 46 worth?' },
    { id: 'plus-zero-is-zero', weight: .8, flags: { plusZeroIsZero: 1 }, title: 'Thinks N + 0 = 0', why: '"Zero makes zero" is a times-table rule used in the wrong place.', teach: ['Put out 5 cubes and add none. Count them.', 'Sort cards for 5 + 0, 5 − 0 and 5 × 0 by answer.', 'Tell it as a story: "I had 5 and got no more".'], ask: 'You have 5 pens and get no more. How many?' },
  ],
  mul: [
    { id: 'forgets-carry', weight: 2.5, flags: { noCarry: 1 }, title: 'Forgets to add the carry', why: 'The multiplying takes all their attention, and by the next column the carried number is lost.', teach: ['Split it: 24 × 6 is 20 × 6 and 4 × 6. Add the two parts.', 'Write the carry in a fixed box above the next digit.', 'Cross the carry out when it has been used.'], ask: '4 × 6 is 24. Where did the 20 go?' },
    { id: 'adds-carry-first', weight: 2, flags: { carryFirst: 1 }, title: 'Adds the carry before multiplying', why: 'In addition the carry joins the digits first. They have kept that order here, so the carry gets multiplied too.', teach: ['Draw 24 × 6 as a rectangle, 20 × 6 beside 4 × 6.', 'Show that the carried tens are already multiplied. Doing it again counts them six times.', 'Say it aloud: "times, then add".'], ask: 'Has the carried 2 been multiplied already?' },
    { id: 'writes-whole-product', weight: 1.5, flags: { writeWhole: 1 }, title: 'Writes each product in full', why: 'Each column is its own times-table fact, and the whole answer gets written.', teach: ['Estimate: 24 × 6 is close to 25 × 6. Can it be over 1,000?', 'Use partial products: 24 + 120.', 'Return to the short method once the parts are secure.'], ask: 'Is 24 × 6 nearer to 100 or 1,000?' },
    { id: 'only-multiplies-ones', weight: 1.5, flags: { onesOnly: 1 }, title: 'Multiplies only the ones digit', why: 'As in adding a single digit, only the ones have a partner, so the tens are just copied down.', teach: ['Make 3 groups of 24 with blocks. How many tens rods are there?', 'Draw an arrow from the multiplier to every digit.', 'Compare 24 + 3 with 24 × 3.'], ask: 'With 3 groups of 24, how many twenties are there?' },
    { id: 'times-zero-is-n', weight: 1, flags: { timesZeroIsN: 1 }, title: 'Thinks 0 × N = N', why: '"Zero changes nothing" is a true rule for adding, used here for multiplying.', teach: ['Show 6 empty plates. How many biscuits?', 'Sort cards for 6 + 0, 6 − 0 and 6 × 0.', 'Try 203 × 3 as 200 × 3 and 3 × 3.'], ask: 'With 6 empty plates, how many biscuits?' },
    { id: 'carries-wrong-digit-mul', weight: 1, flags: { carryOnes: 1 }, title: 'Writes the tens and carries the ones', why: 'They know one digit stays and one moves, but swap them.', teach: ['Say 24 as "two tens, four ones" and point to each column.', 'Colour the ones digit and the ones column the same.', 'Check with partial products.'], ask: 'In 24, which digit is the ones?' },
    { id: 'adds-instead-of-times', weight: .8, flags: { addInstead: 1 }, title: 'Adds instead of multiplying', why: 'They misread the sign, or do not yet see multiplying as equal groups.', teach: ['Circle the sign first.', 'Tell it as groups: "6 bags of 24".', 'Compare 24 + 6 and 24 × 6 with a drawing.'], ask: 'Tell me a story for 24 × 6.' },
  ],
};

export const findBug = (op, id) => BUGS[op].find(b => b.id === id);
export const run = (op, [a, b], id) => OPS[op].run(a, b, id ? findBug(op, id).flags : {});
export const correct = (op, [a, b]) => String(op === 'sub' ? a - b : op === 'add' ? a + b : a * b);

/** Number of answer boxes printed: enough for the longest answer any rule gives. */
export const cellCount = (op, p) => Math.max(correct(op, p).length, ...BUGS[op].map(b => run(op, p, b.id).answer.length));
