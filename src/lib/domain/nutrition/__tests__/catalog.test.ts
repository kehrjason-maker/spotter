import { describe, expect, it } from "vitest";
import { BarcodeFormat, BinaryBitmap, HybridBinarizer, RGBLuminanceSource, MultiFormatReader } from "@zxing/library";
import { catalogQuery } from "../catalog-search";
import { isValidBarcode } from "../off";

describe("DE-Katalog", () => {
  it.each([
    ["Mcs BigMac", "mcdonald big mac"],
    ["McDonald's", "mcdonald"],
    ["BK", "burger king"],
    ["Protien Shake", "protein shake"],
    ["Eiweißpulver", "whey"],
    ["Doener", "döner"],
  ])("%s", (term, q) => expect(catalogQuery(term)).toBe(q));
  it("liest einen EAN-13-Scan aus Pixeln und prüft die Prüfziffer", () => {
    const code = "7622210449283";
    const l = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
    const invert = (s: string) => s.replace(/[01]/g, (c) => (c === "0" ? "1" : "0"));
    const bits =
      "0".repeat(12) +
      "101" +
      [...code.slice(1, 7)].map((c, i) => ("LGLGLG"[i] === "L" ? l[+c] : invert(l[+c]).split("").reverse().join(""))).join("") +
      "01010" +
      [...code.slice(7)].map((c) => invert(l[+c])).join("") +
      "101" +
      "0".repeat(12);
    const width = bits.length * 3;
    const pixels = Uint8ClampedArray.from({ length: width * 80 }, (_, i) => (bits[Math.floor((i % width) / 3)] === "1" ? 0 : 255));
    const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, width, 80)));
    const result = new MultiFormatReader().decode(bitmap, new Map());
    expect(result.getBarcodeFormat()).toBe(BarcodeFormat.EAN_13);
    expect(result.getText()).toBe(code);
    expect(isValidBarcode(result.getText())).toBe(true);
    expect(isValidBarcode("7622210449284")).toBe(false);
  });
});
