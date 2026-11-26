const assert = require('node:assert/strict');
const test = require('node:test');
const invoice = require('../lib/invoice');
const orders = require('../lib/orders');
const pricing = require('../lib/pricing');

function recordOrder(items, coupon = '') {
  const billed = pricing.computeTotals(items, coupon);
  const db = { nextOrderId: 1, orders: [] };
  const order = orders.add(db, { ...billed, items, coupon, date: '2021-11-15' });
  return { billed, order, printed: invoice.computeInvoiceFigures(order) };
}

function amounts({ subtotal, discount, tax, cgst, sgst, total }) {
  return { subtotal, discount, tax, cgst, sgst, total };
}

test('invoice agrees with billing for an undiscounted default-rate item', () => {
  const { order, printed } = recordOrder([{ name: 'Tea', price: 50, qty: 2 }]);
  assert.deepEqual(amounts(printed), {
    subtotal: 100, discount: 0, tax: 18, cgst: 9, sgst: 9, total: 118
  });
  assert.equal(order.total, 118);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('invoice matches checkout for a capped coupon across mixed HSN slabs', () => {
  const { billed, order, printed } = recordOrder([
    { name: 'Rice', hsn: '1006', price: 100, qty: 10 },
    { name: 'Ghee', hsn: '0405', price: 100, qty: 10 }
  ], 'SAVE10');
  assert.deepEqual(amounts(printed), amounts(billed));
  assert.deepEqual(printed.rows.map(({ gstPercent, lineTax }) => [gstPercent, lineTax]), [
    [5, 46.25], [12, 111]
  ]);
  const html = invoice.render(order);
  assert.ok(html.includes('<td>Invoice Total</td><td class="r">₹2007.25</td>'));
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('invoice uses the checkout HSN slabs', () => {
  const { billed, order, printed } = recordOrder([
    { name: 'Rice', hsn: '1006', price: 100, qty: 2 },
    { name: 'Ghee', hsn: '0405', price: 100, qty: 1 }
  ]);
  assert.deepEqual(amounts(billed), {
    subtotal: 300, discount: 0, tax: 22, cgst: 11, sgst: 11, total: 322
  });
  assert.deepEqual(amounts(printed), {
    subtotal: 300, discount: 0, tax: 22, cgst: 11, sgst: 11, total: 322
  });
  assert.deepEqual(billed.lines.map(({ gstPercent, tax }) => [gstPercent, tax]), [
    [5, 10], [12, 12]
  ]);
  assert.deepEqual(printed.rows.map(({ hsn, gstPercent, lineTax }) => [hsn, gstPercent, lineTax]), [
    ['1006', 5, 10], ['0405', 12, 12]
  ]);

  const html = invoice.render(order);
  assert.ok(html.includes('<td class="r">5%</td><td class="r">₹10.00</td>'));
  assert.ok(html.includes('<td>CGST + SGST (Total GST)</td><td class="r">₹22.00</td>'));
  assert.ok(html.includes('<td>Invoice Total</td><td class="r">₹322.00</td>'));
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('invoice caps the percentage coupon before applying GST', () => {
  const { billed, order, printed } = recordOrder([
    { name: 'Tea', price: 2000, qty: 1 }
  ], 'SAVE10');
  assert.deepEqual(amounts(billed), {
    subtotal: 2000, discount: 150, tax: 333, cgst: 166.5, sgst: 166.5, total: 2183
  });
  assert.deepEqual(amounts(printed), {
    subtotal: 2000, discount: 150, tax: 333, cgst: 166.5, sgst: 166.5, total: 2183
  });
  const html = invoice.render(order);
  assert.ok(html.includes('<td>Coupon Discount (SAVE10)</td><td class="r" style="color:#16a34a">-₹150.00</td>'));
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('invoice reduces taxable value by the flat coupon', () => {
  const { billed, printed } = recordOrder([
    { name: 'Tea', price: 300, qty: 1 }
  ], 'FLAT50');
  assert.deepEqual(amounts(billed), {
    subtotal: 300, discount: 50, tax: 45, cgst: 22.5, sgst: 22.5, total: 295
  });
  assert.deepEqual(amounts(printed), {
    subtotal: 300, discount: 50, tax: 45, cgst: 22.5, sgst: 22.5, total: 295
  });
});

test('invoice ignores expired and below-minimum coupons on stored orders', () => {
  const items = [{ name: 'Tea', price: 100, qty: 1 }];
  const expired = recordOrder(items, 'DIWALI20');
  const belowMinimum = recordOrder(items, 'FLAT50');
  assert.equal(expired.order.discount, 0);
  assert.equal(expired.printed.discount, 0);
  assert.equal(expired.printed.total, 118);
  assert.equal(belowMinimum.order.discount, 0);
  assert.equal(belowMinimum.printed.discount, 0);
  assert.equal(belowMinimum.printed.total, 118);
});

test('invoice respects decimal, zero, and percentage GST rates', () => {
  const { billed, printed } = recordOrder([
    { name: 'Decimal rate', gstRate: 0.05, price: 100, qty: 1 },
    { name: 'Zero rate', gstRate: 0, price: 100, qty: 1 },
    { name: 'Percentage rate', gstRate: 12, price: 100, qty: 1 }
  ]);
  assert.deepEqual(billed.lines.map(({ gstPercent, tax }) => [gstPercent, tax]), [
    [5, 5], [0, 0], [12, 12]
  ]);
  assert.deepEqual(printed.rows.map(({ gstPercent, lineTax }) => [gstPercent, lineTax]), [
    [5, 5], [0, 0], [12, 12]
  ]);
  assert.equal(billed.total, 317);
  assert.equal(printed.total, 317);
});

test('invoice sums the rounded row GST', () => {
  const { billed, order, printed } = recordOrder([
    { name: 'First item', price: 0.03, qty: 1 },
    { name: 'Second item', price: 0.03, qty: 1 }
  ]);
  assert.deepEqual(printed.rows.map(({ lineTax }) => lineTax), [0.01, 0.01]);
  assert.deepEqual(amounts(billed), {
    subtotal: 0.06, discount: 0, tax: 0.02, cgst: 0.01, sgst: 0.01, total: 0.08
  });
  assert.deepEqual(amounts(printed), {
    subtotal: 0.06, discount: 0, tax: 0.02, cgst: 0.01, sgst: 0.01, total: 0.08
  });
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('invoice assigns the odd GST cent to the same component as checkout', () => {
  const { billed, order, printed } = recordOrder([{ name: 'Tea', price: 0.05, qty: 1 }]);
  assert.deepEqual(amounts(billed), {
    subtotal: 0.05, discount: 0, tax: 0.01, cgst: 0.01, sgst: 0, total: 0.06
  });
  assert.deepEqual(amounts(printed), {
    subtotal: 0.05, discount: 0, tax: 0.01, cgst: 0.01, sgst: 0, total: 0.06
  });
  const html = invoice.render(order);
  assert.ok(html.includes('<td>CGST + SGST (Total GST)</td><td class="r">₹0.01</td>'));
  assert.doesNotMatch(html, /<td>(?:CGST|SGST)<\/td>|Accountant Reconciliation Notice/);
});
