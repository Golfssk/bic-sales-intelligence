import {describe, expect, it, vi} from "vitest";
import {DriveSalesStore, mergeReceipts} from "../src/drive-store.js";

const sale = {date:"2026-12-01", store:"00011", doc:"1", status:"N", qty:1, inc:107, ex:100};

describe("POS receipt updates", () => {
  it("retains other months and shops and replaces complete receipts including reversals", () => {
    const history = [{...sale, date:"2026-11-04"}, {...sale, store:"00012"}];
    const previous = {rows:[...history, sale, sale]};
    const incoming = {rows:[sale, {...sale, status:"Y", qty:-1, inc:-107, ex:-100}],
      source:"December.xlsx", schema:{sourceTotals:{inc:0}}};
    const result = mergeReceipts(previous, incoming);
    expect(result.rows).toEqual([...history, ...incoming.rows]);
    expect(mergeReceipts(result, incoming).rows).toEqual(result.rows);
    expect(result.schema.sourceTotals).toEqual({});
  });

  it("stops publishing when the active snapshot changes during upload", async () => {
    const store = new DriveSalesStore("mock");
    vi.spyOn(store,"verifyFolder").mockResolvedValue({});
    vi.spyOn(store,"readActive").mockResolvedValue({id:"a",modifiedTime:"1",snapshot:{rows:[sale]}});
    vi.spyOn(store,"listFiles").mockResolvedValue([{id:"a",name:"BIC_SALES_ACTIVE.json",modifiedTime:"2"}]);
    const upload = vi.spyOn(store,"uploadBlob").mockResolvedValue({id:"source"});
    await expect(store.replaceWithFile({rows:[sale]}, {name:"sales.xlsx"})).rejects.toThrow("ระหว่างนำเข้า");
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
