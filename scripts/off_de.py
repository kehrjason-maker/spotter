"""Filter the official OFF tab-separated gzip dump. No account data or images."""
import gzip, json, re, sys, pathlib
def gtin(s):
    return len(s) in (8,12,13,14) and s.isascii() and s.isdigit() and int(s)>0 and sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(s[::-1]))%10==0

def number(s,maximum):
    try:
        v=float(s)
        if 0<=v<=maximum: return round(v,3)
    except ValueError: pass

def clean(s):
    return ' '.join(s.replace(chr(0),'').split())

def rows(path):
    with gzip.open(path,'rb') as f:
        keys=f.readline().decode().strip().split('\t')
        fields='code product_name brands quantity countries_tags serving_size serving_quantity data_quality_errors_tags energy-kcal_100g proteins_100g carbohydrates_100g fat_100g fiber_100g sugars_100g saturated-fat_100g salt_100g unique_scans_n last_modified_t'.split()
        ix=[keys.index(k) for k in fields]
        for line in f:
            if b'en:germany' not in line: continue
            parts=line.decode('utf8','replace').rstrip('\r\n').split('\t')
            if len(parts)!=len(keys): continue
            code,name,brand,qty,countries,size,serv,errors,*vals=[parts[i] for i in ix]
            if 'en:germany' not in countries.split(',') or errors or not gtin(code): continue
            name,brand=clean(name),clean(brand)
            if not 2<=len(name)<=180 or len(brand)>130 or not brand or name.lower() in ('unknown','unbekannt','test'): continue
            kcal,p,c,f,fib,sug,sat,salt=[number(v,930 if i==0 else 100) for i,v in enumerate(vals[:8])]
            if None in (kcal,p,c,f) or p+c+f>102 or abs(kcal-4*p-4*c-9*f)>max(25,kcal*.25): continue
            if (sug or 0)>c+1 or (sat or 0)>f+1: continue
            liquid=bool(re.search(r'\d\s*(ml|cl|dl|l|liter)\b',qty.lower()))
            portion=number(serv,750)
            if not portion or not re.search(r'\d\s*'+(r'(ml|cl|dl|l)' if liquid else r'(kg|g)')+r'\b',size.lower()): portion=None
            units='100ml' if liquid else '100g'
            rank=int(number(vals[8],100000000) or 0)
            yield (rank,int(vals[9] or 0)),[code,name,brand,units,kcal,p,c,f,fib,sug,sat,salt,portion,rank]

if __name__=='__main__':
    items={}
    for score,row in rows(sys.argv[1]):
        k=row[0].zfill(14)
        if k not in items or items[k][0]<score: items[k]=(score,row)
    data=[v[1] for v in sorted(items.values(),reverse=True)]
    print('DE GTINs',len(data),'portions',sum(bool(r[12]) for r in data),flush=True)
    if len(data)<100000: raise ValueError('Dump zu klein')
    dest=pathlib.Path('public/catalog')
    dest.mkdir(exist_ok=True,parents=True)
    with open(dest/'off-de.jsonl.gz','wb') as out, gzip.GzipFile(fileobj=out,mode='wb',mtime=0,compresslevel=6) as z:
        for r in data: z.write((json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n').encode())
