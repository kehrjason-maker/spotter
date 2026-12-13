export function catalogQuery(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .slice(0, 80)
    .replace(/\b(mcs|mäcces|mecces|mekkes|mcdonald[’']?s|mcd)\b/g, "mcdonald")
    .replace(/\b(bk|burgerking)\b/g, "burger king")
    .replace(/\b(protein[ -]?shakes?|eiweißshakes?|eiweissshakes?)\b/g, "protein shake")
    .replace(/\b(wheyprotein|eiweißpulver|eiweisspulver)\b/g, "whey")
    .replace(/\b(more[n ]utrition|morenutrition)\b/g, "more nutrition")
    .replace(/\bprot(ien|ein)[ -]?shak(e|es)\b/g, "protein shake")
    .replace(/\bprotien\b/g, "protein")
    .replace(/\b(bigmac)\b/g, "big mac")
    .replace(/\bskir\b/g, "skyr")
    .replace(/\bdoener\b/g, "döner")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
