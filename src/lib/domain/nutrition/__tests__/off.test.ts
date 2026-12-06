import { describe, expect, it } from "vitest";
import { isValidBarcode, mapOffProduct } from "../off";

describe("isValidBarcode", () => {
  it("prüft die Prüfziffer", () => {
    expect(isValidBarcode("4006381333931")).toBe(true);
    expect(isValidBarcode("4006381333932")).toBe(false);
    expect(isValidBarcode("96385074")).toBe(true);
    expect(isValidBarcode("12345")).toBe(false);
  });
});

describe("mapOffProduct", () => {
  const base = {
    code: "4006381333931",
    product_name: "High Protein Pudding Chocolate",
    product_name_de: "High Protein Pudding Schoko",
    brands: "Ehrmann, Ehrmann AG",
    quantity: "200 g",
    product_quantity: "200",
    product_quantity_unit: "g",
    serving_size: "1 Becher (200 g)",
    serving_quantity: 200,
    nutriments: { "energy-kcal_100g": 75, proteins_100g: 10, carbohydrates_100g: "5.4", fat_100g: 1.5, salt_100g: 0.2 },
  };

  it("übernimmt deutsche Namen, erste Marke und Nährwerte", () => {
    const f = mapOffProduct(base)!;
    expect(f.name).toBe("High Protein Pudding Schoko");
    expect(f.brand).toBe("Ehrmann");
    expect(f.per100.carbsG).toBe(5.4);
    expect(f.per100.fiberG).toBeNull();
    expect(f.quality).toBe("unverified");
    expect(f.portions).toEqual([{ label: "Portion (1 Becher (200 g))", grams: 200, estimated: false }]);
  });

  it("rechnet nur kJ in kcal um und erfindet sonst nichts", () => {
    const f = mapOffProduct({ ...base, nutriments: { "energy-kj_100g": 418.4 } })!;
    expect(f.per100.kcal).toBe(100);
    expect(f.per100.proteinG).toBeNull();
    expect(f.quality).toBe("incomplete");
  });

  it("verwirft Produkte ohne Namen oder Energie", () => {
    expect(mapOffProduct({ ...base, product_name: "", product_name_de: "" })).toBeNull();
    expect(mapOffProduct({ ...base, nutriments: { proteins_100g: 3 } })).toBeNull();
  });

  it("erkennt Getränke (Basis 100 ml) und ungültige Barcodes", () => {
    const f = mapOffProduct({ ...base, code: "123", quantity: "0,5 l", product_quantity: "500", product_quantity_unit: "ml" })!;
    expect(f.basis).toBe("100ml");
    expect(f.barcode).toBeNull();
  });
});
