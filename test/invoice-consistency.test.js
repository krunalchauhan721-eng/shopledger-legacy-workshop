var test = require('node:test');
var assert = require('node:assert/strict');

var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function riceOrder(overrides) {
  return Object.assign({
    id: 41,
    date: '2026-11-29',
    customer: 'In-memory customer',
    status: 'completed',
    coupon: '',
    items: [{ id: 7, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 1 }],
    subtotal: 100,
    discount: 0,
    tax: 5,
    total: 105
  }, overrides || {});
}

test('invoice uses the HSN slab stored on each order line', function () {
  var order = riceOrder();
  var ledgerTotals = pricing.computeTotals(order.items, order.coupon);
  var invoiceTotals = invoice.computeInvoiceFigures(order);

  assert.equal(ledgerTotals.tax, 5);
  assert.equal(ledgerTotals.total, 105);
  assert.equal(invoiceTotals.rows[0].gstPercent, 5);
  assert.equal(invoiceTotals.tax, 5);
  assert.equal(invoiceTotals.total, 105);
});

test('invoice applies the same pre-tax coupon discount as order pricing', function () {
  var order = riceOrder({
    coupon: 'WELCOME',
    discount: 5,
    tax: 4.75,
    total: 99.75
  });
  var ledgerTotals = pricing.computeTotals(order.items, order.coupon);
  var invoiceTotals = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    [ledgerTotals.discount, ledgerTotals.tax, ledgerTotals.total],
    [5, 4.75, 99.75]
  );
  assert.deepEqual([invoiceTotals.discount, invoiceTotals.tax, invoiceTotals.total], [5, 4.75, 99.75]);
});

test('invoice preserves decimal GST rates used by order pricing', function () {
  var order = riceOrder({
    items: [{ name: 'Rice', hsn: '1006', gstRate: 0.05, price: 100, qty: 1 }]
  });
  var ledgerTotals = pricing.computeTotals(order.items, '');
  var invoiceTotals = invoice.computeInvoiceFigures(order);

  assert.deepEqual([ledgerTotals.tax, ledgerTotals.total], [5, 105]);
  assert.deepEqual([invoiceTotals.rows[0].gstPercent, invoiceTotals.tax, invoiceTotals.total], [5, 5, 105]);
});

test('invoice line GST rows sum to the displayed invoice GST total', function () {
  var items = Array.from({ length: 10 }, function (_, index) {
    return { id: index + 1, name: 'Small item ' + index, price: 0.03, qty: 1 };
  });
  var figures = invoice.computeInvoiceFigures({ items: items });
  var sumOfDisplayedLineTax = figures.rows.reduce(function (sum, row) {
    return sum + row.lineTax;
  }, 0);

  assert.equal(sumOfDisplayedLineTax.toFixed(2), figures.tax.toFixed(2));
  assert.equal(figures.tax, 0.1);
  assert.equal(figures.total, 0.4);
});

test('GST reconciliation reports matching in-memory order and invoice figures', function () {
  var order = riceOrder();
  var reconciliation = reports.getGstReconciliation({ orders: [order] });

  assert.deepEqual({
    totalChecked: reconciliation.totalChecked,
    mismatchCount: reconciliation.mismatchCount,
    totalDelta: reconciliation.totalDelta,
    ledgerTax: reconciliation.rows[0].ledgerTax,
    invoiceTax: reconciliation.rows[0].invoiceTax,
    ledgerTotal: reconciliation.rows[0].ledgerTotal,
    invoiceTotal: reconciliation.rows[0].invoiceTotal,
    delta: reconciliation.rows[0].delta,
    matched: reconciliation.rows[0].matched
  }, {
    totalChecked: 1,
    mismatchCount: 0,
    totalDelta: 0,
    ledgerTax: 5,
    invoiceTax: 5,
    ledgerTotal: 105,
    invoiceTotal: 105,
    delta: 0,
    matched: true
  });
});
