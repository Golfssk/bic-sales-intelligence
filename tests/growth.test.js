import { describe, it, expect } from 'vitest';
import { compareProducts, growthRate, previousMonth } from '../src/growth-model.js';

function row(date, name, inc, doc = date, unit = 'CUP') {
  return {date, name, inc, doc, unit, store:'00011', status: inc < 0 ? 'Y' : 'N', qty: Math.sign(inc)};
}

describe('Product Growth Comparison', () => {
  it('compares matching calendar days and counts sale receipts once, keeping refunds signed', () => {
    const report = compareProducts([
      row('2025-12-01','CUP-Tea',20), row('2025-12-01','BOT-Soda',10),
      row('2025-12-02','Tea',1500), row('2025-12-31','Tea',9000),
      row('2026-01-01','UNI- Tea',50), row('2026-01-01','Tea',-5,'CN'),
      row('2026-01-01','EA-1 Scoop',0), row('2026-01-01','Subtotal',45,'SUM'),
      row('2026-01-01','Total',45,'TOTAL'), row('2026-01-01','New',5,'2'),
    ], '2026-01');
    expect(report.previous).toBe('2025-12');
    expect(report.days).toEqual([1]);
    expect(report.prior.sales).toBe(3000);
    expect(report.current.sales).toBe(5000);
    expect(report.current.receipts.size).toBe(2);
    expect(report.prior.receipts.size).toBe(1);
    expect(report.gains.map(p=>p.name)).toEqual(['Tea','New']);
    expect(report.losses[0].delta).toBe(-1000);
    expect(report.contribution).toBe(125);
    expect(growthRate(report.restCurrent,report.restPrior)).toBe(-50);
    expect(growthRate(500,0)).toBeNull();
  });

  it('handles leap years, shorter months, missing history and gaps without creating false alerts', () => {
    expect(previousMonth('2024-03')).toBe('2024-02');
    const rows = [row('2024-02-29','A',1),row('2024-03-29','A',2),row('2024-03-30','B',2),row('2024-03-31','B',2)];
    expect(compareProducts(rows,'2024-03').days).toEqual([29]);
    expect(compareProducts(rows,'2024-02').days).toEqual([]);
    const withGap = compareProducts([row('2026-11-01','A',2),row('2026-12-01','A',5),
      row('2026-12-02','B',3),row('2026-12-04','B',3)],'2026-12');
    expect(withGap.alerts).toEqual([]);
  });

  it('ranks in satang, preserves quantity units and reports full zero runs for bestsellers', () => {
    const rows = [];
    for (const day of ['01','02','03','04','05']) {
      rows.push(row('2026-11-'+day,'A',1),row('2026-12-'+day,'B',3.01));
    }
    rows.push(row('2026-12-01','A',20),row('2026-12-05','BOT-A',5,'2','BOT'));
    const report = compareProducts(rows,'2026-12');
    expect(report.alerts).toEqual([{name:'A',start:2,end:4}]);
    expect(report.driver.current.quantities).toEqual(new Map([['CUP',1],['BOT',1]]));
    expect(report.gains[1].delta).toBe(1505);
  });

  it('limits each ranking to ten and calculates the outlier effect from the whole store', () => {
    const rows = [];
    for (let i=1; i<=12; i++) {
      rows.push(row('2026-11-01','old'+i,i),row('2026-12-01','new'+i,i*2));
    }
    const report = compareProducts(rows,'2026-12');
    expect(report.gains).toHaveLength(10);
    expect(report.losses).toHaveLength(10);
    expect(report.losses[0].delta).toBe(-1200);
    expect(report.restCurrent).toBe(13200);
    expect(report.restPrior).toBe(7800);
  });
});
